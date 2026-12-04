const mongoose = require('mongoose');

const mauTaiLieuSchema = new mongoose.Schema({
  ten: { type: String, required: true, trim: true, maxlength: 150 },
  loai: { type: String, required: true, enum: ['HOP_DONG', 'BANG_GIA', 'PHIEU_HAI_QUAN'], index: true },
  ncc: { type: String, default: '', trim: true, maxlength: 100 },
  nhomPhieu: { type: String, default: 'Hợp đồng', trim: true, maxlength: 80 },
  thuTu: { type: Number, default: 0, min: 0, max: 999 },
  macDinhChon: { type: Boolean, default: true },
  moTa: { type: String, default: '', maxlength: 500 },
  noiDung: { type: String, required: true, maxlength: 6000000 },
  macDinh: { type: Boolean, default: false },
  nguoiTao: { type: String, default: '' },
  archivedAt: { type: Date, default: null }
}, { collection: 'MAU_TAI_LIEU', timestamps: true });

mauTaiLieuSchema.index({ loai: 1, ten: 1, archivedAt: 1 });
mauTaiLieuSchema.index({ ncc: 1, archivedAt: 1, thuTu: 1, ten: 1 });

module.exports = mongoose.model('MauTaiLieu', mauTaiLieuSchema);
