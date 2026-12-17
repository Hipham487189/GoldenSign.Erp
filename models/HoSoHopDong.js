const mongoose = require('mongoose');

const BAY_NGAY_MS = 7 * 24 * 60 * 60 * 1000;

const thongTinCongTySchema = new mongoose.Schema({
  congTy: { type: String, default: '', trim: true, maxlength: 250 },
  mst: { type: String, default: '', trim: true, maxlength: 40 },
  diaChi: { type: String, default: '', trim: true, maxlength: 500 },
  khachHang: { type: String, default: '', trim: true, maxlength: 150 },
  chucVu: { type: String, default: '', trim: true, maxlength: 120 },
  cccd: { type: String, default: '', trim: true, maxlength: 40 },
  dienThoai: { type: String, default: '', trim: true, maxlength: 40 },
  email: { type: String, default: '', trim: true, maxlength: 150 },
  soTaiKhoan: { type: String, default: '', trim: true, maxlength: 80 },
  nganHang: { type: String, default: '', trim: true, maxlength: 180 },
  ngayLap: { type: String, default: '', trim: true, maxlength: 30 },
  nguoiLap: { type: String, default: '', trim: true, maxlength: 150 },
  noiDung: { type: String, default: '', trim: true, maxlength: 4000 }
}, { _id: false });

const thongTinHaiQuanSchema = new mongoose.Schema({
  maDoanhNghiep: { type: String, default: '', trim: true, maxlength: 60 },
  tenDangNhapHaiQuan: { type: String, default: '', trim: true, maxlength: 100 },
  matKhauHaiQuan: { type: String, default: '', trim: true, maxlength: 150 },
  dinhDanhMayTram: { type: String, default: '', trim: true, maxlength: 100 },
  khoaTruyCapMayTram: { type: String, default: '', trim: true, maxlength: 150 },
  taiKhoanQuanTri: { type: String, default: '', trim: true, maxlength: 100 },
  matKhauQuanTri: { type: String, default: '', trim: true, maxlength: 150 },
  soSerialCks: { type: String, default: '', trim: true, maxlength: 150 },
  ngayHetHieuLucCks: { type: String, default: '', trim: true, maxlength: 30 }
}, { _id: false });

const sanPhamHoSoSchema = new mongoose.Schema({
  ten: { type: String, default: '', trim: true, maxlength: 300 },
  ncc: { type: String, default: '', trim: true, maxlength: 100 },
  thoiHan: { type: String, default: '', trim: true, maxlength: 100 },
  soLuong: { type: Number, default: 1, min: 0 },
  donViTinh: { type: String, default: 'Gói', trim: true, maxlength: 50 },
  donGia: { type: Number, default: 0, min: 0 },
  thanhTien: { type: Number, default: 0, min: 0 }
}, { _id: false });

const phieuHoSoSchema = new mongoose.Schema({
  mauId: { type: mongoose.Schema.Types.ObjectId, ref: 'MauTaiLieu', default: null },
  tenMau: { type: String, default: '', trim: true, maxlength: 180 },
  loai: { type: String, enum: ['HOP_DONG', 'BANG_GIA', 'PHIEU_HAI_QUAN'], default: 'HOP_DONG' },
  nhomPhieu: { type: String, default: 'Hợp đồng', trim: true, maxlength: 80 },
  noiDungTuyChinh: { type: String, default: '', maxlength: 6000000 },
  noiDungDaDien: { type: String, default: '', maxlength: 6000000 }
}, { _id: false });

const hoSoHopDongSchema = new mongoose.Schema({
  maHoSo: { type: String, required: true, unique: true, trim: true, maxlength: 60 },
  loai: { type: String, enum: ['HOP_DONG', 'BANG_GIA', 'PHIEU_HAI_QUAN'], default: 'HOP_DONG', index: true },
  soTaiLieu: { type: String, default: '', trim: true, maxlength: 100 },
  ncc: { type: String, default: '', trim: true, maxlength: 100 },
  thongTinCongTy: { type: thongTinCongTySchema, default: () => ({}) },
  thongTinHaiQuan: { type: thongTinHaiQuanSchema, default: () => ({}) },
  sanPham: { type: [sanPhamHoSoSchema], default: [] },
  tongTien: { type: Number, default: 0, min: 0 },
  danhSachPhieu: { type: [phieuHoSoSchema], default: [] },
  dinhDangXuatCuoi: { type: String, enum: ['CHUA_XUAT', 'PDF', 'WORD'], default: 'CHUA_XUAT' },
  soLanXuat: { type: Number, default: 0, min: 0 },
  nguoiTao: { type: String, default: '', trim: true, maxlength: 150 },
  nguoiTaoId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  hetHanLuc: {
    type: Date,
    required: false,
    default: function () {
      return this.loai === 'PHIEU_HAI_QUAN' ? null : new Date(Date.now() + BAY_NGAY_MS);
    }
  }
}, { collection: 'HO_SO_HOP_DONG', timestamps: true });

hoSoHopDongSchema.index({ hetHanLuc: 1 }, { expireAfterSeconds: 0 });
hoSoHopDongSchema.index({ loai: 1, createdAt: -1 });
hoSoHopDongSchema.index({ createdAt: -1, _id: -1 });
hoSoHopDongSchema.index({ ncc: 1, createdAt: -1 });
hoSoHopDongSchema.index({ nguoiTaoId: 1, createdAt: -1 });
hoSoHopDongSchema.index({ 'thongTinCongTy.mst': 1, createdAt: -1 });

module.exports = mongoose.model('HoSoHopDong', hoSoHopDongSchema);
