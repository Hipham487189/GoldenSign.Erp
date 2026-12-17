const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const MauTaiLieu = require('../models/MauTaiLieu');
const HoSoHopDong = require('../models/HoSoHopDong');
const Customer = require('../models/Customer');
const SanPham = require('../models/SanPham');
const { requirePermission } = require('../middleware/auth');
const { phamViDuLieu } = require('../services/permissionRegistry');
const { BIEN_MAU_TAI_LIEU, lamSachMau, damBaoMauMacDinh } = require('../services/mauTaiLieu');
const { taoBoLocSanPhamConApDung } = require('../services/sanPhamHetHan');
const { docDocxSangHtml } = require('../services/docWordMau');

const router = express.Router();
const BAY_NGAY_MS = 7 * 24 * 60 * 60 * 1000;
const LOAI_HOP_LE = ['HOP_DONG', 'BANG_GIA', 'PHIEU_HAI_QUAN'];
const dieuKienConHieuLuc = (now = new Date()) => ({
  $or: [
    { hetHanLuc: null },
    { hetHanLuc: { $exists: false } },
    { hetHanLuc: { $gt: now } }
  ]
});
let daChuyenHaiQuanVinhVien = false;
let dangChuyenHaiQuanPromise = null;
async function damBaoPhieuHaiQuanVinhVien() {
  if (daChuyenHaiQuanVinhVien) return;
  if (dangChuyenHaiQuanPromise) return dangChuyenHaiQuanPromise;
  dangChuyenHaiQuanPromise = HoSoHopDong.updateMany(
    { loai: 'PHIEU_HAI_QUAN', hetHanLuc: { $ne: null } },
    { $set: { hetHanLuc: null } }
  ).then(() => {
    daChuyenHaiQuanVinhVien = true;
  }).finally(() => {
    dangChuyenHaiQuanPromise = null;
  });
  return dangChuyenHaiQuanPromise;
}
const escapeRegex = value => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const trimText = (value, max = 500) => String(value ?? '').trim().slice(0, max);
const chuanHoaLoaiTaiLieu = (value, fallback = 'HOP_DONG') => (LOAI_HOP_LE.includes(value) ? value : fallback);
const nhomPhieuMacDinh = loai => (loai === 'BANG_GIA' ? 'Bảng giá' : loai === 'PHIEU_HAI_QUAN' ? 'Phiếu Hải Quan' : 'Hợp đồng');

function xacDinhPhamViHoSo(req) {
  const user = req.auth?.userRecord;
  if (!user) return 'none';
  if (req.auth?.isSuperAdmin || user.roleId?.name === 'Admin') return 'all';
  if (user.roleId?.permissions?.includes('view_all_orders')) return 'all';
  const phamVi = phamViDuLieu(user.roleId, 'orders');
  if (user.roleId?.accessControl?.version === 1 || phamVi !== 'none') return phamVi;
  return ['Nhân Viên', 'Chỉ Xem'].includes(user.roleId?.name) ? 'own' : 'all';
}

function boLocQuyenHoSo(req) {
  const scope = xacDinhPhamViHoSo(req);
  if (scope === 'all') return {};
  if (scope === 'own' && req.auth?.userId) return { nguoiTaoId: req.auth.userId };
  return { _id: null };
}

function chuanHoaThongTinCongTy(raw = {}) {
  return {
    congTy: trimText(raw.congTy, 250),
    mst: trimText(raw.mst, 40),
    diaChi: trimText(raw.diaChi, 500),
    khachHang: trimText(raw.khachHang, 150),
    chucVu: trimText(raw.chucVu, 120),
    cccd: trimText(raw.cccd, 40),
    dienThoai: trimText(raw.dienThoai, 40),
    email: trimText(raw.email, 150),
    soTaiKhoan: trimText(raw.soTaiKhoan, 80),
    nganHang: trimText(raw.nganHang, 180),
    ngayLap: trimText(raw.ngayLap, 30),
    nguoiLap: trimText(raw.nguoiLap, 150),
    noiDung: trimText(raw.noiDung, 4000)
  };
}

