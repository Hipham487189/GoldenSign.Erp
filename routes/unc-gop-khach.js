const express = require('express');
const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');
const KhoaSoCongNoKhach = require('../models/KhoaSoCongNoKhach');
const { TRANG_THAI_KICH_HOAT } = require('../services/chiTietDonHang');
const { tongHopDongKichHoat } = require('../services/tongHopChiTietDonHang');
const { kiemTraTepUnc } = require('../services/quanLyPhieuUncNhieuSanPham');
const { luuTepUnc, docTepUnc, xoaTepUnc } = require('../services/tepUncMongo');
const {
  loiNghiepVu,
  tinhConNoDonHang,
  chuanHoaVaKiemTraPhanBo,
  kiemTraTrungUncGop,
  duyetPhieuUncGop,
  kiemTraNgay,
  tinhMaBamTepDataUrl,
  chuanHoaMaGiaoDich
} = require('../services/xuLyUncGopKhach');

const CAC_TRANG_THAI = new Set(['Chờ Duyệt', 'Đã Duyệt', 'Từ Chối']);
const CAC_CHIEU_DIEU_CHINH = new Set(['giam_no', 'chi_tra_khach']);
const tongDong = tongHopDongKichHoat();

function chuanHoaChieuDieuChinh(raw, fallback = 'giam_no') {
  const val = String(raw ?? '').trim();
  if (!val) return fallback;
  if (!CAC_CHIEU_DIEU_CHINH.has(val)) throw loiNghiepVu('Chiều điều chỉnh công nợ không hợp lệ.');
  return val;
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseNamLoc(rawYear) {
  if (rawYear === undefined || rawYear === null || String(rawYear).trim() === '') {
    return new Date().getUTCFullYear();
  }
  const text = String(rawYear).trim();
  const year = Number.parseInt(text, 10);
  if (!Number.isInteger(year) || year < 2000 || year > 2100 || String(year) !== text) {
    throw loiNghiepVu('Năm lọc không hợp lệ.');
  }
  return year;
}

function parseNgayLoc(rawDate, endOfDay = false) {
  if (rawDate === undefined || rawDate === null || String(rawDate).trim() === '') {
    return null;
  }
  const text = String(rawDate).trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) throw loiNghiepVu('Ngày lọc không hợp lệ.');
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    throw loiNghiepVu('Ngày lọc không hợp lệ.');
  }
  if (endOfDay) date.setUTCHours(23, 59, 59, 999);
  return { text, date };
}

function bieuThucSoTien(field) {
  return {
    $convert: {
      input: {
        $trim: {
          input: {
            $replaceAll: {
              input: {
                $replaceAll: {
                  input: { $convert: { input: `$${field}`, to: 'string', onError: '', onNull: '' } },
                  find: ',',
                  replacement: ''
                }
              },
              find: '.',
              replacement: ''
            }
          }
        }
      },
      to: 'double',
      onError: 0,
      onNull: 0
    }
  };
}

