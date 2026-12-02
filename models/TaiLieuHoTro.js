const mongoose = require('mongoose');

const lichSuCapNhatTaiLieuSchema = new mongoose.Schema({
  thoiGian: { type: Date, default: Date.now, required: true },
  nguoiCapNhat: { type: String, default: '', trim: true, maxlength: 120 }
}, { _id: false });

const luotXemTaiLieuSchema = new mongoose.Schema({
  maNguoiDung: { type: String, default: '', trim: true, maxlength: 120 },
  tenNguoiXem: { type: String, default: '', trim: true, maxlength: 160 },
  soLuotXem: { type: Number, default: 1, min: 1 },
  xemLanCuoi: { type: Date, default: Date.now, required: true }
}, { _id: false });

const taiLieuHoTroSchema = new mongoose.Schema({
  tieuDe: { type: String, required: true, trim: true, maxlength: 160 },
  chuDe: { type: String, default: '', trim: true, maxlength: 80 },
  noiDung: { type: String, required: true, maxlength: 8000000 },
  nguoiTao: { type: String, default: '', trim: true },
  nguoiCapNhat: { type: String, default: '', trim: true },
  lichSuCapNhat: { type: [lichSuCapNhatTaiLieuSchema], default: [] },
  tongLuotXem: { type: Number, default: 0, min: 0 },
  luotXem: { type: [luotXemTaiLieuSchema], default: [] }
}, { collection: 'TAI_LIEU_HO_TRO', timestamps: true });

taiLieuHoTroSchema.index({ updatedAt: -1, _id: -1 });

module.exports = mongoose.model('TaiLieuHoTro', taiLieuHoTroSchema);
