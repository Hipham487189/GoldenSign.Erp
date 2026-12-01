const mongoose = require('mongoose');

const ghiChuKiemTraDonHangSchema = new mongoose.Schema({
  ten: { type: String, required: true, trim: true, maxlength: 120, unique: true },
  noiDung: { type: String, default: '', trim: true, maxlength: 2000 },
  capNhatBoi: { type: String, default: '', trim: true, maxlength: 120 }
}, { collection: 'GHI_CHU_KIEM_TRA_DON_HANG', timestamps: true });

module.exports = mongoose.model('GhiChuKiemTraDonHang', ghiChuKiemTraDonHangSchema);