function chuanHoaThongTinHaiQuan(raw = {}) {
  return {
    maDoanhNghiep: trimText(raw.maDoanhNghiep, 60),
    tenDangNhapHaiQuan: trimText(raw.tenDangNhapHaiQuan, 100),
    matKhauHaiQuan: trimText(raw.matKhauHaiQuan, 150),
    dinhDanhMayTram: trimText(raw.dinhDanhMayTram, 100),
    khoaTruyCapMayTram: trimText(raw.khoaTruyCapMayTram, 150),
    taiKhoanQuanTri: trimText(raw.taiKhoanQuanTri, 100),
    matKhauQuanTri: trimText(raw.matKhauQuanTri, 150),
    soSerialCks: trimText(raw.soSerialCks, 150),
    ngayHetHieuLucCks: trimText(raw.ngayHetHieuLucCks, 30)
  };
}

function chuanHoaSanPhamHoSo(items = []) {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 100).map(item => {
    const soLuong = Math.max(0, Number(item?.soLuong || 0)) || 0;
    const donGia = Math.max(0, Number(item?.donGia || 0)) || 0;
    return {
      ten: trimText(item?.ten, 300),
      ncc: trimText(item?.ncc, 100),
      thoiHan: trimText(item?.thoiHan, 100),
      soLuong,
      donViTinh: trimText(item?.donViTinh || 'Gói', 50) || 'Gói',
      donGia,
      thanhTien: Math.round(soLuong * donGia)
    };
  });
}

function chuanHoaDanhSachPhieu(phieuList = []) {
  if (!Array.isArray(phieuList)) return [];
  return phieuList.slice(0, 15).map(phieu => {
    const loai = chuanHoaLoaiTaiLieu(phieu?.loai);
    return {
      mauId: mongoose.isValidObjectId(phieu?.mauId) ? phieu.mauId : null,
      tenMau: trimText(phieu?.tenMau, 180),
      loai,
      nhomPhieu: trimText(phieu?.nhomPhieu || nhomPhieuMacDinh(loai), 80) || nhomPhieuMacDinh(loai),
      noiDungTuyChinh: lamSachMau(phieu?.noiDungTuyChinh || ''),
      noiDungDaDien: lamSachMau(phieu?.noiDungDaDien || '')
    };
  }).filter(phieu => phieu.tenMau);
}

function taoMaHoSo(loai = 'HOP_DONG') {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  const prefix = loai === 'BANG_GIA' ? 'BG' : loai === 'PHIEU_HAI_QUAN' ? 'HQ' : 'HS';
  return `${prefix}-${yy}${mm}${dd}-${rand}`;
}

