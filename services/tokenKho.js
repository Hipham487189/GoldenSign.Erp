const mongoose = require('mongoose');
const TokenKho = require('../models/TokenKho');
const TokenGiaoDich = require('../models/TokenGiaoDich');
const Employee = require('../models/Employee');
const SanPham = require('../models/SanPham');
const { taoBoLocSanPhamConApDung } = require('./sanPhamHetHan');

const chuanHoa = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/Đ/g, 'D').replace(/đ/g, 'd').toUpperCase().trim();
const soNguyen = (value, ten, toiDa = 1000000) => {
  const so = Number(value);
  if (!Number.isSafeInteger(so) || so < 1 || so > toiDa) throw new Error(`${ten} phải từ 1 đến ${toiDa.toLocaleString('vi-VN')}.`);
  return so;
};

async function kiemTraNccChuKySo(nhaCungCap) {
  const ncc = String(nhaCungCap || '').trim();
  const regexLoai = /^\s*CHỮ KÝ SỐ\s*$/i;
  const hopLe = await SanPham.exists({
    $and: [
      { $or: [{ 'LOẠI SẢN PHẨM': regexLoai }, { 'Loại Sản Phẩm': regexLoai }] },
      { NCC: new RegExp(`^\\s*${ncc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i') },
      taoBoLocSanPhamConApDung()
    ]
  });
  if (!hopLe) throw new Error('Vui lòng chọn nhà cung cấp thuộc sản phẩm Chữ Ký Số đang áp dụng.');
}

async function themNhatKyToken(data) {
  return TokenGiaoDich.create(data);
}

async function nhapToken(data, nguoiDung) {
  const nhaCungCap = String(data.nhaCungCap || '').trim();
  if (!nhaCungCap || nhaCungCap.length > 200) throw new Error('Nhà cung cấp không hợp lệ.');
  await kiemTraNccChuKySo(nhaCungCap);
  const soLuong = soNguyen(data.soLuong, 'Số lượng token');
  const donGia = Number(data.donGia || 0);
  if (!Number.isFinite(donGia) || donGia < 0) throw new Error('Đơn giá token không hợp lệ.');
  return themNhatKyToken({
    loai: 'NHAP',
    nhaCungCap,
    soLuong,
    donGia,
    thanhTien: Math.round(donGia * soLuong),
    ngayNhap: data.ngayNhap ? new Date(data.ngayNhap) : new Date(),
    trangThaiNhap: 'CHO_NHAN',
    ngayNhanKho: null,
    soHoaDon: String(data.soHoaDon || '').trim().slice(0, 100),
    trangThaiUnc: ['CHUA_CO', 'CHO_DUYET', 'DA_DUYET', 'DA_THANH_TOAN', 'TU_CHOI'].includes(data.trangThaiUnc) ? data.trangThaiUnc : 'CHUA_CO',
    soPhieuUnc: String(data.soPhieuUnc || '').trim().slice(0, 100),
    ngayThanhToanUnc: data.ngayThanhToanUnc ? new Date(data.ngayThanhToanUnc) : null,
    noiDungUnc: String(data.noiDungUnc || '').trim().slice(0, 500),
    tepUnc: String(data.tepUnc || '').trim(),
    ghiChu: String(data.ghiChu || '').trim().slice(0, 2000),
    nguoiTaoId: nguoiDung?._id || null,
    nguoiTao: nguoiDung?.employeeId?.name || nguoiDung?.username || ''
  });
}

async function nhanTokenVaoKho(id, nguoiDung) {
  if (!mongoose.isValidObjectId(id)) throw new Error('Phiếu nhập token không hợp lệ.');
  const tenNguoiNhan = nguoiDung?.employeeId?.name || nguoiDung?.username || 'Hệ thống';
  const phieu = await TokenGiaoDich.findOneAndUpdate(
    { _id: id, loai: 'NHAP', trangThaiNhap: 'CHO_NHAN' },
    { $set: { trangThaiNhap: 'DA_NHAP', ngayNhanKho: new Date(), nguoiNhanKho: tenNguoiNhan } },
    { returnDocument: 'after' }
  );
  if (!phieu) throw new Error('Phiếu đã nhập kho hoặc không còn ở trạng thái Chờ Nhận.');
  try {
    await TokenKho.findOneAndUpdate(
      { nhaCungCap: phieu.nhaCungCap },
      { $inc: { tongNhap: phieu.soLuong, tonCongTy: phieu.soLuong }, $setOnInsert: { nhaCungCap: phieu.nhaCungCap } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );
    return phieu;
  } catch (error) {
    await TokenGiaoDich.updateOne(
      { _id: phieu._id, trangThaiNhap: 'DA_NHAP' },
      { $set: { trangThaiNhap: 'CHO_NHAN', ngayNhanKho: null, nguoiNhanKho: '' } }
    );
    throw error;
  }
}

async function capPhatToken({ nhaCungCap, employeeId, soLuong, ghiChu }, nguoiDung) {
  const ncc = String(nhaCungCap || '').trim();
  await kiemTraNccChuKySo(ncc);
  const sl = soNguyen(soLuong, 'Số lượng cấp phát');
  if (!mongoose.isValidObjectId(employeeId)) throw new Error('Nhân viên nhận token không hợp lệ.');
  const nhanVien = await Employee.findOne({ _id: employeeId, isActive: { $ne: false } }).select('name').lean();
  if (!nhanVien) throw new Error('Nhân viên nhận token không tồn tại hoặc đã ngừng hoạt động.');
  const duongDan = `tonNhanVien.${employeeId}.soLuong`;
  const kho = await TokenKho.findOneAndUpdate(
    { nhaCungCap: ncc, tonCongTy: { $gte: sl } },
    { $inc: { tonCongTy: -sl, [duongDan]: sl } },
    { returnDocument: 'after' }
  );
  if (!kho) throw new Error(`Kho ${ncc} không đủ token để cấp phát.`);
  try {
    return await themNhatKyToken({
      loai: 'CAP_PHAT', nhaCungCap: ncc, soLuong: sl, employeeId: nhanVien._id,
      tenNhanVien: nhanVien.name, ghiChu: String(ghiChu || '').trim().slice(0, 2000),
      nguoiTaoId: nguoiDung?._id || null, nguoiTao: nguoiDung?.employeeId?.name || nguoiDung?.username || ''
    });
  } catch (error) {
    await TokenKho.updateOne(
      { _id: kho._id },
      { $inc: { tonCongTy: sl, [duongDan]: -sl } }
    );
    throw error;
  }
}

function dongTokenChoDon(donHang) {
  const dong = Array.isArray(donHang.chiTietSanPham) && donHang.chiTietSanPham.length
    ? donHang.chiTietSanPham
    : [{
        loaiSanPham: donHang['Loại Sản Phẩm'],
        ncc: donHang.NCC,
        hinhThuc: donHang['Hình Thức'],
        soLuong: 1
      }];
  const gom = new Map();
  dong.forEach((item, index) => {
    const loai = chuanHoa(item.loaiSanPham);
    const hinhThuc = chuanHoa(item.hinhThuc);
    if (!loai.includes('CHU KY SO') || (!hinhThuc.includes('DANG KY MOI') && !hinhThuc.includes('LIEN KET'))) return;
    const nhaCungCap = String(item.ncc || '').trim();
    if (!nhaCungCap) throw new Error('Đơn chữ ký số thiếu nhà cung cấp để xác định kho token.');
    const soLuong = soNguyen(item.soLuong || 1, `Số lượng token dòng ${index + 1}`, 1000);
    gom.set(nhaCungCap, (gom.get(nhaCungCap) || 0) + soLuong);
  });
  return [...gom].map(([nhaCungCap, soLuong]) => ({ nhaCungCap, soLuong }));
}

async function truTokenChoDon(donHang, nhanVienId, maDonHang) {
  const canDung = dongTokenChoDon(donHang);
  if (!canDung.length) return [];
  if (!mongoose.isValidObjectId(nhanVienId)) {
    throw new Error('Đơn chữ ký số cần chọn nhân viên đăng ký đang hoạt động để trừ token.');
  }
  const nhanVien = await Employee.findOne({ _id: nhanVienId, isActive: { $ne: false } }).select('name').lean();
  if (!nhanVien) throw new Error('Nhân viên đăng ký không tồn tại hoặc đã ngừng hoạt động.');
  const daTru = [];
  try {
    for (const item of canDung) {
      const duongDan = `tonNhanVien.${nhanVienId}.soLuong`;
      const kho = await TokenKho.findOneAndUpdate(
        { nhaCungCap: item.nhaCungCap, [duongDan]: { $gte: item.soLuong } },
        { $inc: { [duongDan]: -item.soLuong, tongSuDung: item.soLuong } },
        { returnDocument: 'after' }
      );
      if (!kho) throw new Error(`Token ${item.nhaCungCap} của ${nhanVien.name} không đủ. Tồn hiện tại không đáp ứng ${item.soLuong} token.`);
      daTru.push(item);
      await themNhatKyToken({
        loai: 'SU_DUNG',
        nhaCungCap: item.nhaCungCap,
        soLuong: item.soLuong,
        employeeId: nhanVien._id,
        tenNhanVien: nhanVien.name,
        maDonHang,
        khoaDongToken: `${maDonHang}:${item.nhaCungCap}:SU_DUNG`,
        nguoiTao: nhanVien.name
      });
    }
    return daTru;
  } catch (error) {
    await Promise.all(daTru.map(async item => {
      await TokenKho.updateOne(
        { nhaCungCap: item.nhaCungCap },
        { $inc: { [`tonNhanVien.${nhanVienId}.soLuong`]: item.soLuong, tongSuDung: -item.soLuong } }
      );
      await TokenGiaoDich.deleteOne({
        loai: 'SU_DUNG', maDonHang, nhaCungCap: item.nhaCungCap, employeeId: nhanVienId
      });
    }));
    throw error;
  }
}

async function hoanTokenDon(maDonHang) {
  const giaoDich = await TokenGiaoDich.find({ loai: 'SU_DUNG', maDonHang }).lean();
  for (const item of giaoDich) {
    if (!item.employeeId) continue;
    await TokenKho.updateOne(
      { nhaCungCap: item.nhaCungCap },
      { $inc: { [`tonNhanVien.${item.employeeId}.soLuong`]: item.soLuong, tongSuDung: -item.soLuong } }
    );
  }
  if (giaoDich.length) {
    await TokenGiaoDich.updateMany(
      { loai: 'SU_DUNG', maDonHang },
      { $set: { loai: 'HOAN_TRA', ghiChu: 'Hoàn token do không thể lưu đơn hàng.' } }
    );
  }
}

module.exports = { nhapToken, nhanTokenVaoKho, capPhatToken, truTokenChoDon, hoanTokenDon, dongTokenChoDon };
