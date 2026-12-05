const mongoose = require('mongoose');

const danhMucLoiNhuanSchema = new mongoose.Schema({
  ma: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
  maChiTieu: { type: String, default: '', trim: true, maxlength: 20 },
  ten: { type: String, required: true, trim: true, maxlength: 120 },
  loai: { type: String, enum: ['THU', 'CHI'], required: true },
  nhom: {
    type: String,
    enum: ['THUC_THU', 'GIA_VON', 'NHAN_SU', 'VAN_PHONG', 'BAN_HANG', 'QUAN_LY_KHAC'],
    required: true
  },
  laCoDinh: { type: Boolean, default: false },
  laHeThong: { type: Boolean, default: false },
  nguonTuDong: {
    type: String,
    enum: ['NHAP_TAY', 'ERP_THUC_THU_DON', 'ERP_GIA_VON_NCC'],
    default: 'NHAP_TAY'
  },
  thuTu: { type: Number, default: 100 },
  moTa: { type: String, default: '', trim: true, maxlength: 300 },
  dangHoatDong: { type: Boolean, default: true },
  nguoiCapNhat: { type: String, default: '', trim: true }
}, { collection: 'DANH_MUC_LOI_NHUAN', timestamps: true });

danhMucLoiNhuanSchema.index({ ma: 1 }, { unique: true });
danhMucLoiNhuanSchema.index({ nhom: 1, thuTu: 1, _id: 1 });
danhMucLoiNhuanSchema.index({ dangHoatDong: 1, thuTu: 1 });

module.exports = mongoose.model('DanhMucLoiNhuan', danhMucLoiNhuanSchema);
