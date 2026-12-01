const mongoose = require('mongoose');
const { chuanHoaChiTiet, tinhTongChiTiet, kiemTraNgay } = require('./chiTietDonHang');
const { taoDong, layGiaDanhMuc, layThongTinDanhMuc, cacTrangThai } = require('../public/js/chi-tiet-san-pham-tao-don');

function chuanHoaNgay(giaTri) {
  const chuoi = String(giaTri || '').trim();
  if (kiemTraNgay(chuoi)) return chuoi;
  const ddmmyyyy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(chuoi);
  const ketQua = ddmmyyyy ? `${ddmmyyyy[3]}-${ddmmyyyy[2]}-${ddmmyyyy[1]}` : '';
  return kiemTraNgay(ketQua) ? ketQua : '';
}

function docSo(don, truong, macDinh = 0) {
  const giaTri = don[truong] ?? macDinh;
  const so = Number(String(giaTri).replace(/[^\d-]/g, ''));
  return Number.isSafeInteger(so) && so >= 0 ? so : macDinh;
}

async function dongCuTuDon(don, SanPham) {
  const tenGoi = String(don['Gói '] || don['Tên Sản Phẩm'] || '').trim();
  const ncc = String(don.NCC || '').trim();
  if (!tenGoi || !ncc) throw Object.assign(new Error('Đơn cũ thiếu tên gói hoặc NCC, không thể chuyển sang nhiều dòng.'), { statusCode: 409 });
  const sanPham = await SanPham.findOne({
    NCC: ncc,
    $or: [
      { 'TÊN SẢN PHẨM': tenGoi }, { 'Tên Sản Phẩm': tenGoi }, { 'Gói ': tenGoi }, { Gói: tenGoi }
    ]
  }).select({
    'TÊN SẢN PHẨM': 1, 'Tên Sản Phẩm': 1, 'Gói ': 1, Gói: 1,
    'LOẠI SẢN PHẨM': 1, 'Loại Sản Phẩm': 1, NCC: 1, 'HÌnh Thức': 1, 'Hình Thức': 1,
    'GIÁ SAU THUẾ': 1, 'SAU THUẾ': 1, 'Giá Sau Thuế': 1, 'Gia Sau Thuế': 1, 'Gia Sau Thue': 1,
    'THỰC ĐÓNG CÔNG TY': 1, 'Thực Đóng Công Ty': 1, 'Thực Đóng Cty': 1,
    'THỰC CÔNG NỢ CTY': 1, 'THỰC CÔNG NỢ CTY (VNĐ)': 1
  }).lean();
  if (!sanPham) throw Object.assign(new Error('Không tìm thấy gói hiện tại trong danh mục, không thể chuyển đơn sang nhiều dòng.'), { statusCode: 409 });
  const daThanhToan = docSo(don, 'KH Thanh Toán');
  const ngayThanhToan = chuanHoaNgay(don['Ngày KH thanh toán']);
  if (daThanhToan > 0 && !ngayThanhToan) {
    throw Object.assign(new Error('Vui lòng bổ sung ngày khách thanh toán của đơn cũ trước khi chuyển sang nhiều dòng.'), { statusCode: 409 });
  }
  const thongTin = layThongTinDanhMuc(sanPham);
  return {
    maSanPham: String(sanPham._id),
    tenSanPham: sanPham['TÊN SẢN PHẨM'] || sanPham['Tên Sản Phẩm'] || sanPham['Gói '] || sanPham.Gói || tenGoi,
    ...thongTin,
    donViTinh: 'Gói',
    trangThai: don['TÌNH TRẠNG'] && cacTrangThai.includes(don['TÌNH TRẠNG']) ? don['TÌNH TRẠNG'] : 'Đang Xử Lý',
    soLuong: 1,
    giaBan: docSo(don, 'Thành Tiền'),
    giaDongCongTy: docSo(don, 'Thực Đóng Công Ty'),
    giaNoNcc: docSo(don, 'THỰC CÔNG NỢ CTY', docSo(don, 'Thực Đóng NCC')),
    phaiThuKhach: docSo(don, 'Thực Thu', docSo(don, 'Thành Tiền')),
    thanhToanKhach: daThanhToan > 0 ? [{ ngay: ngayThanhToan, soTien: daThanhToan }] : [],
    thanhToanNcc: []
  };
}

async function chuanBiThemSanPham(don, dauVao, SanPham) {
  const loi = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
  const maSanPham = String(dauVao?.maSanPham || '');
  if (!mongoose.isValidObjectId(maSanPham)) throw loi('Mã sản phẩm không hợp lệ.');
  const sanPham = await SanPham.findById(maSanPham).select({
    'TÊN SẢN PHẨM': 1, 'Tên Sản Phẩm': 1, 'Gói ': 1, Gói: 1,
    'LOẠI SẢN PHẨM': 1, 'Loại Sản Phẩm': 1, NCC: 1, 'HÌnh Thức': 1, 'Hình Thức': 1,
    'GIÁ SAU THUẾ': 1, 'SAU THUẾ': 1, 'Giá Sau Thuế': 1, 'Gia Sau Thuế': 1, 'Gia Sau Thue': 1,
    'THỰC ĐÓNG CÔNG TY': 1, 'Thực Đóng Công Ty': 1, 'Thực Đóng Cty': 1,
    'THỰC CÔNG NỢ CTY': 1, 'THỰC CÔNG NỢ CTY (VNĐ)': 1
  }).maxTimeMS(10000).lean();
  if (!sanPham) throw loi('Không tìm thấy sản phẩm.', 404);
  let dongMoi;
  try {
    const tenSanPham = sanPham['TÊN SẢN PHẨM'] || sanPham['Tên Sản Phẩm'] || sanPham['Gói '] || sanPham.Gói || 'Gói cước';
    dongMoi = taoDong({
      maSanPham,
      tenSanPham,
      ...layThongTinDanhMuc(sanPham),
      ...layGiaDanhMuc(sanPham),
      soLuong: dauVao.soLuong,
      donViTinh: dauVao.donViTinh || 'Gói',
      trangThai: dauVao.trangThai || 'Đang Xử Lý',
      phaiThuKhach: dauVao.phaiThuKhach ?? 0
    });
  } catch (error) { throw loi(error.message); }
  const hienTai = Array.isArray(don.chiTietSanPham)
    ? chuanHoaChiTiet(don.chiTietSanPham)
    : chuanHoaChiTiet([await dongCuTuDon(don, SanPham)]);
  if (hienTai.length >= 100) throw loi('Đơn hàng chỉ được tối đa 100 dòng sản phẩm.');
  const chiTietSanPham = chuanHoaChiTiet([...hienTai, dongMoi]);
  const tong = tinhTongChiTiet(chiTietSanPham);
  return { chiTietSanPham, tong, dongMoi: chiTietSanPham.at(-1) };
}

module.exports = { chuanBiThemSanPham };
