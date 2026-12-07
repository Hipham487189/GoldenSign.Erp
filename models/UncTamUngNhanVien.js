const mongoose = require('mongoose');

const uncTamUngNhanVienSchema = new mongoose.Schema({
  employee: { type: String, required: true, trim: true, maxlength: 160 },
  employeeKey: { type: String, required: true, trim: true, uppercase: true, maxlength: 160 },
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
}, { collection: 'UNC_TAM_UNG_NHAN_VIEN', timestamps: true });

uncTamUngNhanVienSchema.index({ trangThai: 1, createdAt: -1 });
uncTamUngNhanVienSchema.index({ employeeKey: 1, trangThai: 1, paymentPeriod: 1 });
uncTamUngNhanVienSchema.index({ trangThai: 1, paymentPeriod: 1 });
uncTamUngNhanVienSchema.index({ employeeKey: 1, trangThai: 1, paymentDate: -1 });

module.exports = mongoose.model('UncTamUngNhanVien', uncTamUngNhanVienSchema);
