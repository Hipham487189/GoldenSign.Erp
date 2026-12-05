const mongoose = require('mongoose');

const bangLuongNhanVienSchema = new mongoose.Schema({
  employee: { type: String, required: true, trim: true },
  employeeKey: { type: String, required: true, trim: true },
  year: { type: Number, required: true, min: 2000, max: 2100 },
  month: { type: Number, required: true, min: 1, max: 12 },
  luongCung: { type: Number, default: null, min: 0 },
  phiHoSo: { type: Number, default: null, min: 0 },
  dienThoai: { type: Number, default: 0, min: 0 },
  tamUng: { type: Number, default: null, min: 0 },
  ghiChu: { type: String, default: '', trim: true, maxlength: 300 },
  updatedBy: { type: String, default: '', trim: true }
}, { collection: 'BANG_LUONG_NHAN_VIEN', timestamps: true });

bangLuongNhanVienSchema.index({ employeeKey: 1, year: 1, month: 1 }, { unique: true });

module.exports = mongoose.model('BangLuongNhanVien', bangLuongNhanVienSchema);
