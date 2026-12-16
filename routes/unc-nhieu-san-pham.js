const express = require('express');
const mongoose = require('mongoose');
const { luuPhieuUnc, suaPhieuUnc, luuKetQuaDuyetUnc } = require('../services/luuPhieuUncNhieuSanPham');
const { docTepUnc } = require('../services/tepUncMongo');
const { taoDieuKienDaChuyenNcc } = require('../services/chuyenUncNcc');

module.exports = function taoRouterUncNhieuSanPham(h) {
  const router = express.Router();
  router.use(h.requireAuth);
  router.use((req, res, next) => {
    if (!h.daBat()) return res.status(503).json({ success: false, message: 'UNC nhiều sản phẩm chưa được kích hoạt.' });
    next();
  });

  function baoLoi(res, loi) {
    const ma = loi.statusCode || (loi.name === 'ValidationError' ? 400 : 500);
    if (ma >= 500) console.error('Lỗi xử lý UNC nhiều sản phẩm:', loi.message);
    return res.status(ma).json({
      success: false,
      ...(ma < 500 && loi.code ? { code: loi.code } : {}),
      ...(ma < 500 && loi.data ? { data: loi.data } : {}),
      message: ma >= 500 ? 'Không thể xử lý phiếu UNC.' : loi.message
    });
  }

  async function layQuyen(req, res, thaoTac) {
    const user = await h.getAccessUser(req);
    if (!user || !user.isActive) {
      res.status(403).json({ success: false, message: 'Tài khoản không còn hoạt động.' });
      return null;
    }
    const role = user.roleId;
    const admin = role?.name === 'Admin' || req.auth?.isSuperAdmin;
    const phamVi = h.orderScope(user);
    const soHuu = phamVi === 'own';
    const coQuyenXemDon = Boolean(role?.permissions?.includes('view_orders') || (typeof h.quyenMa === 'function' && h.quyenMa(role, 'view_orders')));
    const coQuyenQuanLyDon = Boolean(role?.permissions?.includes('manage_orders') || (typeof h.quyenMa === 'function' && h.quyenMa(role, 'manage_orders')));
    const laNhapLieu = role?.name === 'Nhập Liệu' && phamVi !== 'none';
    const duocXem = admin || role?.permissions?.includes('view_debts') || ((soHuu || laNhapLieu) && coQuyenXemDon);
    const duocGhi = admin || ((soHuu || laNhapLieu) && coQuyenQuanLyDon);
    if ((thaoTac === 'xem' && !duocXem) || (thaoTac === 'gui' && !duocGhi) || (thaoTac === 'duyet' && !admin)) {
      res.status(403).json({ success: false, message: 'Bạn không có quyền thực hiện thao tác UNC này.' });
      return null;
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      res.status(400).json({ success: false, message: 'Mã đơn hàng không hợp lệ.' });
      return null;
    }
    return { ...h.buildOrderFilter({}, { scopeUser: user }), _id: new mongoose.Types.ObjectId(req.params.id) };
  }

  router.get('/:id', async (req, res) => {
    try {
      const filter = await layQuyen(req, res, 'xem');
      if (!filter) return;
      const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1));
      const limit = 20;
      const [don] = await h.Order.aggregate([
        { $match: filter },
        { $project: {
          tongPhieu: { $add: [
            { $size: { $cond: [{ $isArray: '$phieuUnc' }, '$phieuUnc', []] } },
            { $cond: [{ $gt: [{ $convert: { input: '$Số Tiền UNC', to: 'double', onError: 0, onNull: 0 } }, 0] }, 1, 0] }
          ] },
          phieuUnc: { $slice: [{ $cond: [{ $isArray: '$phieuUnc' }, '$phieuUnc', []] }, (page - 1) * limit, limit + 1] }
        } },
        { $project: { tongPhieu: 1, phieuUnc: { $map: { input: '$phieuUnc', as: 'p', in: {
          maPhieu: '$$p.maPhieu', soTien: '$$p.soTien', ngay: '$$p.ngay', kyThanhToan: '$$p.kyThanhToan', ngayGui: '$$p.ngayGui', ghiChu: '$$p.ghiChu',
          tenNganHang: '$$p.tenNganHang', maGiaoDich: '$$p.maGiaoDich',
          phanBo: '$$p.phanBo', chuaPhanBo: '$$p.chuaPhanBo', trangThai: '$$p.trangThai',
          lyDoTuChoi: '$$p.lyDoTuChoi', nguoiDuyet: '$$p.nguoiDuyet', tenTep: '$$p.tep.ten',
          canhBaoTrungUnc: '$$p.canhBaoTrungUnc'
        } } } } }
      ]).option({ maxTimeMS: 15000 });
      if (!don) return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng.' });
      return res.json({ success: true, data: { items: don.phieuUnc.slice(0, limit), page, hasMore: don.phieuUnc.length > limit, tongPhieu: don.tongPhieu } });
    } catch (loi) { return baoLoi(res, loi); }
  });

  router.get('/:id/:maPhieu/file', async (req, res) => {
    try {
      const filter = await layQuyen(req, res, 'xem');
      if (!filter) return;
      const don = await h.Order.findOne(filter)
        .select({ phieuUnc: { $elemMatch: { maPhieu: req.params.maPhieu } } }).lean();
      const tep = don?.phieuUnc?.[0]?.tep;
      if (!tep) return res.status(404).json({ success: false, message: 'Không tìm thấy tệp UNC.' });
      res.set('Cache-Control', 'no-store');
      return res.json({ success: true, data: await docTepUnc(h.Order, tep) });
    } catch (loi) { return baoLoi(res, loi); }
  });

  router.post('/:id', async (req, res) => {
    try {
      const filter = await layQuyen(req, res, 'gui');
      if (!filter) return;
      const phieu = await luuPhieuUnc(h.Order, filter, req.body, req.auth?.username);
      const lyDoLichSu = phieu.canhBaoTrungUnc?.coTrung
        ? `Gửi phiếu UNC mới (Xác nhận trùng: ${phieu.canhBaoTrungUnc.lyDoXacNhan})`
        : 'Gửi phiếu UNC mới';
      await h.ghiLichSu(filter._id, req, 'CREATE', [
        { field: `UNC.${phieu.maPhieu}`, from: '', to: `${phieu.soTien} VNĐ • ${phieu.ngay}` }
      ], lyDoLichSu);
      return res.status(201).json({ success: true, data: phieu });
    } catch (loi) { return baoLoi(res, loi); }
  });

  router.put('/:id/:maPhieu', async (req, res) => {
    try {
      const filter = await layQuyen(req, res, 'duyet');
      if (!filter) return;
      const daChuyenNcc = await h.SupplierPayment?.exists(
        taoDieuKienDaChuyenNcc(req.params.id, req.params.maPhieu)
      );
      if (daChuyenNcc) return res.status(409).json({ success: false, message: 'Phiếu UNC đã chuyển sang Thanh Toán NCC, không thể chỉnh sửa.' });
      const ketQua = await suaPhieuUnc(h.Order, filter, req.params.maPhieu, req.body, req.auth?.username);
      const { before, daHoanTac, ...phieu } = ketQua;
      await h.ghiLichSu(filter._id, req, 'UPDATE', [
        { field: `UNC.${req.params.maPhieu}`, from: JSON.stringify(before), to: JSON.stringify(phieu) }
      ], daHoanTac ? 'Admin sửa phiếu UNC đã duyệt và hoàn tác khoản thanh toán cũ' : 'Admin chỉnh sửa phiếu UNC');
      return res.json({ success: true, data: phieu });
    } catch (loi) { return baoLoi(res, loi); }
  });

  router.patch('/:id/:maPhieu', async (req, res) => {
    try {
      const filter = await layQuyen(req, res, 'duyet');
      if (!filter) return;
      const phieu = await luuKetQuaDuyetUnc(h.Order, filter, req.params.maPhieu, req.body.trangThai, req.body.lyDoTuChoi, req.auth?.username);
      await h.ghiLichSu(filter._id, req, 'UPDATE', [
        { field: `UNC.${req.params.maPhieu}`, from: 'Chờ Duyệt', to: req.body.trangThai }
      ], req.body.trangThai === 'Từ Chối' ? `Từ chối phiếu UNC: ${req.body.lyDoTuChoi}` : 'Duyệt phiếu UNC');
      return res.json({ success: true, data: phieu });
    } catch (loi) { return baoLoi(res, loi); }
  });
  return router;
};
