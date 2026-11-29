const express = require('express');
const mongoose = require('mongoose');
const ExcelJS = require('exceljs');
const AiHuanLuyenGoku = require('../models/AiHuanLuyenGoku');
const { goiGeminiInteraction, MAC_DINH_MODELS } = require('../services/docUncAi');
const {
  chuanHoaKhongDau,
  taoRegexKhongPhanBietDau,
  xoaCacheHuanLuyenGoku
} = require('../services/aiTroLyNghiepVu');

const router = express.Router();
const LOAI_HOP_LE = new Set(['quy_tac', 'viet_tat', 'vi_du', 'tai_lieu']);
const MAX_DOC_BYTES = 8 * 1024 * 1024;
const MAX_TAI_LIEU_CHARS = 30000;

function chuanHoaPayload(body = {}) {
  const loai = LOAI_HOP_LE.has(body.loai) ? body.loai : 'quy_tac';
  const maxNoiDung = loai === 'tai_lieu' ? MAX_TAI_LIEU_CHARS : 1500;
  const tieuDe = String(body.tieuDe || '').trim().slice(0, 160);
  const tenTep = loai === 'tai_lieu' ? String(body.tenTep || '').trim().slice(0, 260) : '';
  const tuVietTat = loai === 'viet_tat' ? chuanHoaKhongDau(body.tuVietTat || '').slice(0, 60) : '';
  const noiDung = String(body.noiDung || '').trim().slice(0, maxNoiDung);
  const ketQuaMongMuon = loai === 'vi_du' ? String(body.ketQuaMongMuon || '').trim().slice(0, 1500) : '';
  const doUuTienRaw = Number(body.doUuTien);
  const doUuTien = Number.isFinite(doUuTienRaw) ? Math.min(100, Math.max(-100, Math.round(doUuTienRaw))) : 0;
  const dangBat = body.dangBat === undefined ? true : Boolean(body.dangBat);

  if (!noiDung) {
    return { error: 'Vui lòng nhập nội dung quy tắc / nghĩa đầy đủ / câu mẫu / tài liệu.' };
  }
  if (loai === 'viet_tat' && !tuVietTat) {
    return { error: 'Vui lòng nhập từ viết tắt.' };
  }
  if (loai === 'vi_du' && !ketQuaMongMuon) {
    return { error: 'Vui lòng nhập cách xử lý mong muốn cho ví dụ mẫu.' };
  }

  return {
    data: {
      loai,
      tieuDe: tieuDe || (loai === 'viet_tat'
        ? String(body.tuVietTat || tuVietTat).trim().slice(0, 160)
        : loai === 'tai_lieu' && tenTep
          ? tenTep.slice(0, 160)
          : noiDung.slice(0, 120)),
      tenTep,
      tuVietTat,
      noiDung,
      ketQuaMongMuon,
      doUuTien,
      dangBat
    }
  };
}

function dinhDangGiaTriCellExcel(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') {
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      return val.toISOString().slice(0, 10);
    }
    if (Array.isArray(val.richText)) {
      return val.richText.map(part => part.text || '').join('');
    }
    if (val.result !== undefined) return String(val.result ?? '');
    if (val.text !== undefined) return String(val.text ?? '');
  }
  return String(val).trim();
}

async function trichXuatNoiDungExcel(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const parts = [];
  const sheets = wb.worksheets.slice(0, 10);
  for (const sheet of sheets) {
    const lines = [];
    let rowCount = 0;
    sheet.eachRow({ includeEmpty: false }, row => {
      if (rowCount >= 300) return;
      rowCount += 1;
      const cells = [];
      row.eachCell({ includeEmpty: false }, cell => {
        const text = dinhDangGiaTriCellExcel(cell.value).replace(/\s+/g, ' ').trim();
        if (text) cells.push(text);
      });
      if (cells.length) lines.push(cells.join(' | '));
    });
    if (lines.length) {
      parts.push(`[Sheet: ${sheet.name}]\n${lines.join('\n')}`);
    }
  }
  return parts.join('\n\n').trim();
}

