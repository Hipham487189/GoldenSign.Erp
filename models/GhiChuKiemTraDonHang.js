const mongoose = require('mongoose');

const ghiChuKiemTraDonHangSchema = new mongoose.Schema({
  ky: { type: String, required: true, default: '2026-12', trim: true, match: /^\d{4}-\d{2}$/ },
  ten: { type: String, required: true, trim: true, maxlength: 120 },
  khachHangId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
  trangThai: { type: String, enum: ['chua_check', 'da_check', 'bao_thanh_toan', 'da_thanh_toan'], default: 'chua_check' },
  daKiemTra: { type: Boolean, default: false },
  kiemTraLuc: { type: Date, default: null },
  kiemTraBoi: { type: String, default: '', trim: true, maxlength: 120 },
  noiDung: { type: String, default: '', trim: true, maxlength: 2000 },
  soTien: { type: Number, default: null, min: 0 },
  nguon: { type: String, enum: ['thu_cong', 'ktdv_thang', 'sao_chep'], default: 'thu_cong' },
  capNhatBoi: { type: String, default: '', trim: true, maxlength: 120 }
}, { collection: 'GHI_CHU_KIEM_TRA_DON_HANG', timestamps: true });

ghiChuKiemTraDonHangSchema.index({ ky: 1, ten: 1 }, { unique: true });
ghiChuKiemTraDonHangSchema.index({ ky: 1, daKiemTra: 1, ten: 1 });

module.exports = mongoose.model('GhiChuKiemTraDonHang', ghiChuKiemTraDonHangSchema);
