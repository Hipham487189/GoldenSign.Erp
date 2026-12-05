const mongoose = require('mongoose');

const cauHinhLoiNhuanSchema = new mongoose.Schema({
  khoa: { type: String, required: true, unique: true, default: 'mac-dinh' },
  tuDongThucThuDonHang: { type: Boolean, default: true },
  nguonChiPhiNcc: {
    type: String,
    enum: ['GIA_VON_DON_HANG', 'THUC_CHI_NCC', 'NHAP_TAY'],
    default: 'GIA_VON_DON_HANG'
  },
  nguoiCapNhat: { type: String, default: '', trim: true }
}, { collection: 'CAU_HINH_LOI_NHUAN', timestamps: true });

module.exports = mongoose.model('CauHinhLoiNhuan', cauHinhLoiNhuanSchema);
