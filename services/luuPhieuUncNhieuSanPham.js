const { kiemTraDanhSach, taoPhieuUnc, xuLyPhieuUnc } = require('./quanLyPhieuUncNhieuSanPham');
const { luuTepUnc, xoaTepUnc } = require('./tepUncMongo');
const { tinhTongChiTiet } = require('./chiTietDonHang');
const { kiemTraTrungUncTruocKhiLuu } = require('./kiemTraTrungUnc');

function loiTrangThai(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function xuLyDuLieu(ham) {
  try { return ham(); }
  catch (loi) { loi.statusCode = 400; throw loi; }
}

async function docDon(Order, boLoc) {
  const don = await Order.findOne(boLoc).select({
    chiTietSanPham: 1, phieuUnc: 1, 'Số Tiền UNC': 1, 'Thực Thu': 1,
    'KH Thanh Toán': 1, 'Còn lại': 1, 'Ngày KH thanh toán': 1
  }).lean();
  if (!don) throw loiTrangThai('Không tìm thấy đơn hàng.', 404);
  if (!Array.isArray(don.chiTietSanPham) || !don.chiTietSanPham.length) {
    throw loiTrangThai('Đơn hàng không có chi tiết sản phẩm hợp lệ.', 400);
  }
  if (don.phieuUnc !== undefined && !Array.isArray(don.phieuUnc)) {
    throw loiTrangThai('Danh sách phiếu UNC của đơn không hợp lệ.', 409);
  }
  return don;
}

function dieuKienPhienBan(boLoc, don) {
  return {
    $and: [
      boLoc,
      { chiTietSanPham: don.chiTietSanPham },
      don.phieuUnc === undefined ? { phieuUnc: { $exists: false } } : { phieuUnc: don.phieuUnc },
      don['Số Tiền UNC'] === undefined ? { 'Số Tiền UNC': { $exists: false } } : { 'Số Tiền UNC': don['Số Tiền UNC'] },
      ...['Thực Thu', 'KH Thanh Toán', 'Còn lại', 'Ngày KH thanh toán'].map(truong => don[truong] === undefined
        ? { [truong]: { $exists: false } } : { [truong]: don[truong] })
    ]
  };
}

async function ghiDon(Order, boLoc, don, capNhat) {
  const ketQua = await Order.findOneAndUpdate(dieuKienPhienBan(boLoc, don), { $set: capNhat }, { new: true, projection: { _id: 1 } }).lean();
  if (!ketQua) throw loiTrangThai('Đơn hoặc phiếu UNC đã thay đổi. Vui lòng tải lại và thử lại.', 409);
}

async function luuPhieuUnc(Order, boLoc, thongTin, nguoiGui = '') {
  const don = await docDon(Order, boLoc);
  const phieu = xuLyDuLieu(() => {
    kiemTraDanhSach(don.phieuUnc || []);
    if ((don.phieuUnc || []).length + (Number(don['Số Tiền UNC']) > 0 ? 1 : 0) >= 5) {
      throw new Error('Mỗi đơn hàng chỉ được có tối đa 5 phiếu UNC.');
    }
    return taoPhieuUnc(don.chiTietSanPham, thongTin);
  });
  const canhBaoTrungUnc = await kiemTraTrungUncTruocKhiLuu(Order, {
    orderId: don._id,
    soTien: phieu.soTien,
    ngay: phieu.ngay,
    tenNganHang: phieu.tenNganHang,
    maGiaoDich: phieu.maGiaoDich,
    ghiChu: phieu.ghiChu,
    maBamTep: phieu.maBamTep,
    xacNhanTrungUnc: thongTin?.xacNhanTrungUnc,
    lyDoTrungUnc: thongTin?.lyDoTrungUnc,
    nguoiGui
  });
  if (canhBaoTrungUnc) phieu.canhBaoTrungUnc = canhBaoTrungUnc;
  if (phieu.tep) phieu.tep = await luuTepUnc(Order, phieu.tep);
  const danhSach = [...(don.phieuUnc || []), phieu];
  try {
    await ghiDon(Order, boLoc, don, { phieuUnc: danhSach });
  } catch (loi) {
    if ((phieu.tep?.thamChieu || phieu.tep?.maTep) && loi.statusCode === 409) {
      try { await xoaTepUnc(Order, phieu.tep); }
      catch (loiXoa) { console.error('Không thể dọn tệp UNC sau lỗi lưu phiếu:', loiXoa.message); }
    } else if (phieu.tep?.thamChieu || phieu.tep?.maTep) {
      console.error('Chưa xác định kết quả lưu phiếu UNC; giữ tệp để đối chiếu:', String(phieu.tep.thamChieu || phieu.tep.maTep));
    }
    throw loi;
  }
  const { tep, ...ketQua } = phieu;
  return { ...ketQua, coTep: Boolean(tep) };
}

async function suaPhieuUnc(Order, boLoc, maPhieu, thongTin, nguoiGui = '') {
  const don = await docDon(Order, boLoc);
  kiemTraDanhSach(don.phieuUnc || []);
  const viTri = (don.phieuUnc || []).findIndex(item => item.maPhieu === maPhieu);
  if (viTri < 0) throw loiTrangThai('Không tìm thấy phiếu UNC.', 404);
  const phieuCu = don.phieuUnc[viTri];
  if (phieuCu.trangThai === 'Đã Duyệt' && !Array.isArray(don.chiTietSanPham)) {
    throw loiTrangThai('Dữ liệu sản phẩm không hợp lệ, không thể hoàn tác thanh toán.', 409);
  }
  const duLieu = xuLyDuLieu(() => taoPhieuUnc(don.chiTietSanPham, {
    ...thongTin,
    ...(thongTin?.tep == null && phieuCu.tep ? {} : {})
  }));
  let tepMoi = duLieu.tep;
  if (!tepMoi && phieuCu.tep) tepMoi = phieuCu.tep;
  const maBamTep = duLieu.maBamTep || phieuCu.maBamTep || '';
  const canhBaoTrungUnc = await kiemTraTrungUncTruocKhiLuu(Order, {
    orderId: don._id,
    boQuaMaPhieu: maPhieu,
    soTien: duLieu.soTien,
    ngay: duLieu.ngay,
    tenNganHang: duLieu.tenNganHang,
    maGiaoDich: duLieu.maGiaoDich,
    ghiChu: duLieu.ghiChu,
    maBamTep,
    xacNhanTrungUnc: thongTin?.xacNhanTrungUnc,
    lyDoTrungUnc: thongTin?.lyDoTrungUnc,
    nguoiGui
  });
  const phieuMoi = {
    ...duLieu,
    maPhieu,
    ...(maBamTep ? { maBamTep } : {}),
    ...(canhBaoTrungUnc ? { canhBaoTrungUnc } : {}),
    ...(tepMoi ? { tep: tepMoi } : {}),
    trangThai: 'Chờ Duyệt',
    lyDoTuChoi: '',
    nguoiDuyet: ''
  };
  const daLuuTepMoi = Boolean(phieuMoi.tep?.duLieu);
  if (daLuuTepMoi) phieuMoi.tep = await luuTepUnc(Order, phieuMoi.tep);
  const danhSach = don.phieuUnc.map((item, index) => index === viTri ? phieuMoi : item);
  let chiTietSanPham = don.chiTietSanPham;
  let capNhat = { phieuUnc: danhSach };
  if (phieuCu.trangThai === 'Đã Duyệt') {
    const duSoKhoanThanhToan = don.chiTietSanPham.reduce((tong, dong) =>
      tong + (dong.thanhToanKhach || []).filter(lan => lan.maPhieuUnc === maPhieu).length, 0);
    if (!duSoKhoanThanhToan) {
      throw loiTrangThai('Không tìm thấy khoản thanh toán của phiếu UNC đã duyệt để hoàn tác.', 409);
    }
    chiTietSanPham = don.chiTietSanPham.map(dong => {
      const daGhiNhan = (dong.thanhToanKhach || []).some(lan => lan.maPhieuUnc === maPhieu);
      if (!daGhiNhan) return dong;
      return { ...dong, thanhToanKhach: dong.thanhToanKhach.filter(lan => lan.maPhieuUnc !== maPhieu) };
    });
    const tong = tinhTongChiTiet(chiTietSanPham).tatCa;
    capNhat = {
      phieuUnc: danhSach,
      chiTietSanPham,
      'KH Thanh Toán': tong.khachDaThanhToan,
      'Còn lại': Math.max(0, tong.phaiThuKhach - tong.khachDaThanhToan)
    };
  }
  try {
    await ghiDon(Order, boLoc, don, capNhat);
  } catch (loi) {
    if (daLuuTepMoi && (phieuMoi.tep?.thamChieu || phieuMoi.tep?.maTep) && loi.statusCode === 409) {
      try { await xoaTepUnc(Order, phieuMoi.tep); }
      catch (loiXoa) { console.error('Không thể dọn tệp UNC sau lỗi sửa phiếu:', loiXoa.message); }
    }
    throw loi;
  }
  if (daLuuTepMoi && phieuCu.tep) {
    const refCu = phieuCu.tep.thamChieu || '';
    const refMoi = phieuMoi.tep?.thamChieu || '';
    if (refCu && refCu !== refMoi) {
      const conDung = await Order.exists({ $or: [{ 'Ảnh UNC': refCu }, { 'phieuUnc.tep.thamChieu': refCu }] });
      if (!conDung) xoaTepUnc(Order, phieuCu.tep).catch(() => {});
    } else if (phieuCu.tep.maTep && String(phieuCu.tep.maTep) !== String(phieuMoi.tep?.maTep || '')) {
      xoaTepUnc(Order, phieuCu.tep).catch(() => {});
    }
  }
  const { tep, ...ketQua } = phieuMoi;
  return { ...ketQua, coTep: Boolean(tep), before: { ...phieuCu, tep: undefined }, daHoanTac: phieuCu.trangThai === 'Đã Duyệt' };
}

async function luuKetQuaDuyetUnc(Order, boLoc, maPhieu, trangThai, lyDoTuChoi, nguoiDuyet) {
  const don = await docDon(Order, boLoc);
  const ketQua = xuLyDuLieu(() => xuLyPhieuUnc(don.chiTietSanPham, don.phieuUnc || [], maPhieu, trangThai, lyDoTuChoi, nguoiDuyet));
  if (trangThai === 'Đã Duyệt') {
    const phieuDaDuyet = ketQua.phieuUnc?.find(item => item.maPhieu === maPhieu);
    const tong = tinhTongChiTiet(ketQua.chiTietSanPham).tatCa;
    ketQua['KH Thanh Toán'] = tong.khachDaThanhToan;
    ketQua['Còn lại'] = Math.max(0, tong.phaiThuKhach - tong.khachDaThanhToan);
    ketQua['TÌNH TRẠNG'] = 'Đã Thanh Toán';
    ketQua['Hình Thức Thanh Toán'] = 'Chuyển Khoản';
    if (don['Thực Thu'] === undefined || don['Thực Thu'] === null || String(don['Thực Thu']).trim() === '') {
      ketQua['Thực Thu'] = phieuDaDuyet.soTien;
    }
    if ((don['Ngày KH thanh toán'] === undefined || don['Ngày KH thanh toán'] === null || String(don['Ngày KH thanh toán']).trim() === '')
        && phieuDaDuyet?.ngay) {
      ketQua['Ngày KH thanh toán'] = phieuDaDuyet.ngay;
    }
  }
  await ghiDon(Order, boLoc, don, ketQua);
  const phieu = ketQua.phieuUnc.find(item => item.maPhieu === maPhieu);
  const { tep, ...anTep } = phieu;
  return { ...anTep, coTep: Boolean(tep) };
}

module.exports = { luuPhieuUnc, suaPhieuUnc, luuKetQuaDuyetUnc };