router.get('/nccs', requirePermission('view_orders'), async (req, res) => {
  try {
    await damBaoMauMacDinh();
    const matchMau = { archivedAt: null };
    if (LOAI_HOP_LE.includes(req.query.loai)) {
      matchMau.loai = req.query.loai;
    }
    const [mauTheoNcc, nccTuSanPham] = await Promise.all([
      MauTaiLieu.aggregate([
        { $match: matchMau },
        { $group: { _id: { $ifNull: ['$ncc', ''] }, soMau: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ]),
      SanPham.distinct('NCC', taoBoLocSanPhamConApDung())
    ]);
    const items = mauTheoNcc.map(row => ({
      ncc: String(row._id || '').trim(),
      soMau: row.soMau
    }));
    const tatCaNccSanPham = [...new Set(
      (nccTuSanPham || [])
        .map(item => String(item || '').trim())
        .filter(Boolean)
    )].sort((a, b) => a.localeCompare(b, 'vi')).slice(0, 100);
    res.json({ success: true, data: { items, tatCaNccSanPham, bienMau: BIEN_MAU_TAI_LIEU } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Không thể tải danh sách nhà cung cấp.' });
  }
});

router.get('/templates', requirePermission('view_orders'), async (req, res) => {
  try {
    await damBaoMauMacDinh();
    const page = Math.min(10000, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
    const limit = [20, 50, 100].includes(Number(req.query.limit)) ? Number(req.query.limit) : 50;
    const filter = { archivedAt: null };
    if (LOAI_HOP_LE.includes(req.query.loai)) filter.loai = req.query.loai;
    const nccParam = String(req.query.ncc || '').trim();
    if (nccParam === '__CHUNG__') {
      filter.$or = [{ ncc: '' }, { ncc: { $exists: false } }];
    } else if (nccParam) {
      filter.ncc = new RegExp(`^${escapeRegex(nccParam)}$`, 'i');
    }
    const q = String(req.query.q || '').trim().slice(0, 100);
    if (q) {
      const qFilter = [
        { ten: new RegExp(escapeRegex(q), 'i') },
        { moTa: new RegExp(escapeRegex(q), 'i') },
        { ncc: new RegExp(escapeRegex(q), 'i') },
        { nhomPhieu: new RegExp(escapeRegex(q), 'i') }
      ];
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: qFilter }];
        delete filter.$or;
      } else {
        filter.$or = qFilter;
      }
    }
    const [items, total] = await Promise.all([
      MauTaiLieu.find(filter)
        .select('ten loai ncc nhomPhieu thuTu macDinhChon moTa macDinh updatedAt')
        .sort({ ncc: 1, thuTu: 1, macDinh: -1, ten: 1, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      MauTaiLieu.countDocuments(filter)
    ]);
    res.json({ success: true, data: { items, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Không thể tải danh sách mẫu tài liệu.' });
  }
});

router.post('/templates/import-word', requirePermission('manage_orders'), async (req, res) => {
  try {
    const noiDung = lamSachMau(await docDocxSangHtml(req.body.dataUrl, req.body.tenTep));
    res.json({ success: true, data: { noiDung } });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.get('/templates/:id', requirePermission('view_orders'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Mã mẫu tài liệu không hợp lệ.' });
    }
    const mau = await MauTaiLieu.findOne({ _id: req.params.id, archivedAt: null }).lean();
    if (!mau) return res.status(404).json({ success: false, message: 'Không tìm thấy mẫu tài liệu.' });
    mau.noiDung = lamSachMau(mau.noiDung);
    res.json({ success: true, data: mau });
  } catch (error) {
    res.status(400).json({ success: false, message: 'Mẫu tài liệu không hợp lệ.' });
  }
});

router.post('/templates', requirePermission('manage_orders'), async (req, res) => {
  try {
    const ten = trimText(req.body.ten, 150);
    const loai = trimText(req.body.loai, 30);
    const noiDung = lamSachMau(req.body.noiDung);
    if (!ten || !noiDung || !LOAI_HOP_LE.includes(loai)) {
      return res.status(400).json({ success: false, message: 'Tên, loại hoặc nội dung mẫu không hợp lệ.' });
    }
    const thuTuParsed = Number.parseInt(req.body.thuTu, 10);
    const mau = await MauTaiLieu.create({
      ten,
      loai,
      ncc: trimText(req.body.ncc, 100),
      nhomPhieu: trimText(req.body.nhomPhieu || nhomPhieuMacDinh(loai), 80),
      thuTu: Number.isInteger(thuTuParsed) ? Math.min(999, Math.max(0, thuTuParsed)) : 0,
      macDinhChon: req.body.macDinhChon !== false && req.body.macDinhChon !== 'false',
      moTa: trimText(req.body.moTa, 500),
      noiDung,
      nguoiTao: req.auth?.username || ''
    });
    res.status(201).json({ success: true, data: mau });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.put('/templates/:id', requirePermission('manage_orders'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Mã mẫu tài liệu không hợp lệ.' });
    }
    const thuTuParsed = Number.parseInt(req.body.thuTu, 10);
    const loaiCapNhat = trimText(req.body.loai, 30);
    const capNhat = {
      ten: trimText(req.body.ten, 150),
      loai: loaiCapNhat,
      ncc: trimText(req.body.ncc, 100),
      nhomPhieu: trimText(req.body.nhomPhieu || nhomPhieuMacDinh(loaiCapNhat), 80),
      thuTu: Number.isInteger(thuTuParsed) ? Math.min(999, Math.max(0, thuTuParsed)) : 0,
      macDinhChon: req.body.macDinhChon !== false && req.body.macDinhChon !== 'false',
      moTa: trimText(req.body.moTa, 500),
      noiDung: lamSachMau(req.body.noiDung)
    };
    if (!capNhat.ten || !capNhat.noiDung || !LOAI_HOP_LE.includes(capNhat.loai)) {
      return res.status(400).json({ success: false, message: 'Thông tin mẫu không hợp lệ.' });
    }
    const mau = await MauTaiLieu.findOneAndUpdate(
      { _id: req.params.id, archivedAt: null },
      { $set: capNhat },
      { returnDocument: 'after' }
    );
    if (!mau) return res.status(404).json({ success: false, message: 'Không tìm thấy mẫu tài liệu.' });
    res.json({ success: true, data: mau });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.delete('/templates/:id', requirePermission('manage_orders'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Mã mẫu tài liệu không hợp lệ.' });
    }
    const mau = await MauTaiLieu.findOneAndUpdate(
      { _id: req.params.id, archivedAt: null },
      { $set: { archivedAt: new Date() } }
    );
    if (!mau) return res.status(404).json({ success: false, message: 'Không tìm thấy mẫu tài liệu để xóa.' });
    res.json({ success: true });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.put('/nccs/rename', requirePermission('manage_orders'), async (req, res) => {
  try {
    const oldNcc = trimText(req.body.oldNcc, 100);
    const newNcc = trimText(req.body.newNcc, 100);
    const loai = LOAI_HOP_LE.includes(req.body.loai) ? req.body.loai : '';
    if (!oldNcc || !newNcc) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập tên nhà cung cấp cũ và mới.' });
    }
    const filter = {
      archivedAt: null,
      ncc: new RegExp(`^${escapeRegex(oldNcc)}$`, 'i')
    };
    if (loai) filter.loai = loai;
    const result = await MauTaiLieu.updateMany(filter, { $set: { ncc: newNcc } });
    res.json({ success: true, data: { modifiedCount: result.modifiedCount || 0 } });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message || 'Không thể đổi tên nhà cung cấp.' });
  }
});

router.delete('/nccs', requirePermission('manage_orders'), async (req, res) => {
  try {
    const ncc = trimText(req.body?.ncc ?? req.query?.ncc, 100);
    const loaiRaw = req.body?.loai ?? req.query?.loai;
    const loai = LOAI_HOP_LE.includes(loaiRaw) ? loaiRaw : '';
    const mode = (req.body?.mode ?? req.query?.mode) === 'archive' ? 'archive' : 'move';
    if (!ncc) {
      return res.status(400).json({ success: false, message: 'Thiếu tên nhà cung cấp cần xóa.' });
    }
    const filter = {
      archivedAt: null,
      ncc: new RegExp(`^${escapeRegex(ncc)}$`, 'i')
    };
    if (loai) filter.loai = loai;
    const update = mode === 'archive'
      ? { $set: { archivedAt: new Date() } }
      : { $set: { ncc: '' } };
    const result = await MauTaiLieu.updateMany(filter, update);
    res.json({ success: true, data: { modifiedCount: result.modifiedCount || 0 } });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message || 'Không thể xóa nhà cung cấp.' });
  }
});

router.get('/customers', requirePermission('view_customers'), async (req, res) => {
  try {
    const q = trimText(req.query.q, 100);
    const filter = { isActive: { $ne: false } };
    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ name: regex }, { company: regex }, { mst: regex }, { phone: regex }];
    }
    const data = await Customer.find(filter)
      .select('name company mst phone email deliveryAddress bankAccount')
      .sort({ company: 1, name: 1 })
      .limit(20)
      .lean();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Không thể tìm khách hàng.' });
  }
});

router.get('/products', requirePermission('view_orders'), async (req, res) => {
  try {
    const q = trimText(req.query.q, 100);
    const ncc = trimText(req.query.ncc, 100);
    if (q.length < 2 && !ncc) return res.json({ success: true, data: [] });
    const conditions = [taoBoLocSanPhamConApDung()];
    if (ncc) {
      conditions.push({ NCC: new RegExp(`^${escapeRegex(ncc)}$`, 'i') });
    }
    if (q.length >= 2) {
      const regex = new RegExp(escapeRegex(q), 'i');
      conditions.push({
        $or: [{ 'TÊN SẢN PHẨM': regex }, { 'Tên Sản Phẩm': regex }, { 'Gói ': regex }, { Gói: regex }, { NCC: regex }]
      });
    }
    const data = await SanPham.find({ $and: conditions }).select({
      'TÊN SẢN PHẨM': 1, 'Tên Sản Phẩm': 1, 'Gói ': 1, Gói: 1, NCC: 1,
      'THỜI HẠN': 1, 'Thời Hạn': 1, 'ĐVT': 1, 'Đơn Vị Tính': 1,
      'GIÁ SAU THUẾ': 1, 'SAU THUẾ': 1, 'Giá Sau Thuế': 1, 'Gia Sau Thue': 1, 'GIÁ': 1, 'Giá': 1
    }).sort({ 'TÊN SẢN PHẨM': 1, _id: 1 }).limit(20).lean();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Không thể tìm sản phẩm.' });
  }
});

router.get('/archives', requirePermission('view_orders'), async (req, res) => {
  try {
    await damBaoPhieuHaiQuanVinhVien();
    const page = Math.min(10000, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
    const limit = [20, 50, 100].includes(Number(req.query.limit)) ? Number(req.query.limit) : 20;
    const now = new Date();
    const filter = {
      ...boLocQuyenHoSo(req)
    };
    const ncc = trimText(req.query.ncc, 100);
    if (ncc) filter.ncc = new RegExp(`^${escapeRegex(ncc)}$`, 'i');
    const andConditions = [dieuKienConHieuLuc(now)];
    if (req.query.loai === 'BANG_GIA' || req.query.loai === 'PHIEU_HAI_QUAN') {
      andConditions.push({ loai: req.query.loai });
    } else if (req.query.loai === 'HOP_DONG') {
      andConditions.push({ $or: [{ loai: 'HOP_DONG' }, { loai: { $exists: false } }] });
    }
    const q = trimText(req.query.q, 100);
    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      andConditions.push({
        $or: [
          { maHoSo: regex },
          { soTaiLieu: regex },
          { 'thongTinCongTy.congTy': regex },
          { 'thongTinCongTy.mst': regex },
          { 'thongTinCongTy.khachHang': regex },
          { 'thongTinHaiQuan.maDoanhNghiep': regex },
          { 'thongTinHaiQuan.tenDangNhapHaiQuan': regex },
          { 'thongTinHaiQuan.soSerialCks': regex }
        ]
      });
    }
    if (andConditions.length) filter.$and = andConditions;
    const [items, total] = await Promise.all([
      HoSoHopDong.find(filter)
        .select('maHoSo loai soTaiLieu ncc thongTinCongTy.congTy thongTinCongTy.mst thongTinCongTy.khachHang thongTinHaiQuan.maDoanhNghiep thongTinHaiQuan.tenDangNhapHaiQuan thongTinHaiQuan.soSerialCks thongTinHaiQuan.ngayHetHieuLucCks tongTien danhSachPhieu.tenMau danhSachPhieu.nhomPhieu danhSachPhieu.loai dinhDangXuatCuoi soLanXuat nguoiTao hetHanLuc createdAt updatedAt')
        .sort({ updatedAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      HoSoHopDong.countDocuments(filter)
    ]);
    res.json({ success: true, data: { items, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Không thể tải kho lưu trữ hồ sơ.' });
  }
});

router.get('/archives/:id', requirePermission('view_orders'), async (req, res) => {
  try {
    await damBaoPhieuHaiQuanVinhVien();
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Mã hồ sơ không hợp lệ.' });
    }
    const item = await HoSoHopDong.findOne({
      _id: req.params.id,
      ...boLocQuyenHoSo(req),
      ...dieuKienConHieuLuc()
    }).lean();
    if (!item) return res.status(404).json({ success: false, message: 'Hồ sơ không tồn tại hoặc đã hết hạn lưu trữ.' });
    res.json({ success: true, data: item });
  } catch (error) {
    res.status(400).json({ success: false, message: 'Không thể mở hồ sơ lưu trữ.' });
  }
});

router.post('/archives', requirePermission('manage_orders'), async (req, res) => {
  try {
    const danhSachPhieu = chuanHoaDanhSachPhieu(req.body.danhSachPhieu);
    if (!danhSachPhieu.length) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn ít nhất 1 phiếu hợp đồng để lưu.' });
    }
    const sanPham = chuanHoaSanPhamHoSo(req.body.sanPham);
    const tongTien = sanPham.reduce((sum, item) => sum + Number(item.thanhTien || 0), 0);
    const dinhDang = ['PDF', 'WORD'].includes(req.body.dinhDangXuatCuoi) ? req.body.dinhDangXuatCuoi : 'CHUA_XUAT';
    const loai = chuanHoaLoaiTaiLieu(req.body.loai);
    const doc = await HoSoHopDong.create({
      maHoSo: taoMaHoSo(loai),
      loai,
      soTaiLieu: trimText(req.body.soTaiLieu, 100),
      ncc: trimText(req.body.ncc, 100),
      thongTinCongTy: chuanHoaThongTinCongTy(req.body.thongTinCongTy),
      thongTinHaiQuan: chuanHoaThongTinHaiQuan(req.body.thongTinHaiQuan),
      sanPham,
      tongTien,
      danhSachPhieu,
      dinhDangXuatCuoi: dinhDang,
      soLanXuat: dinhDang === 'CHUA_XUAT' ? 0 : 1,
      nguoiTao: req.auth?.userRecord?.employeeId?.name || req.auth?.username || '',
      nguoiTaoId: req.auth?.userId || null,
      hetHanLuc: loai === 'PHIEU_HAI_QUAN' ? null : new Date(Date.now() + BAY_NGAY_MS)
    });
    res.status(201).json({ success: true, data: doc });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message || 'Không thể lưu hồ sơ hợp đồng.' });
  }
});

router.put('/archives/:id', requirePermission('manage_orders'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Mã hồ sơ không hợp lệ.' });
    }
    const danhSachPhieu = chuanHoaDanhSachPhieu(req.body.danhSachPhieu);
    if (!danhSachPhieu.length) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn ít nhất 1 phiếu hợp đồng.' });
    }
    const sanPham = chuanHoaSanPhamHoSo(req.body.sanPham);
    const tongTien = sanPham.reduce((sum, item) => sum + Number(item.thanhTien || 0), 0);
    const updateDoc = {
      loai: chuanHoaLoaiTaiLieu(req.body.loai),
      soTaiLieu: trimText(req.body.soTaiLieu, 100),
      ncc: trimText(req.body.ncc, 100),
      thongTinCongTy: chuanHoaThongTinCongTy(req.body.thongTinCongTy),
      thongTinHaiQuan: chuanHoaThongTinHaiQuan(req.body.thongTinHaiQuan),
      sanPham,
      tongTien,
      danhSachPhieu
    };
    if (['PDF', 'WORD'].includes(req.body.dinhDangXuatCuoi)) {
      updateDoc.dinhDangXuatCuoi = req.body.dinhDangXuatCuoi;
    }
    if (updateDoc.loai === 'PHIEU_HAI_QUAN') {
      updateDoc.hetHanLuc = null;
    } else if (req.body.giaHan7Ngay !== false) {
      updateDoc.hetHanLuc = new Date(Date.now() + BAY_NGAY_MS);
    }
    const incOp = ['PDF', 'WORD'].includes(req.body.dinhDangXuatCuoi) ? { $inc: { soLanXuat: 1 } } : {};
    const doc = await HoSoHopDong.findOneAndUpdate(
      { _id: req.params.id, ...boLocQuyenHoSo(req) },
      { $set: updateDoc, ...incOp },
      { returnDocument: 'after' }
    );
    if (!doc) return res.status(404).json({ success: false, message: 'Không tìm thấy hồ sơ để cập nhật.' });
    res.json({ success: true, data: doc });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message || 'Không thể cập nhật hồ sơ.' });
  }
});

router.post('/archives/:id/export-log', requirePermission('view_orders'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Mã hồ sơ không hợp lệ.' });
    }
    const dinhDang = ['PDF', 'WORD'].includes(req.body.dinhDang) ? req.body.dinhDang : 'PDF';
    const doc = await HoSoHopDong.findOneAndUpdate(
      { _id: req.params.id, ...boLocQuyenHoSo(req), ...dieuKienConHieuLuc() },
      { $set: { dinhDangXuatCuoi: dinhDang }, $inc: { soLanXuat: 1 } },
      { returnDocument: 'after' }
    ).select('dinhDangXuatCuoi soLanXuat hetHanLuc');
    if (!doc) return res.status(404).json({ success: false, message: 'Không tìm thấy hồ sơ.' });
    res.json({ success: true, data: doc });
  } catch (error) {
    res.status(400).json({ success: false, message: 'Không thể ghi nhận lượt xuất.' });
  }
});

router.delete('/archives/:id', requirePermission('manage_orders'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Mã hồ sơ không hợp lệ.' });
    }
    const existing = await HoSoHopDong.findOne({
      _id: req.params.id,
      ...boLocQuyenHoSo(req)
    }).select('_id loai').lean();
    if (!existing) return res.status(404).json({ success: false, message: 'Không tìm thấy hồ sơ để xóa.' });
    if (existing.loai === 'PHIEU_HAI_QUAN') {
      return res.status(403).json({ success: false, message: 'Phiếu Hải Quan được lưu trữ vĩnh viễn và không thể xóa.' });
    }
    await HoSoHopDong.deleteOne({ _id: existing._id });
    res.json({ success: true });
  } catch (error) {
    res.status(400).json({ success: false, message: 'Không thể xóa hồ sơ.' });
  }
});

module.exports = router;
