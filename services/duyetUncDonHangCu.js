function loiTrangThai(message, statusCode) {
  const loi = new Error(message);
  loi.statusCode = statusCode;
  return loi;
}

function dieuKienPhienBan(don, truong) {
  return don[truong] === undefined ? { [truong]: { $exists: false } } : { [truong]: don[truong] };
}

function giaTriRong(value) {
  return value === undefined || value === null || String(value).trim() === '';
}

function soTien(value) {
  if (typeof value === 'number') return value;
  return Number(String(value ?? '').replace(/[^0-9-]/g, ''));
}

function tinhThanhToanSauDuyet(don) {
  const soTienUnc = soTien(don['Số Tiền UNC']);
  const daThanhToan = giaTriRong(don['KH Thanh Toán']) ? 0 : soTien(don['KH Thanh Toán']);
  const chuaCoThucThu = giaTriRong(don['Thực Thu']);
  const thucThu = chuaCoThucThu ? soTienUnc : soTien(don['Thực Thu']);
  if (!Number.isFinite(soTienUnc) || soTienUnc <= 0 || !Number.isFinite(daThanhToan) || !Number.isFinite(thucThu)) {
    throw loiTrangThai('Dữ liệu thanh toán không hợp lệ; vui lòng kiểm tra đơn hàng.', 409);
  }
  const tongDaThanhToan = daThanhToan + soTienUnc;
  if (!Number.isFinite(tongDaThanhToan)) throw loiTrangThai('Tổng thanh toán vượt giới hạn cho phép.', 409);
  return {
    ...(chuaCoThucThu ? { 'Thực Thu': soTienUnc } : {}),
    'KH Thanh Toán': tongDaThanhToan,
    'Còn lại': Math.max(0, thucThu - tongDaThanhToan)
  };
}

async function luuKetQuaUncDonHangCu(Order, don, trangThai, lyDoTuChoi, nguoiDuyet = '') {
  if (don['Trạng Thái UNC'] === 'Đã Duyệt') {
    throw loiTrangThai('Phiếu UNC đã được duyệt và không thể xử lý lại.', 409);
  }
  const capNhat = {
    'Trạng Thái UNC': trangThai,
    'Ghi Chú Từ Chối UNC': trangThai === 'Từ Chối' ? lyDoTuChoi : '',
    'Người Duyệt UNC': String(nguoiDuyet).trim().slice(0, 120)
  };
  if (trangThai === 'Đã Duyệt') {
    Object.assign(capNhat, tinhThanhToanSauDuyet(don));
    capNhat['TÌNH TRẠNG'] = 'Đã Thanh Toán';
    capNhat['Hình Thức Thanh Toán'] = 'Chuyển Khoản';
    if (giaTriRong(don['Ngày KH thanh toán']) && !giaTriRong(don['Ngày Thanh Toán UNC'])) {
      capNhat['Ngày KH thanh toán'] = don['Ngày Thanh Toán UNC'];
    }
  }

  const dieuKien = [
    { _id: don._id },
    { 'Số Tiền UNC': don['Số Tiền UNC'] },
    ...['Trạng Thái UNC', 'KH Thanh Toán', 'Thực Thu', 'Còn lại', 'Ngày KH thanh toán'].map(truong => dieuKienPhienBan(don, truong))
  ];
  return Order.findOneAndUpdate({ $and: dieuKien }, { $set: capNhat }, { new: true });
}

module.exports = { luuKetQuaUncDonHangCu };
