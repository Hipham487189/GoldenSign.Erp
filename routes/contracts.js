const express = require('express');
const MauTaiLieu = require('../models/MauTaiLieu');
const Customer = require('../models/Customer');
const SanPham = require('../models/SanPham');
const { requirePermission } = require('../middleware/auth');
const { lamSachMau, damBaoMauMacDinh } = require('../services/mauTaiLieu');
const { taoBoLocSanPhamConApDung } = require('../services/sanPhamHetHan');
const { docDocxSangHtml } = require('../services/docWordMau');

const router = express.Router();
const escapeRegex = value => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

router.get('/templates', requirePermission('view_orders'), async (req, res) => {
  try {
    await damBaoMauMacDinh();
    const page = Math.min(10000, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
    const limit = [20, 50, 100].includes(Number(req.query.limit)) ? Number(req.query.limit) : 20;
    const filter = { archivedAt: null };
    if (['HOP_DONG', 'BANG_GIA'].includes(req.query.loai)) filter.loai = req.query.loai;
    const q = String(req.query.q || '').trim().slice(0, 100);
    if (q) filter.$or = [{ ten: new RegExp(escapeRegex(q), 'i') }, { moTa: new RegExp(escapeRegex(q), 'i') }];
    const [items, total] = await Promise.all([
      MauTaiLieu.find(filter).select('ten loai moTa macDinh updatedAt').sort({ macDinh: -1, ten: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      MauTaiLieu.countDocuments(filter)
    ]);
    res.json({ success: true, data: { items, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Không thể tải danh sách mẫu tài liệu.' });
  }
});

router.get('/templates/:id', requirePermission('view_orders'), async (req, res) => {
  try {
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
    const ten = String(req.body.ten || '').trim();
    const loai = String(req.body.loai || '').trim();
    const noiDung = lamSachMau(req.body.noiDung);
    if (!ten || ten.length > 150 || !noiDung || !['HOP_DONG', 'BANG_GIA'].includes(loai)) {
      return res.status(400).json({ success: false, message: 'Tên, loại hoặc nội dung mẫu không hợp lệ.' });
    }
    const mau = await MauTaiLieu.create({
      ten,
      loai,
      moTa: String(req.body.moTa || '').trim().slice(0, 500),
      noiDung,
      nguoiTao: req.auth?.username || ''
    });

    router.post('/templates/import-word', requirePermission('manage_orders'), async (req, res) => {
      try {
        const noiDung = lamSachMau(await docDocxSangHtml(req.body.dataUrl, req.body.tenTep));
        res.json({ success: true, data: { noiDung } });
      } catch (error) {
        res.status(400).json({ success: false, message: error.message });
      }
    });
    res.status(201).json({ success: true, data: mau });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.put('/templates/:id', requirePermission('manage_orders'), async (req, res) => {
  try {
    const capNhat = {
      ten: String(req.body.ten || '').trim(),
      loai: String(req.body.loai || '').trim(),
      moTa: String(req.body.moTa || '').trim().slice(0, 500),
      noiDung: lamSachMau(req.body.noiDung)
    };
    if (!capNhat.ten || capNhat.ten.length > 150 || !capNhat.noiDung || !['HOP_DONG', 'BANG_GIA'].includes(capNhat.loai)) {
      return res.status(400).json({ success: false, message: 'Thông tin mẫu không hợp lệ.' });
    }
    const mau = await MauTaiLieu.findOneAndUpdate({ _id: req.params.id, archivedAt: null }, { $set: capNhat }, { returnDocument: 'after' });
    if (!mau) return res.status(404).json({ success: false, message: 'Không tìm thấy mẫu tài liệu.' });
    res.json({ success: true, data: mau });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.delete('/templates/:id', requirePermission('manage_orders'), async (req, res) => {
  try {
    const mau = await MauTaiLieu.findOneAndUpdate({ _id: req.params.id, archivedAt: null, macDinh: { $ne: true } }, { $set: { archivedAt: new Date() } });
    if (!mau) return res.status(400).json({ success: false, message: 'Mẫu mặc định hoặc mẫu không tồn tại không thể xóa.' });
    res.json({ success: true });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.get('/customers', requirePermission('view_customers'), async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    const filter = { isActive: { $ne: false } };
    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ name: regex }, { company: regex }, { mst: regex }, { phone: regex }];
    }
    const data = await Customer.find(filter).select('name company mst phone email deliveryAddress').sort({ company: 1, name: 1 }).limit(20).lean();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Không thể tìm khách hàng.' });
  }
});

router.get('/products', requirePermission('view_orders'), async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    if (q.length < 2) return res.json({ success: true, data: [] });
    const regex = new RegExp(escapeRegex(q), 'i');
    const data = await SanPham.find({ $and: [
      taoBoLocSanPhamConApDung(),
      { $or: [
        { 'TÊN SẢN PHẨM': regex }, { 'Tên Sản Phẩm': regex }, { 'Gói ': regex }, { Gói: regex }, { NCC: regex }
      ] }
    ] }).select({
      'TÊN SẢN PHẨM': 1, 'Tên Sản Phẩm': 1, 'Gói ': 1, Gói: 1, NCC: 1,
      'GIÁ SAU THUẾ': 1, 'SAU THUẾ': 1, 'Giá Sau Thuế': 1, 'Gia Sau Thue': 1, 'GIÁ': 1, 'Giá': 1
    }).sort({ 'TÊN SẢN PHẨM': 1, _id: 1 }).limit(20).lean();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Không thể tìm sản phẩm.' });
  }
});

module.exports = router;
