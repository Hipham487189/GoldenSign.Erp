const mongoose = require('mongoose');

const khoaSoCongNoKhachSchema = new mongoose.Schema({
  tenKhachHang: { type: String, required: true, trim: true },
  nam: { type: Number, required: true, min: 2000, max: 2100 },
  chuyenNoNamSauBang0: { type: Boolean, default: true },
  soDuChotNam: { type: Number, default: 0 },
  ghiChu: { type: String, default: '', trim: true, maxlength: 500 },
  nguoiKhoa: { type: String, default: '', trim: true },
  ngayKhoa: { type: Date, default: Date.now }
}, { collection: 'KHOA_SO_CONG_NO_KHACH', timestamps: true });

khoaSoCongNoKhachSchema.index({ tenKhachHang: 1, nam: 1 }, { unique: true });
khoaSoCongNoKhachSchema.index({ nam: 1 });

module.exports = mongoose.model('KhoaSoCongNoKhach', khoaSoCongNoKhachSchema);