module.exports = function taoRouterUncGopKhach(h) {
  const router = express.Router();
  router.use(h.requireAuth);

  function baoLoi(res, loi) {
    const ma = loi.statusCode || (loi.name === 'ValidationError' ? 400 : 500);
    if (ma >= 500) console.error('Lỗi xử lý UNC gộp khách hàng:', loi);
    return res.status(ma).json({
      success: false,
      ...(ma < 500 && loi.code ? { code: loi.code } : {}),
      ...(ma < 500 && loi.data ? { data: loi.data } : {}),
      message: ma >= 500 ? 'Không thể xử lý yêu cầu UNC gộp khách hàng.' : loi.message
    });
  }

  async function layQuyen(req, res, thaoTac) {
    const user = await h.getAccessUser(req);
    if (!user || !user.isActive) {
      res.status(403).json({ success: false, message: 'Tài khoản không còn hoạt động.' });
      return null;
    }
    const role = user.roleId;
    const isAdmin = Boolean(role?.name === 'Admin' || req.auth?.isSuperAdmin);
    const scope = h.orderScope(user);
    const isOwn = scope === 'own';
    const permissions = Array.isArray(role?.permissions) ? role.permissions : [];
    const hasViewOrders = permissions.includes('view_orders') || (typeof h.quyenMa === 'function' && h.quyenMa(role, 'view_orders'));
    const hasManageOrders = permissions.includes('manage_orders') || (typeof h.quyenMa === 'function' && h.quyenMa(role, 'manage_orders'));
    const isNhapLieu = role?.name === 'Nhập Liệu' && scope !== 'none';
    const canView = isAdmin || permissions.includes('view_debts') || ((isOwn || isNhapLieu) && hasViewOrders);
    const canSubmit = isAdmin || hasManageOrders;
    if (
      (thaoTac === 'xem' && !canView)
      || (thaoTac === 'gui' && !canSubmit)
      || (thaoTac === 'duyet' && !isAdmin)
    ) {
      res.status(403).json({ success: false, message: 'Bạn không có quyền thực hiện thao tác này.' });
      return null;
    }
    const nhanVienScope = (!isAdmin && isOwn) ? String(user.employeeId?.name || '').trim() : '';
    return { user, isAdmin, isOwn, nhanVienScope };
  }

  async function resolveCustomerName(rawKey) {
    const key = String(rawKey || '').trim();
    if (!key) return '';
    if (!mongoose.isValidObjectId(key)) return key;
    const customer = await h.Customer.findOne({ _id: key, isActive: { $ne: false } }).select('name').lean();
    if (!customer) throw loiNghiepVu('Không tìm thấy khách hàng.', 404);
    return String(customer.name || '').trim();
  }

  function dieuKienPhamViPhieu(quyen) {
    if (quyen.isAdmin || !quyen.isOwn) return {};
    if (!quyen.nhanVienScope) return { _id: null };
    return { nhanVienPhuTrach: quyen.nhanVienScope };
  }

  router.get('/unpaid-orders', async (req, res) => {
    try {
      const quyen = await layQuyen(req, res, 'xem');
      if (!quyen) return;
      const tenKhachHang = await resolveCustomerName(req.query.customerId || req.query.customerName);
      if (!tenKhachHang) throw loiNghiepVu('Vui lòng chọn khách hàng.');
      const tuNgay = parseNgayLoc(req.query.fromDate, false);
      const denNgay = parseNgayLoc(req.query.toDate, true);
      if (tuNgay && denNgay && tuNgay.date > denNgay.date) {
        throw loiNghiepVu('Từ ngày không được lớn hơn Đến ngày.');
      }
      let namLoc = null;
      let dateFilter;
      if (tuNgay || denNgay) {
        dateFilter = {};
        if (tuNgay) dateFilter.$gte = tuNgay.date;
        if (denNgay) dateFilter.$lte = denNgay.date;
      } else {
        namLoc = parseNamLoc(req.query.year);
        dateFilter = {
          $gte: new Date(Date.UTC(namLoc, 0, 1)),
          $lt: new Date(Date.UTC(namLoc + 1, 0, 1))
        };
      }

      const baseFilter = h.buildOrderFilter({}, { scopeUser: quyen.user });
      const activeCond = {
        $or: [
          { chiTietSanPham: { $not: { $type: 'array' } }, 'TÌNH TRẠNG': TRANG_THAI_KICH_HOAT },
          { chiTietSanPham: { $elemMatch: { trangThai: TRANG_THAI_KICH_HOAT } } }
        ]
      };
      const laDonNhieuSpExpr = {
        $and: [
          { $isArray: '$chiTietSanPham' },
          { $gt: [{ $size: '$chiTietSanPham' }, 0] }
        ]
      };
      const orders = await h.Order.aggregate([
        {
          $match: {
            ...baseFilter,
            'Tên Khách Hàng': tenKhachHang,
            registeredAtDate: dateFilter,
            ...activeCond
          }
        },
        {
          $addFields: {
            laDonNhieuSpAgg: laDonNhieuSpExpr,
            phaiThuAgg: {
              $cond: [
                laDonNhieuSpExpr,
                { $ifNull: [tongDong.phaiThuKhach, 0] },
                { $max: [0, bieuThucSoTien('Thực Thu')] }
              ]
            },
            daThuAgg: {
              $cond: [
                laDonNhieuSpExpr,
                { $ifNull: [tongDong.khachDaThanhToan, 0] },
                { $max: [0, bieuThucSoTien('KH Thanh Toán')] }
              ]
            }
          }
        },
        { $match: { $expr: { $gt: ['$phaiThuAgg', '$daThuAgg'] } } },
        { $sort: { registeredAtDate: 1, _id: 1 } },
        { $limit: 200 },
        {
          $project: {
            'Mã Đơn Hàng': 1,
            registeredAtDate: 1,
            'Ngày Đăng Ký': 1,
            'Tên Khách Hàng': 1,
            'Tên Công Ty ': 1,
            'Tên Công Ty': 1,
            MST: 1,
            'Nhân Viên Đăng Ký': 1,
            'Gói ': 1,
            'Loại Sản Phẩm': 1,
            'TÌNH TRẠNG': 1,
            'Thành Tiền': 1,
            'Thực Thu': 1,
            'KH Thanh Toán': 1,
            'Còn lại': 1,
            chiTietSanPham: 1
          }
        }
      ]);

      const items = [];
      for (const don of orders) {
        const info = tinhConNoDonHang(don);
        if (info.conNo <= 0) continue;
        items.push({
          orderId: String(don._id),
          maDon: String(don['Mã Đơn Hàng'] || ''),
          ngayDangKy: don['Ngày Đăng Ký'] || (don.registeredAtDate ? new Date(don.registeredAtDate).toLocaleDateString('vi-VN') : ''),
          registeredAtDate: don.registeredAtDate || null,
          tenCongTy: String(don['Tên Công Ty '] || don['Tên Công Ty'] || ''),
          mst: String(don.MST || ''),
          nhanVien: String(don['Nhân Viên Đăng Ký'] || ''),
          sanPham: info.laDonNhieuSanPham
            ? info.dongConNo.map(d => d.tenSanPham).filter(Boolean).join(', ')
            : String(don['Gói '] || don['Loại Sản Phẩm'] || ''),
          laDonNhieuSanPham: info.laDonNhieuSanPham,
          phaiThu: info.phaiThu,
          daThu: info.daThu,
          conNo: info.conNo,
          dongConNo: info.dongConNo
        });
      }

      return res.json({
        success: true,
        data: {
          customerName: tenKhachHang,
          fromDate: tuNgay ? tuNgay.text : null,
          toDate: denNgay ? denNgay.text : null,
          year: namLoc,
          items
        }
      });
    } catch (loi) {
      return baoLoi(res, loi);
    }
  });

  router.get('/khau-tru', async (req, res) => {
    try {
      const quyen = await layQuyen(req, res, 'xem');
      if (!quyen) return;
      const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
      const status = String(req.query.status || 'ALL').trim();
      const customerName = await resolveCustomerName(req.query.customerId || req.query.customerName);

      const filter = { ...dieuKienPhamViPhieu(quyen) };
      if (status && status !== 'ALL' && CAC_TRANG_THAI.has(status)) filter.trangThai = status;
      if (customerName) filter.tenKhachHang = customerName;

      const [total, choDuyet, items] = await Promise.all([
        h.KhauTruCongNoKhach.countDocuments(filter),
        h.KhauTruCongNoKhach.countDocuments({ ...dieuKienPhamViPhieu(quyen), trangThai: 'Chờ Duyệt' }),
        h.KhauTruCongNoKhach.find(filter)
          .select('tenKhachHang nhanVienPhuTrach loai chieuDieuChinh soTien ngayPhatSinh kyApDung ghiChu maPhieuGop trangThai nguoiGui nguoiDuyet ngayDuyet lyDoTuChoi tep.ten createdAt')
          .sort({ ngayPhatSinhDate: -1, createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean()
      ]);

      return res.json({
        success: true,
        data: {
          items: items.map(({ tep, ...rest }) => ({
            ...rest,
            chieuDieuChinh: rest.chieuDieuChinh || 'giam_no',
            coTep: Boolean(tep?.ten)
          })),
          total,
          choDuyet,
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(total / limit))
        }
      });
    } catch (loi) {
      return baoLoi(res, loi);
    }
  });

  router.get('/khau-tru/:id/file', async (req, res) => {
    try {
      const quyen = await layQuyen(req, res, 'xem');
      if (!quyen) return;
      if (!mongoose.isValidObjectId(req.params.id)) throw loiNghiepVu('Mã khoản khấu trừ không hợp lệ.');
      const doc = await h.KhauTruCongNoKhach.findOne({
        _id: req.params.id,
        ...dieuKienPhamViPhieu(quyen)
      }).select('tep').lean();
      if (!doc?.tep?.thamChieu && !doc?.tep?.maTep) throw loiNghiepVu('Không tìm thấy tệp đính kèm.', 404);
      res.set('Cache-Control', 'no-store');
      return res.json({ success: true, data: await docTepUnc(h.Order, doc.tep) });
    } catch (loi) {
      return baoLoi(res, loi);
    }
  });

  router.post('/khau-tru', async (req, res) => {
    try {
      const quyen = await layQuyen(req, res, 'gui');
      if (!quyen) return;
      const tenKhachHang = await resolveCustomerName(req.body?.customerId || req.body?.tenKhachHang);
      if (!tenKhachHang) throw loiNghiepVu('Vui lòng chọn khách hàng.');
      const loai = String(req.body?.loai || '').trim();
      if (!loai || loai.length > 120) throw loiNghiepVu('Vui lòng chọn hoặc nhập loại khấu trừ.');
      const chieuDieuChinh = chuanHoaChieuDieuChinh(req.body?.chieuDieuChinh);
      const soTien = Number(req.body?.soTien);
      if (!Number.isSafeInteger(soTien) || soTien <= 0) throw loiNghiepVu('Số tiền khấu trừ phải là số nguyên dương.');
      const ngayPhatSinh = String(req.body?.ngayPhatSinh || '').trim();
      if (!kiemTraNgay(ngayPhatSinh)) throw loiNghiepVu('Ngày phát sinh không hợp lệ.');
      const namPhatSinh = Number(ngayPhatSinh.slice(0, 4));
      const daKhoaSo = await KhoaSoCongNoKhach.exists({ tenKhachHang, nam: namPhatSinh });
      if (daKhoaSo) {
        throw loiNghiepVu(`Công nợ năm ${namPhatSinh} của khách hàng "${tenKhachHang}" đã khóa sổ, không thể thêm khoản khấu trừ.`, 409);
      }
      const kyApDung = String(req.body?.kyApDung || ngayPhatSinh.slice(0, 7)).trim();
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(kyApDung)) throw loiNghiepVu('Kỳ áp dụng không hợp lệ.');
      const ghiChu = String(req.body?.ghiChu || '').trim().slice(0, 500);

      let nhanVienPhuTrach = quyen.nhanVienScope || String(req.body?.nhanVienPhuTrach || '').trim();
      if (!nhanVienPhuTrach) {
        const donGanNhat = await h.Order.findOne({ 'Tên Khách Hàng': tenKhachHang, archivedAt: null })
          .select('Nhân Viên Đăng Ký')
          .sort({ registeredAtDate: -1, _id: -1 })
          .lean();
        nhanVienPhuTrach = String(donGanNhat?.['Nhân Viên Đăng Ký'] || '').trim();
      }

      let tep;
      if (req.body?.tep?.duLieu) {
        kiemTraTepUnc(req.body.tep.duLieu);
        const tenTep = String(req.body.tep.ten || 'chung-tu').trim().slice(0, 255);
        tep = await luuTepUnc(h.Order, { ten: tenTep, duLieu: req.body.tep.duLieu });
      }

      const trangThai = quyen.isAdmin ? 'Đã Duyệt' : 'Chờ Duyệt';
      const nguoi = String(req.auth?.username || '').trim();
      const doc = await h.KhauTruCongNoKhach.create({
        tenKhachHang,
        nhanVienPhuTrach,
        loai,
        chieuDieuChinh,
        soTien,
        ngayPhatSinh,
        kyApDung,
        ngayPhatSinhDate: new Date(`${ngayPhatSinh}T00:00:00.000Z`),
        ghiChu,
        ...(tep ? { tep } : {}),
        trangThai,
        nguoiGui: nguoi,
        ...(quyen.isAdmin ? { nguoiDuyet: nguoi, ngayDuyet: new Date() } : {})
      });
      return res.status(201).json({ success: true, data: doc });
    } catch (loi) {
      return baoLoi(res, loi);
    }
  });

  router.put('/khau-tru/:id/duyet', async (req, res) => {
    try {
      const quyen = await layQuyen(req, res, 'duyet');
      if (!quyen) return;
      if (!mongoose.isValidObjectId(req.params.id)) throw loiNghiepVu('Mã khoản khấu trừ không hợp lệ.');
      const trangThai = String(req.body?.trangThai || '').trim();
      if (!['Đã Duyệt', 'Từ Chối'].includes(trangThai)) throw loiNghiepVu('Trạng thái duyệt không hợp lệ.');
      const lyDoTuChoi = String(req.body?.lyDoTuChoi || '').trim().slice(0, 300);
      if (trangThai === 'Từ Chối' && !lyDoTuChoi) throw loiNghiepVu('Vui lòng nhập lý do từ chối.');

      const doc = await h.KhauTruCongNoKhach.findOneAndUpdate(
        { _id: req.params.id, trangThai: 'Chờ Duyệt' },
        {
          $set: {
            trangThai,
            lyDoTuChoi: trangThai === 'Từ Chối' ? lyDoTuChoi : '',
            nguoiDuyet: String(req.auth?.username || '').trim(),
            ngayDuyet: new Date()
          }
        },
        { new: true }
      ).lean();
      if (!doc) throw loiNghiepVu('Không tìm thấy khoản khấu trừ đang chờ duyệt.', 409);
      return res.json({ success: true, data: doc });
    } catch (loi) {
      return baoLoi(res, loi);
    }
  });

  router.put('/khau-tru/:id', async (req, res) => {
    try {
      const quyen = await layQuyen(req, res, 'gui');
      if (!quyen) return;
      if (!mongoose.isValidObjectId(req.params.id)) throw loiNghiepVu('Mã khoản khấu trừ không hợp lệ.');
      const doc = await h.KhauTruCongNoKhach.findById(req.params.id).lean();
      if (!doc) throw loiNghiepVu('Không tìm thấy khoản khấu trừ.', 404);
      if (!quyen.isAdmin) {
        if (doc.trangThai !== 'Chờ Duyệt' || doc.nguoiGui !== String(req.auth?.username || '').trim()) {
          throw loiNghiepVu('Bạn chỉ có thể chỉnh sửa khoản khấu trừ đang chờ duyệt do mình tạo.', 403);
        }
      }

      const loai = String(req.body?.loai || '').trim();
      if (!loai || loai.length > 120) throw loiNghiepVu('Vui lòng chọn hoặc nhập loại khấu trừ.');
      const chieuDieuChinh = chuanHoaChieuDieuChinh(req.body?.chieuDieuChinh, doc.chieuDieuChinh || 'giam_no');
      const soTien = Number(req.body?.soTien);
      if (!Number.isSafeInteger(soTien) || soTien <= 0) throw loiNghiepVu('Số tiền khấu trừ phải là số nguyên dương.');
      const ngayPhatSinh = String(req.body?.ngayPhatSinh || '').trim();
      if (!kiemTraNgay(ngayPhatSinh)) throw loiNghiepVu('Ngày phát sinh không hợp lệ.');

      const namCu = Number(String(doc.ngayPhatSinh || '').slice(0, 4));
      const namMoi = Number(ngayPhatSinh.slice(0, 4));
      const cacNamKiemTra = [...new Set([namCu, namMoi].filter(n => Number.isInteger(n) && n >= 2000 && n <= 2100))];
      for (const namKt of cacNamKiemTra) {
        const daKhoaSo = await KhoaSoCongNoKhach.exists({ tenKhachHang: doc.tenKhachHang, nam: namKt });
        if (daKhoaSo) {
          throw loiNghiepVu(`Công nợ năm ${namKt} của khách hàng "${doc.tenKhachHang}" đã khóa sổ, không thể chỉnh sửa khoản khấu trừ.`, 409);
        }
      }

      const kyApDung = String(req.body?.kyApDung || ngayPhatSinh.slice(0, 7)).trim();
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(kyApDung)) throw loiNghiepVu('Kỳ áp dụng không hợp lệ.');
      const ghiChu = String(req.body?.ghiChu || '').trim().slice(0, 500);

      let tepMoi = null;
      if (req.body?.tep?.duLieu) {
        kiemTraTepUnc(req.body.tep.duLieu);
        const tenTep = String(req.body.tep.ten || 'chung-tu').trim().slice(0, 255);
        tepMoi = await luuTepUnc(h.Order, { ten: tenTep, duLieu: req.body.tep.duLieu });
      }

      const updateFields = {
        loai,
        chieuDieuChinh,
        soTien,
        ngayPhatSinh,
        kyApDung,
        ngayPhatSinhDate: new Date(`${ngayPhatSinh}T00:00:00.000Z`),
        ghiChu,
        ...(tepMoi ? { tep: tepMoi } : {})
      };

      let updated;
      try {
        updated = await h.KhauTruCongNoKhach.findByIdAndUpdate(
          req.params.id,
          { $set: updateFields },
          { new: true }
        ).lean();
      } catch (err) {
        if (tepMoi) xoaTepUnc(h.Order, tepMoi).catch(() => {});
        throw err;
      }

      if (tepMoi && (doc.tep?.thamChieu || doc.tep?.maTep)) {
        xoaTepUnc(h.Order, doc.tep).catch(() => {});
      }

      return res.json({ success: true, data: updated });
    } catch (loi) {
      return baoLoi(res, loi);
    }
  });

  router.delete('/khau-tru/:id', async (req, res) => {
    try {
      const quyen = await layQuyen(req, res, 'gui');
      if (!quyen) return;
      if (!mongoose.isValidObjectId(req.params.id)) throw loiNghiepVu('Mã khoản khấu trừ không hợp lệ.');
      const doc = await h.KhauTruCongNoKhach.findById(req.params.id).lean();
      if (!doc) throw loiNghiepVu('Không tìm thấy khoản khấu trừ.', 404);
      if (!quyen.isAdmin) {
        if (doc.trangThai !== 'Chờ Duyệt' || doc.nguoiGui !== String(req.auth?.username || '').trim()) {
          throw loiNghiepVu('Bạn chỉ có thể xóa khoản khấu trừ đang chờ duyệt do mình tạo.', 403);
        }
      }
      const namPhatSinh = Number(String(doc.ngayPhatSinh || '').slice(0, 4));
      if (Number.isInteger(namPhatSinh) && namPhatSinh >= 2000 && namPhatSinh <= 2100) {
        const daKhoaSo = await KhoaSoCongNoKhach.exists({ tenKhachHang: doc.tenKhachHang, nam: namPhatSinh });
        if (daKhoaSo) {
          throw loiNghiepVu(`Công nợ năm ${namPhatSinh} của khách hàng "${doc.tenKhachHang}" đã khóa sổ, không thể xóa khoản khấu trừ.`, 409);
        }
      }
      await h.KhauTruCongNoKhach.deleteOne({ _id: req.params.id });
      if (doc.tep?.thamChieu || doc.tep?.maTep) {
        xoaTepUnc(h.Order, doc.tep).catch(() => {});
      }
      return res.json({ success: true });
    } catch (loi) {
      return baoLoi(res, loi);
    }
  });

  router.get('/', async (req, res) => {
    try {
      const quyen = await layQuyen(req, res, 'xem');
      if (!quyen) return;
      const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
      const status = String(req.query.status || 'ALL').trim();
      const q = String(req.query.q || '').trim().slice(0, 120);

      const filter = { ...dieuKienPhamViPhieu(quyen) };
      if (status && status !== 'ALL' && CAC_TRANG_THAI.has(status)) filter.trangThai = status;
      if (q) {
        const regex = new RegExp(escapeRegex(q), 'i');
        filter.$or = [
          { maPhieuGop: regex },
          { tenKhachHang: regex },
          { maGiaoDich: regex },
          { 'danhSachPhanBo.maDon': regex }
        ];
      }

      const [total, choDuyet, items] = await Promise.all([
        h.PhieuUncGop.countDocuments(filter),
        h.PhieuUncGop.countDocuments({ ...dieuKienPhamViPhieu(quyen), trangThai: 'Chờ Duyệt' }),
        h.PhieuUncGop.find(filter)
          .select('maPhieuGop tenKhachHang nhanVienPhuTrach tongSoTien tongPhanBo chuaPhanBo ngayThanhToan kyThanhToan tenNganHang maGiaoDich ghiChu tep.ten danhSachPhanBo khauTruKemTheo canhBaoTrungUnc trangThai nguoiGui ngayGui nguoiDuyet ngayDuyet lyDoTuChoi createdAt')
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean()
      ]);

      return res.json({
        success: true,
        data: {
          items: items.map(({ tep, ...rest }) => ({ ...rest, tenTep: tep?.ten || '', coTep: Boolean(tep?.ten) })),
          total,
          choDuyet,
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(total / limit))
        }
      });
    } catch (loi) {
      return baoLoi(res, loi);
    }
  });

  router.get('/:id/file', async (req, res) => {
    try {
      const quyen = await layQuyen(req, res, 'xem');
      if (!quyen) return;
      if (!mongoose.isValidObjectId(req.params.id)) throw loiNghiepVu('Mã phiếu UNC gộp không hợp lệ.');
      const phieu = await h.PhieuUncGop.findOne({
        _id: req.params.id,
        ...dieuKienPhamViPhieu(quyen)
      }).select('tep').lean();
      if (!phieu?.tep?.thamChieu && !phieu?.tep?.maTep) throw loiNghiepVu('Không tìm thấy tệp UNC.', 404);
      res.set('Cache-Control', 'no-store');
      return res.json({ success: true, data: await docTepUnc(h.Order, phieu.tep) });
    } catch (loi) {
      return baoLoi(res, loi);
    }
  });

  router.post('/', async (req, res) => {
    try {
      const quyen = await layQuyen(req, res, 'gui');
      if (!quyen) return;

      const tenKhachHang = await resolveCustomerName(req.body?.customerId || req.body?.tenKhachHang);
      if (!tenKhachHang) throw loiNghiepVu('Vui lòng chọn khách hàng.');

      const tongSoTien = Number(req.body?.tongSoTien);
      if (!Number.isSafeInteger(tongSoTien) || tongSoTien <= 0) {
        throw loiNghiepVu('Tổng số tiền UNC phải là số nguyên dương.');
      }

      const ngayThanhToan = String(req.body?.ngayThanhToan || '').trim();
      if (!kiemTraNgay(ngayThanhToan)) throw loiNghiepVu('Ngày thanh toán UNC không hợp lệ.');
      const kyThanhToan = String(req.body?.kyThanhToan || ngayThanhToan.slice(0, 7)).trim();
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(kyThanhToan)) throw loiNghiepVu('Kỳ thanh toán UNC không hợp lệ.');

      const tenNganHang = String(req.body?.tenNganHang || '').trim().slice(0, 100);
      const maGiaoDich = String(req.body?.maGiaoDich || '').trim().slice(0, 100);
      const ghiChu = String(req.body?.ghiChu || '').trim().slice(0, 1000);
      const maGiaoDichChuan = chuanHoaMaGiaoDich(maGiaoDich);

      let tepInfo;
      let maBamTep = '';
      if (req.body?.tep !== undefined && req.body?.tep !== null) {
        if (!req.body.tep || typeof req.body.tep !== 'object' || !req.body.tep.ten || !req.body.tep.duLieu) {
          throw loiNghiepVu('Dữ liệu tệp UNC không hợp lệ.');
        }
        kiemTraTepUnc(req.body.tep.duLieu);
        maBamTep = tinhMaBamTepDataUrl(req.body.tep.duLieu);
        tepInfo = {
          ten: String(req.body.tep.ten).trim().slice(0, 255),
          duLieu: req.body.tep.duLieu
        };
      }

      const phanBoRaw = Array.isArray(req.body?.danhSachPhanBo) ? req.body.danhSachPhanBo : [];
      const orderIds = phanBoRaw.map(m => m?.orderId).filter(id => mongoose.isValidObjectId(id));
      if (orderIds.length !== phanBoRaw.length) {
        throw loiNghiepVu('Danh sách đơn hàng phân bổ chứa mã đơn không hợp lệ.');
      }

      const baseFilter = h.buildOrderFilter({}, { scopeUser: quyen.user });
      const danhSachDonDb = await h.Order.find({
        ...baseFilter,
        'Tên Khách Hàng': tenKhachHang,
        _id: { $in: orderIds }
      }).lean();

      const { danhSachPhanBo, tongPhanBo, chuaPhanBo } = chuanHoaVaKiemTraPhanBo(
        danhSachDonDb,
        tongSoTien,
        phanBoRaw
      );

      const canhBaoTrungUnc = await kiemTraTrungUncGop(h.Order, h.PhieuUncGop, {
        tongSoTien,
        ngayThanhToan,
        tenNganHang,
        maGiaoDich,
        ghiChu,
        maBamTep,
        xacNhanTrungUnc: req.body?.xacNhanTrungUnc,
        lyDoTrungUnc: req.body?.lyDoTrungUnc,
        nguoiGui: req.auth?.username
      });

      const khauTruRaw = Array.isArray(req.body?.khauTruKemTheo) ? req.body.khauTruKemTheo : [];
      const khauTruHopLe = khauTruRaw
        .filter(item => item && Number(item.soTien) > 0)
        .map((item, idx) => {
          const loai = String(item.loai || '').trim();
          const soTien = Number(item.soTien);
          if (!loai || loai.length > 120) throw loiNghiepVu(`Khoản khấu trừ ${idx + 1}: thiếu loại phí.`);
          if (!Number.isSafeInteger(soTien) || soTien <= 0) throw loiNghiepVu(`Khoản khấu trừ ${idx + 1}: số tiền phải là số nguyên dương.`);
          return {
            loai,
            soTien,
            ghiChu: String(item.ghiChu || '').trim().slice(0, 500)
          };
        });

      const tepDaLuu = tepInfo ? await luuTepUnc(h.Order, tepInfo) : undefined;
      const maPhieuGop = `UG-${ngayThanhToan.replace(/-/g, '').slice(2)}-${randomUUID().slice(0, 6).toUpperCase()}`;
      const nhanVienPhuTrach = quyen.nhanVienScope
        || String(danhSachDonDb[0]?.['Nhân Viên Đăng Ký'] || '').trim();

      const khauTruKemTheo = [];
      for (const kt of khauTruHopLe) {
        const createdKt = await h.KhauTruCongNoKhach.create({
          tenKhachHang,
          nhanVienPhuTrach,
          loai: kt.loai,
          soTien: kt.soTien,
          ngayPhatSinh: ngayThanhToan,
          kyApDung: kyThanhToan,
          ngayPhatSinhDate: new Date(`${ngayThanhToan}T00:00:00.000Z`),
          ghiChu: kt.ghiChu,
          maPhieuGop,
          trangThai: 'Chờ Duyệt',
          nguoiGui: String(req.auth?.username || '').trim()
        });
        khauTruKemTheo.push({
          khauTruId: createdKt._id,
          loai: kt.loai,
          soTien: kt.soTien,
          ghiChu: kt.ghiChu
        });
      }

      const phieuGop = await h.PhieuUncGop.create({
        maPhieuGop,
        tenKhachHang,
        nhanVienPhuTrach,
        tongSoTien,
        tongPhanBo,
        chuaPhanBo,
        ngayThanhToan,
        kyThanhToan,
        tenNganHang,
        maGiaoDich,
        maGiaoDichChuan,
        maBamTep,
        ghiChu,
        ...(tepDaLuu ? { tep: tepDaLuu } : {}),
        danhSachPhanBo,
        khauTruKemTheo,
        ...(canhBaoTrungUnc ? { canhBaoTrungUnc } : {}),
        trangThai: 'Chờ Duyệt',
        nguoiGui: String(req.auth?.username || '').trim(),
        ngayGui: new Date()
      });

      return res.status(201).json({ success: true, data: phieuGop });
    } catch (loi) {
      return baoLoi(res, loi);
    }
  });

  router.put('/:id/duyet', async (req, res) => {
    try {
      const quyen = await layQuyen(req, res, 'duyet');
      if (!quyen) return;
      if (!mongoose.isValidObjectId(req.params.id)) throw loiNghiepVu('Mã phiếu UNC gộp không hợp lệ.');

      const ketQua = await duyetPhieuUncGop({
        Order: h.Order,
        PhieuUncGop: h.PhieuUncGop,
        KhauTruCongNoKhach: h.KhauTruCongNoKhach,
        id: req.params.id,
        trangThai: String(req.body?.trangThai || '').trim(),
        lyDoTuChoi: req.body?.lyDoTuChoi,
        nguoiDuyet: req.auth?.username || '',
        req,
        ghiLichSu: h.ghiLichSu
      });
      return res.json({ success: true, data: ketQua });
    } catch (loi) {
      return baoLoi(res, loi);
    }
  });

  return router;
};
