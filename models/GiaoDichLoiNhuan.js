const mongoose = require('mongoose');

const giaoDichLoiNhuanSchema = new mongoose.Schema({
  khoanMucId: { type: mongoose.Schema.Types.ObjectId, ref: 'DanhMucLoiNhuan', required: true },
  maKhoanMuc: { type: String, required: true, trim: true, maxlength: 40 },
  loai: { type: String, enum: ['THU', 'CHI'], required: true },
  nam: { type: Number, required: true, min: 2000, max: 2100 },
  thang: { type: Number, required: true, min: 1, max: 12 },
  ngayPhatSinh: { type: Date, required: true },
  soTien: { type: Number, required: true, min: 1, max: 1e14 },
  dienGiai: { type: String, required: true, trim: true, maxlength: 250 },
  doiTuong: { type: String, default: '', trim: true, maxlength: 120 },
  hinhThucThanhToan: {
    type: String,
    enum: ['CHUYEN_KHOAN', 'TIEN_MAT', 'KHAC'],
    default: 'CHUYEN_KHOAN'
  },
  soChungTu: { type: String, default: '', trim: true, maxlength: 60 },
  ghiChu: { type: String, default: '', trim: true, maxlength: 500 },
  nguoiTao: { type: String, default: '', trim: true },
  nguoiCapNhat: { type: String, default: '', trim: true }
}, { collection: 'GIAO_DICH_LOI_NHUAN', timestamps: true });

giaoDichLoiNhuanSchema.index({ nam: 1, thang: 1, khoanMucId: 1 });
giaoDichLoiNhuanSchema.index({ nam: 1, ngayPhatSinh: -1, _id: -1 });
giaoDichLoiNhuanSchema.index({ loai: 1, nam: 1, thang: 1 });

module.exports = mongoose.model('GiaoDichLoiNhuan', giaoDichLoiNhuanSchema);
