const mongoose = require('mongoose');

const phanBoSanPhamSchema = new mongoose.Schema({
  maDong: { type: String, required: true, trim: true },
  tenSanPham: { type: String, default: '', trim: true },
  soTien: { type: Number, required: true, min: 1 }
}, { _id: false });

const phanBoDonSchema = new mongoose.Schema({
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
  maDon: { type: String, default: '', trim: true },
  loaiDon: { type: String, enum: ['cu', 'moi'], default: 'cu' },
  soTien: { type: Number, required: true, min: 1 },
  maPhieuCon: { type: String, default: '', trim: true },
  phanBoSanPham: { type: [phanBoSanPhamSchema], default: [] }
}, { _id: false });

const khauTruKemTheoSchema = new mongoose.Schema({
  khauTruId: { type: mongoose.Schema.Types.ObjectId, ref: 'KhauTruCongNoKhach', required: true },
  loai: { type: String, required: true, trim: true },
  soTien: { type: Number, required: true, min: 1 },
  ghiChu: { type: String, default: '', trim: true }
}, { _id: false });

const phieuUncGopSchema = new mongoose.Schema({
  maPhieuGop: { type: String, required: true, unique: true, trim: true },
  tenKhachHang: { type: String, required: true, trim: true },
  nhanVienPhuTrach: { type: String, default: '', trim: true },
  tongSoTien: { type: Number, required: true, min: 1 },
  tongPhanBo: { type: Number, required: true, min: 0 },
  chuaPhanBo: { type: Number, default: 0, min: 0 },
  ngayThanhToan: { type: String, required: true, trim: true },
  kyThanhToan: {
    type: String,
    required: true,
    trim: true,
    validate: value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
  },
  tenNganHang: { type: String, default: '', trim: true, maxlength: 100 },
  maGiaoDich: { type: String, default: '', trim: true, maxlength: 100 },
  maGiaoDichChuan: { type: String, default: '', trim: true, maxlength: 100 },
  maBamTep: { type: String, default: '', trim: true, maxlength: 100 },
  ghiChu: { type: String, default: '', trim: true, maxlength: 1000 },
  tep: {
    ten: { type: String, default: '', trim: true, maxlength: 255 },
    thamChieu: { type: String, default: '', trim: true },
    loai: { type: String, default: '', trim: true }
  },
  danhSachPhanBo: { type: [phanBoDonSchema], default: [] },
  khauTruKemTheo: { type: [khauTruKemTheoSchema], default: [] },
  canhBaoTrungUnc: { type: mongoose.Schema.Types.Mixed, default: null },
  trangThai: { type: String, enum: ['Chờ Duyệt', 'Đã Duyệt', 'Từ Chối'], default: 'Chờ Duyệt' },
  nguoiGui: { type: String, default: '', trim: true },
  ngayGui: { type: Date, default: Date.now },
  nguoiDuyet: { type: String, default: '', trim: true },
  ngayDuyet: { type: Date, default: null },
  lyDoTuChoi: { type: String, default: '', trim: true, maxlength: 300 }
}, { collection: 'PHIEU_UNC_GOP', timestamps: true });

phieuUncGopSchema.index({ trangThai: 1, createdAt: -1 });
phieuUncGopSchema.index({ tenKhachHang: 1, createdAt: -1 });
phieuUncGopSchema.index({ maGiaoDichChuan: 1 });
phieuUncGopSchema.index({ maBamTep: 1 });

module.exports = mongoose.model('PhieuUncGop', phieuUncGopSchema);