router.post('/doc-tai-lieu', async (req, res) => {
  try {
    const fileName = String(req.body?.fileName || 'tai-lieu').trim().slice(0, 260);
    const dataUrl = String(req.body?.dataUrl || '').trim();
    const match = /^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ success: false, message: 'Dữ liệu tệp không hợp lệ.' });
    }

    const mimeRaw = String(req.body?.mimeType || match[1] || '').toLowerCase().trim();
    const mimeType = mimeRaw === 'image/jpg' ? 'image/jpeg' : mimeRaw;
    const base64Data = match[2];
    const buffer = Buffer.from(base64Data, 'base64');
    if (!buffer.length || buffer.length > MAX_DOC_BYTES) {
      return res.status(400).json({ success: false, message: 'Dung lượng tệp tài liệu tối đa 8MB.' });
    }

    let noiDung = '';
    const isText = /\.(txt|md|csv|json|xml|html|htm|log)$/i.test(fileName)
      || mimeType.startsWith('text/')
      || mimeType === 'application/json';
    const isExcel = /\.xlsx$/i.test(fileName)
      || mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const isPdfOrImage = mimeType === 'application/pdf'
      || /^image\/(jpeg|png|webp|gif)$/i.test(mimeType);

    if (isText) {
      noiDung = buffer.toString('utf8').replace(/\u0000/g, '').trim();
    } else if (isExcel) {
      noiDung = await trichXuatNoiDungExcel(buffer);
    } else if (isPdfOrImage) {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(503).json({ success: false, message: 'Chưa cấu hình GEMINI_API_KEY để đọc PDF/ảnh.' });
      }
      const models = [...new Set([process.env.GEMINI_MODEL, ...MAC_DINH_MODELS].filter(Boolean))];
      const prompt = [
        'Hãy trích xuất ĐẦY ĐỦ và CHÍNH XÁC toàn bộ nội dung chữ, bảng biểu, quy trình, đơn giá, điều kiện nghiệp vụ trong tài liệu đính kèm bằng tiếng Việt.',
        'Trình bày gọn gàng theo từng mục/dòng để hệ thống AI tra cứu học theo.',
        'Chỉ trả về nội dung trích xuất từ tài liệu, không thêm lời chào hay giải thích thừa.'
      ].join('\n');
      const { text } = await goiGeminiInteraction({
        apiKey,
        models,
        input: [
          {
            type: 'user_input',
            content: [
              { type: 'text', text: prompt },
              {
                type: mimeType === 'application/pdf' ? 'document' : 'image',
                mime_type: mimeType,
                data: base64Data
              }
            ]
          }
        ]
      });
      noiDung = String(text || '').trim();
    } else {
      return res.status(400).json({
        success: false,
        message: 'Định dạng chưa hỗ trợ. Vui lòng dùng PDF, Excel (.xlsx), TXT, MD, CSV, JSON hoặc ảnh (PNG/JPG/WEBP).'
      });
    }

    if (!noiDung) {
      return res.status(400).json({ success: false, message: 'Không trích xuất được nội dung chữ từ tệp này.' });
    }

    const trimmed = noiDung.slice(0, MAX_TAI_LIEU_CHARS);
    const tieuDe = fileName.replace(/\.[^.]+$/, '').slice(0, 160) || 'Tài liệu nghiệp vụ';
    return res.json({
      success: true,
      data: {
        tieuDe,
        tenTep: fileName,
        noiDung: trimmed,
        soKyTu: trimmed.length,
        biCatBot: noiDung.length > MAX_TAI_LIEU_CHARS
      }
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Không thể đọc tệp tài liệu.'
    });
  }
});

router.get('/', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const loai = String(req.query.loai || '').trim();
    const dangBatParam = String(req.query.dangBat || '').trim();
    const q = String(req.query.q || '').trim().slice(0, 120);

    const filter = {};
    if (LOAI_HOP_LE.has(loai)) filter.loai = loai;
    if (dangBatParam === 'true') filter.dangBat = true;
    else if (dangBatParam === 'false') filter.dangBat = false;

    if (q) {
      const rx = taoRegexKhongPhanBietDau(q) || new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { tieuDe: rx },
        { tenTep: rx },
        { tuVietTat: rx },
        { noiDung: rx },
        { ketQuaMongMuon: rx }
      ];
    }

    const [items, total] = await Promise.all([
      AiHuanLuyenGoku.find(filter)
        .sort({ doUuTien: -1, updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AiHuanLuyenGoku.countDocuments(filter)
    ]);

    return res.json({
      success: true,
      data: {
        items,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit))
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Không thể tải danh sách huấn luyện Goku.' });
  }
});

router.post('/', async (req, res) => {
  try {
    const parsed = chuanHoaPayload(req.body);
    if (parsed.error) return res.status(400).json({ success: false, message: parsed.error });
    const username = req.auth?.username || 'admin';
    const created = await AiHuanLuyenGoku.create({
      ...parsed.data,
      nguoiTao: username,
      nguoiCapNhat: username
    });
    xoaCacheHuanLuyenGoku();
    return res.status(201).json({ success: true, data: created });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || 'Không thể tạo quy tắc huấn luyện.' });
  }
});

router.put('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'ID quy tắc không hợp lệ.' });
    }
    const parsed = chuanHoaPayload(req.body);
    if (parsed.error) return res.status(400).json({ success: false, message: parsed.error });
    const updated = await AiHuanLuyenGoku.findByIdAndUpdate(
      req.params.id,
      { $set: { ...parsed.data, nguoiCapNhat: req.auth?.username || 'admin' } },
      { new: true }
    ).lean();
    if (!updated) return res.status(404).json({ success: false, message: 'Không tìm thấy quy tắc huấn luyện.' });
    xoaCacheHuanLuyenGoku();
    return res.json({ success: true, data: updated });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || 'Không thể cập nhật quy tắc huấn luyện.' });
  }
});

router.patch('/:id/trang-thai', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'ID quy tắc không hợp lệ.' });
    }
    if (typeof req.body?.dangBat !== 'boolean') {
      return res.status(400).json({ success: false, message: 'Trạng thái dangBat không hợp lệ.' });
    }
    const updated = await AiHuanLuyenGoku.findByIdAndUpdate(
      req.params.id,
      { $set: { dangBat: req.body.dangBat, nguoiCapNhat: req.auth?.username || 'admin' } },
      { new: true }
    ).lean();
    if (!updated) return res.status(404).json({ success: false, message: 'Không tìm thấy quy tắc huấn luyện.' });
    xoaCacheHuanLuyenGoku();
    return res.json({ success: true, data: updated });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || 'Không thể đổi trạng thái quy tắc.' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'ID quy tắc không hợp lệ.' });
    }
    const deleted = await AiHuanLuyenGoku.findByIdAndDelete(req.params.id).lean();
    if (!deleted) return res.status(404).json({ success: false, message: 'Không tìm thấy quy tắc huấn luyện.' });
    xoaCacheHuanLuyenGoku();
    return res.json({ success: true, message: 'Đã xóa quy tắc huấn luyện.' });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || 'Không thể xóa quy tắc huấn luyện.' });
  }
});

module.exports = router;
