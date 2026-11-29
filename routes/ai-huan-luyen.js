const express = require('express');
const mongoose = require('mongoose');
const AiHuanLuyenGoku = require('../models/AiHuanLuyenGoku');
const {
  chuanHoaKhongDau,
  taoRegexKhongPhanBietDau,
  xoaCacheHuanLuyenGoku
} = require('../services/aiTroLyNghiepVu');

const router = express.Router();
const LOAI_HOP_LE = new Set(['quy_tac', 'viet_tat', 'vi_du']);

function chuanHoaPayload(body = {}) {
  const loai = LOAI_HOP_LE.has(body.loai) ? body.loai : 'quy_tac';
  const tieuDe = String(body.tieuDe || '').trim().slice(0, 160);
  const tuVietTat = loai === 'viet_tat' ? chuanHoaKhongDau(body.tuVietTat || '').slice(0, 60) : '';
  const noiDung = String(body.noiDung || '').trim().slice(0, 1500);
  const ketQuaMongMuon = loai === 'vi_du' ? String(body.ketQuaMongMuon || '').trim().slice(0, 1500) : '';
  const doUuTienRaw = Number(body.doUuTien);
  const doUuTien = Number.isFinite(doUuTienRaw) ? Math.min(100, Math.max(-100, Math.round(doUuTienRaw))) : 0;
  const dangBat = body.dangBat === undefined ? true : Boolean(body.dangBat);

  if (!noiDung) {
    return { error: 'Vui lòng nhập nội dung quy tắc / nghĩa đầy đủ / câu mẫu.' };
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
      tieuDe: tieuDe || (loai === 'viet_tat' ? String(body.tuVietTat || tuVietTat).trim().slice(0, 160) : noiDung.slice(0, 120)),
      tuVietTat,
      noiDung,
      ketQuaMongMuon,
      doUuTien,
      dangBat
    }
  };
}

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
