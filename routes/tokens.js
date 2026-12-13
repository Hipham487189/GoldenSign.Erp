const express = require('express');
const mongoose = require('mongoose');
const TokenKho = require('../models/TokenKho');
const TokenGiaoDich = require('../models/TokenGiaoDich');
const Employee = require('../models/Employee');
const SanPham = require('../models/SanPham');
const { taoBoLocSanPhamConApDung } = require('../services/sanPhamHetHan');
const { requirePermission, requireAdmin } = require('../middleware/auth');
const { nhapToken, nhanTokenVaoKho, capPhatToken, suaGiaoDichToken } = require('../services/tokenKho');
const { luuTepNang, docTepNang } = require('../services/fileStorageService');

const router = express.Router();
const docTrang = (req, macDinh = 1) => {
  const page = Number(req.query.page || macDinh);
  return Number.isSafeInteger(page) && page > 0 && page <= 100000 ? page : null;
};
const docGioiHan = req => {
  const limit = Number(req.query.limit || 50);
  if (![20, 50, 100].includes(limit)) return null;
  return limit;
};
const locTuKhoa = value => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SAFE_INLINE_MIMES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const kiemTraTepUnc = value => {
  if (!value) return;
  const raw = String(value).trim();
  const match = /^data:([^;,]+);base64,/i.exec(raw);
  const mime = match ? match[1].trim().toLowerCase() : '';
  if (!match || !SAFE_INLINE_MIMES.has(mime)) {
    const loi = new Error('Chứng từ UNC chỉ hỗ trợ tệp ảnh (PNG, JPG, WEBP, GIF) hoặc PDF.');
    loi.statusCode = 400;
    throw loi;
  }
  const phanBase64 = raw.split(',')[1] || '';
  if (phanBase64.length > Math.ceil(3 * 1024 * 1024 * 4 / 3)) {
    const loi = new Error('Chứng từ UNC tối đa 3 MB.');
    loi.statusCode = 400;
    throw loi;
  }
};

router.get('/dashboard', requirePermission('view_internal_finance'), async (req, res) => {
  try {
    const [kho, giaoDichGanDay, tongQuan] = await Promise.all([
      TokenKho.find().sort({ nhaCungCap: 1 }).limit(100).lean(),
      TokenGiaoDich.find().sort({ createdAt: -1, _id: -1 }).limit(8).lean(),
      TokenKho.aggregate([{ $group: { _id: null, tongNhap: { $sum: '$tongNhap' }, tonCongTy: { $sum: '$tonCongTy' }, tongSuDung: { $sum: '$tongSuDung' } } }])
    ]);
    const nhanVien = await Employee.find({ isActive: { $ne: false } }).select('name department').sort({ name: 1 }).limit(500).lean();
    const bangNhanVien = nhanVien.map(item => {
      const tonTheoNcc = kho.map(lo => ({ nhaCungCap: lo.nhaCungCap, soLuong: Number(lo.tonNhanVien?.[String(item._id)]?.soLuong || 0) }));
      return { _id: item._id, name: item.name, department: item.department, ton: tonTheoNcc.reduce((sum, lo) => sum + lo.soLuong, 0), tonTheoNcc };
    });
    res.json({
      success: true,
      data: {
        tongQuan: tongQuan[0] || { tongNhap: 0, tonCongTy: 0, tongSuDung: 0 },
        kho,
        nhanVien: bangNhanVien,
        giaoDichGanDay: giaoDichGanDay.map(item => ({
          ...item,
          coTepUnc: Boolean(item.tepUnc),
          tepUnc: undefined
        }))
      }
    });
  } catch (error) {
    console.error('Lỗi tải trang quản lý token:', error.message);
    res.status(500).json({ success: false, message: 'Không thể tải dữ liệu token.' });
  }
});

router.get('/employees', requirePermission('view_internal_finance'), async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    const filter = { isActive: { $ne: false } };
    if (q) filter.name = new RegExp(locTuKhoa(q), 'i');
    const data = await Employee.find(filter).select('name department').sort({ name: 1 }).limit(20).lean();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Không thể tải nhân viên.' });
  }
});

