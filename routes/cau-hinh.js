const express = require('express');
const CauHinhHeThong = require('../models/CauHinhHeThong');
const { CAU_HINH_MAC_DINH, NHOM_CAU_HINH } = CauHinhHeThong;
const { requireAdmin } = require('../middleware/auth');
const { ghiSauCapNhat } = require('../services/nhatKyCongCu');

const router = express.Router();
const NHOM_HOP_LE = new Set(NHOM_CAU_HINH.map(n => n.ma));
const MA_REGEX = /^[a-z0-9_]{2,60}$/;
const CACHE_TTL_MS = 30 * 1000;

let seeded = false;
let cacheFlags = null;
let cacheAt = 0;

function xoaCacheCauHinh() {
  cacheFlags = null;
  cacheAt = 0;
}

async function damBaoCauHinhMacDinh() {
  if (seeded) return;
  const ops = CAU_HINH_MAC_DINH.map(item => ({
    updateOne: {
      filter: { ma: item.ma },
      update: {
        $setOnInsert: {
          ma: item.ma,
          ten: item.ten,
          moTa: item.moTa,
          nhom: item.nhom,
          dangBat: item.dangBat,
          laMacDinh: true,
          thuTu: item.thuTu,
          nguoiCapNhat: 'Hệ thống'
        }
      },
      upsert: true
    }
  }));
  if (ops.length) {
    await CauHinhHeThong.bulkWrite(ops, { ordered: false });
  }
  seeded = true;
}

async function taiMapCauHinh({ force = false } = {}) {
  if (!force && cacheFlags && Date.now() - cacheAt < CACHE_TTL_MS) {
    return cacheFlags;
  }
  await damBaoCauHinhMacDinh();
  const rows = await CauHinhHeThong.find({})
    .select({ _id: 0, ma: 1, dangBat: 1 })
    .limit(200)
    .lean();
  const map = {};
  rows.forEach(item => {
    if (item?.ma) map[item.ma] = Boolean(item.dangBat);
  });
  cacheFlags = map;
  cacheAt = Date.now();
  return map;
}

async function layTrangThaiCauHinh(ma, macDinh = true) {
  try {
    const map = await taiMapCauHinh();
    return Object.prototype.hasOwnProperty.call(map, ma) ? map[ma] : macDinh;
  } catch (_) {
    return macDinh;
  }
}

router.get('/cong-khai', async (req, res) => {
  try {
    const flags = await taiMapCauHinh();
    return res.json({ success: true, data: flags });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Không thể tải cấu hình hệ thống.' });
  }
});

