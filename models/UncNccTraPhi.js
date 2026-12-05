const mongoose = require('mongoose');

const uncNccTraPhiSchema = new mongoose.Schema({
  supplier: { type: String, required: true, trim: true },
  amount: { type: Number, required: true, min: 1 },
  paymentDate: { type: String, required: true, trim: true },
  paymentPeriod: { type: String, required: true, trim: true, validate: value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value) },
  tenNganHang: { type: String, default: '', trim: true, maxlength: 160 },
  maGiaoDich: { type: String, default: '', trim: true, maxlength: 160 },
  noiDung: { type: String, default: '', trim: true, maxlength: 500 },
  imageData: { type: String, default: '' },
  imageName: { type: String, default: '', trim: true, maxlength: 200 },
  trangThai: { type: String, enum: ['Chờ Duyệt', 'Đã Duyệt', 'Từ Chối'], default: 'Chờ Duyệt' },
  nguoiGui: { type: String, default: '', trim: true },
  nguoiDuyet: { type: String, default: '', trim: true },
  ngayDuyet: { type: Date, default: null },
  lyDoTuChoi: { type: String, default: '', trim: true, maxlength: 300 }
}, { collection: 'UNC_NCC_TRA_PHI', timestamps: true });

uncNccTraPhiSchema.index({ trangThai: 1, createdAt: -1 });
uncNccTraPhiSchema.index({ supplier: 1, trangThai: 1, paymentPeriod: 1 });
uncNccTraPhiSchema.index({ supplier: 1, trangThai: 1, paymentDate: -1 });

module.exports = mongoose.model('UncNccTraPhi', uncNccTraPhiSchema);