router.get('/suppliers', requirePermission('view_internal_finance'), async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    const dieuKien = [
      taoBoLocSanPhamConApDung(),
      {
        $or: [
          { 'LOẠI SẢN PHẨM': /^\s*CHỮ KÝ SỐ\s*$/i },
          { 'Loại Sản Phẩm': /^\s*CHỮ KÝ SỐ\s*$/i }
        ]
      }
    ];
    if (q) {
      const regex = new RegExp(locTuKhoa(q), 'i');
      dieuKien.push({ NCC: regex });
    }
    const data = await SanPham.aggregate([
      { $match: { $and: dieuKien } },
      { $project: { ten: { $trim: { input: { $convert: { input: '$NCC', to: 'string', onError: '', onNull: '' } } } } } },
      { $match: { ten: { $ne: '' } } },
      { $group: { _id: '$ten' } },
      { $sort: { _id: 1 } },
      { $limit: 20 }
    ]).option({ maxTimeMS: 10000 });
    res.json({ success: true, data: data.map(item => item._id) });
  } catch (error) {
    console.error('Lỗi tải NCC chữ ký số:', error.message);
    res.status(500).json({ success: false, message: 'Không thể tải nhà cung cấp chữ ký số.' });
  }
});

router.get('/ledger', requirePermission('view_internal_finance'), async (req, res) => {
  try {
    const page = docTrang(req);
    const limit = docGioiHan(req);
    if (!page || !limit) return res.status(400).json({ success: false, message: 'Tham số phân trang không hợp lệ.' });
    const filter = {};
    if (req.query.loai && ['NHAP', 'CAP_PHAT', 'SU_DUNG', 'HOAN_TRA', 'DIEU_CHINH'].includes(req.query.loai)) filter.loai = req.query.loai;
    if (req.query.ncc) filter.nhaCungCap = String(req.query.ncc).trim().slice(0, 200);
    if (req.query.q) {
      const regex = new RegExp(locTuKhoa(String(req.query.q).trim().slice(0, 100)), 'i');
      filter.$or = [{ maDonHang: regex }, { tenNhanVien: regex }, { nhaCungCap: regex }, { soPhieuUnc: regex }];
    }
    const [items, total] = await Promise.all([
      TokenGiaoDich.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      TokenGiaoDich.countDocuments(filter)
    ]);
    res.json({ success: true, data: { items: items.map(item => ({ ...item, coTepUnc: Boolean(item.tepUnc), tepUnc: undefined })), page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Không thể tải sổ token.' });
  }
});

router.put('/ledger/:id', requireAdmin, async (req, res) => {
  try {
    const giaoDich = await suaGiaoDichToken(req.params.id, req.body, req.auth.userRecord);
    res.json({ success: true, data: giaoDich });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.post('/imports', requirePermission('manage_internal_finance'), async (req, res) => {
  try {
    let tepUnc = '';
    if (req.body.tepUnc) {
      kiemTraTepUnc(req.body.tepUnc);
      tepUnc = await luuTepNang({ dataUrl: req.body.tepUnc, fileName: req.body.tenTepUnc || 'unc-token', prefix: 'token' });
    }
    const giaoDich = await nhapToken({ ...req.body, tepUnc }, req.auth.userRecord);
    res.status(201).json({ success: true, data: giaoDich });
  } catch (error) {
    console.error('Lỗi nhập token:', error.message);
    res.status(error.name === 'ValidationError' ? 400 : 400).json({ success: false, message: error.message });
  }
});

router.post('/allocations', requirePermission('manage_internal_finance'), async (req, res) => {
  try {
    const giaoDich = await capPhatToken(req.body, req.auth.userRecord);
    res.status(201).json({ success: true, data: giaoDich });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.patch('/imports/:id/receive', requirePermission('manage_internal_finance'), async (req, res) => {
  try {
    const giaoDich = await nhanTokenVaoKho(req.params.id, req.auth.userRecord);
    res.json({ success: true, data: giaoDich, message: 'Đã xác nhận nhập kho và có thể phân bổ token.' });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.patch('/imports/:id/unc', requirePermission('manage_internal_finance'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Phiếu nhập không hợp lệ.' });
    const capNhat = {};
    if (req.body.trangThaiUnc !== undefined) {
      if (!['CHUA_CO', 'CHO_DUYET', 'DA_DUYET', 'DA_THANH_TOAN', 'TU_CHOI'].includes(req.body.trangThaiUnc)) {
        return res.status(400).json({ success: false, message: 'Trạng thái UNC không hợp lệ.' });
      }
      capNhat.trangThaiUnc = req.body.trangThaiUnc;
    }
    capNhat.soPhieuUnc = String(req.body.soPhieuUnc || '').trim().slice(0, 100);
    capNhat.noiDungUnc = String(req.body.noiDungUnc || '').trim().slice(0, 500);
    if (req.body.ngayThanhToanUnc) capNhat.ngayThanhToanUnc = new Date(req.body.ngayThanhToanUnc);
    if (req.body.tepUnc) {
      kiemTraTepUnc(req.body.tepUnc);
      capNhat.tepUnc = await luuTepNang({ dataUrl: req.body.tepUnc, fileName: req.body.tenTepUnc || 'unc-token', prefix: 'token' });
    }
    const giaoDich = await TokenGiaoDich.findOneAndUpdate({ _id: req.params.id, loai: 'NHAP' }, { $set: capNhat }, { returnDocument: 'after' });
    if (!giaoDich) return res.status(404).json({ success: false, message: 'Không tìm thấy phiếu nhập token.' });
    res.json({ success: true, data: giaoDich });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.get('/imports/:id/unc-file', requirePermission('view_internal_finance'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Phiếu nhập token không hợp lệ.' });
    const giaoDich = await TokenGiaoDich.findOne({ _id: req.params.id, loai: 'NHAP' }).select('tepUnc').lean();
    if (!giaoDich?.tepUnc) return res.status(404).json({ success: false, message: 'Phiếu nhập này chưa có chứng từ UNC.' });
    const tep = await docTepNang(giaoDich.tepUnc);
    if (!tep) return res.status(404).json({ success: false, message: 'Không thể đọc chứng từ UNC đã lưu.' });
    const resolvedMime = String(tep.mimeType || '').split(';')[0].trim().toLowerCase();
    const safeFileName = encodeURIComponent(tep.fileName || 'phieu-unc');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (SAFE_INLINE_MIMES.has(resolvedMime)) {
      res.type(resolvedMime);
      res.setHeader('Content-Disposition', `inline; filename="${safeFileName}"`);
      res.setHeader('Content-Security-Policy', resolvedMime === 'application/pdf' ? "default-src 'none'; object-src 'self'; frame-ancestors 'self'" : "default-src 'none'; sandbox");
    } else {
      res.type('application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    }
    return res.send(tep.buffer);
  } catch (error) {
    console.error('Lỗi đọc chứng từ UNC token:', error.message);
    return res.status(500).json({ success: false, message: 'Không thể tải chứng từ UNC.' });
  }
});

router.patch('/warehouse/:id', requirePermission('manage_internal_finance'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Kho token không hợp lệ.' });
    const nguongCanhBao = Number(req.body.nguongCanhBao);
    if (!Number.isSafeInteger(nguongCanhBao) || nguongCanhBao < 0 || nguongCanhBao > 1000000) {
      return res.status(400).json({ success: false, message: 'Ngưỡng cảnh báo phải từ 0 đến 1.000.000.' });
    }
    const kho = await TokenKho.findByIdAndUpdate(req.params.id, { $set: { nguongCanhBao } }, { returnDocument: 'after' });
    if (!kho) return res.status(404).json({ success: false, message: 'Không tìm thấy kho token.' });
    res.json({ success: true, data: kho });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

module.exports = router;