router.get('/', requireAdmin, async (req, res) => {
  try {
    await damBaoCauHinhMacDinh();
    const nhom = String(req.query.nhom || '').trim();
    const q = String(req.query.q || '').trim().slice(0, 80);
    const filter = {};
    if (nhom && NHOM_HOP_LE.has(nhom)) filter.nhom = nhom;
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(escaped, 'i');
      filter.$or = [{ ma: rx }, { ten: rx }, { moTa: rx }];
    }
    const items = await CauHinhHeThong.find(filter)
      .select('ma ten moTa nhom dangBat laMacDinh thuTu nguoiCapNhat updatedAt')
      .sort({ thuTu: 1, createdAt: 1 })
      .limit(200)
      .lean();
    const total = items.length;
    const enabled = items.filter(item => item.dangBat).length;
    return res.json({
      success: true,
      data: {
        items,
        groups: NHOM_CAU_HINH,
        summary: { total, enabled, disabled: total - enabled }
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Không thể tải danh sách cấu hình.' });
  }
});

router.patch('/:ma/trang-thai', requireAdmin, async (req, res) => {
  try {
    await damBaoCauHinhMacDinh();
    const ma = String(req.params.ma || '').trim().toLowerCase();
    if (!MA_REGEX.test(ma)) {
      return res.status(400).json({ success: false, message: 'Mã cấu hình không hợp lệ.' });
    }
    if (typeof req.body?.dangBat !== 'boolean') {
      return res.status(400).json({ success: false, message: 'Trạng thái bật/tắt không hợp lệ.' });
    }
    const username = req.auth?.username || 'admin';
    const updated = await CauHinhHeThong.findOneAndUpdate(
      { ma },
      { $set: { dangBat: req.body.dangBat, nguoiCapNhat: username } },
      { returnDocument: 'after' }
    ).select('ma ten moTa nhom dangBat laMacDinh thuTu nguoiCapNhat updatedAt').lean();
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy cấu hình.' });
    }
    xoaCacheCauHinh();
    await ghiSauCapNhat(req, res, 'cau-hinh', 'cap-nhat', `${updated.ten} (${updated.dangBat ? 'Bật' : 'Tắt'})`);
    return res.json({ success: true, data: updated });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Không thể cập nhật trạng thái cấu hình.' });
  }
});

router.post('/', requireAdmin, async (req, res) => {
  try {
    await damBaoCauHinhMacDinh();
    const ma = String(req.body?.ma || '').trim().toLowerCase();
    const ten = String(req.body?.ten || '').trim().slice(0, 120);
    const moTa = String(req.body?.moTa || '').trim().slice(0, 400);
    const nhom = NHOM_HOP_LE.has(req.body?.nhom) ? req.body.nhom : 'chung';
    const dangBat = req.body?.dangBat === undefined ? true : Boolean(req.body.dangBat);
    if (!MA_REGEX.test(ma)) {
      return res.status(400).json({ success: false, message: 'Mã cấu hình chỉ gồm chữ thường a-z, số 0-9 và dấu gạch dưới _ (2-60 ký tự).' });
    }
    if (!ten) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập tên cấu hình.' });
    }
    const exists = await CauHinhHeThong.exists({ ma });
    if (exists) {
      return res.status(409).json({ success: false, message: `Mã cấu hình "${ma}" đã tồn tại.` });
    }
    const username = req.auth?.username || 'admin';
    const created = await CauHinhHeThong.create({
      ma,
      ten,
      moTa,
      nhom,
      dangBat,
      laMacDinh: false,
      thuTu: 100,
      nguoiCapNhat: username
    });
    xoaCacheCauHinh();
    await ghiSauCapNhat(req, res, 'cau-hinh', 'tao', `${ten} (${ma})`);
    return res.status(201).json({ success: true, data: created });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Không thể tạo cấu hình mới.' });
  }
});

router.put('/:ma', requireAdmin, async (req, res) => {
  try {
    await damBaoCauHinhMacDinh();
    const ma = String(req.params.ma || '').trim().toLowerCase();
    const ten = String(req.body?.ten || '').trim().slice(0, 120);
    const moTa = String(req.body?.moTa || '').trim().slice(0, 400);
    const nhom = NHOM_HOP_LE.has(req.body?.nhom) ? req.body.nhom : 'chung';
    if (!MA_REGEX.test(ma)) {
      return res.status(400).json({ success: false, message: 'Mã cấu hình không hợp lệ.' });
    }
    if (!ten) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập tên cấu hình.' });
    }
    const updateData = {
      ten,
      moTa,
      nhom,
      nguoiCapNhat: req.auth?.username || 'admin'
    };
    if (typeof req.body?.dangBat === 'boolean') {
      updateData.dangBat = req.body.dangBat;
    }
    const updated = await CauHinhHeThong.findOneAndUpdate(
      { ma },
      { $set: updateData },
      { returnDocument: 'after' }
    ).select('ma ten moTa nhom dangBat laMacDinh thuTu nguoiCapNhat updatedAt').lean();
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy cấu hình.' });
    }
    xoaCacheCauHinh();
    await ghiSauCapNhat(req, res, 'cau-hinh', 'cap-nhat', `${updated.ten} (${updated.ma})`);
    return res.json({ success: true, data: updated });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Không thể cập nhật cấu hình.' });
  }
});

router.delete('/:ma', requireAdmin, async (req, res) => {
  try {
    await damBaoCauHinhMacDinh();
    const ma = String(req.params.ma || '').trim().toLowerCase();
    const existing = await CauHinhHeThong.findOne({ ma }).select('ma ten laMacDinh').lean();
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy cấu hình.' });
    }
    if (existing.laMacDinh) {
      return res.status(400).json({ success: false, message: 'Không thể xóa cấu hình mặc định của hệ thống; anh có thể tắt cấu hình này.' });
    }
    await CauHinhHeThong.deleteOne({ ma });
    xoaCacheCauHinh();
    await ghiSauCapNhat(req, res, 'cau-hinh', 'xoa', `${existing.ten} (${existing.ma})`);
    return res.json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Không thể xóa cấu hình.' });
  }
});

router.layTrangThaiCauHinh = layTrangThaiCauHinh;
router.xoaCacheCauHinh = xoaCacheCauHinh;

module.exports = router;
