const mongoose = require('mongoose');

const khauTruCongNoKhachSchema = new mongoose.Schema({
  tenKhachHang: { type: String, required: true, trim: true },
  nhanVienPhuTrach: { type: String, default: '', trim: true },
  loai: { type: String, required: true, trim: true, maxlength: 120 },
  chieuDieuChinh: {
    type: String,
    enum: ['giam_no', 'chi_tra_khach'],
    default: 'giam_no'
  },
  soTien: { type: Number, required: true, min: 1 },
  ngayPhatSinh: { type: String, required: true, trim: true },
  kyApDung: {
    type: String,
    required: true,
    trim: true,
    validate: value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
  },
  ngayPhatSinhDate: { type: Date, required: true },
  ghiChu: { type: String, default: '', trim: true, maxlength: 500 },
  tep: {
    ten: { type: String, default: '', trim: true, maxlength: 255 },
    thamChieu: { type: String, default: '', trim: true },
    loai: { type: String, default: '', trim: true }
  },
  maPhieuGop: { type: String, default: '', trim: true },
  trangThai: { type: String, enum: ['Chờ Duyệt', 'Đã Duyệt', 'Từ Chối'], default: 'Chờ Duyệt' },
  nguoiGui: { type: String, default: '', trim: true },
  nguoiDuyet: { type: String, default: '', trim: true },
  ngayDuyet: { type: Date, default: null },
  lyDoTuChoi: { type: String, default: '', trim: true, maxlength: 300 }
}, { collection: 'KHAU_TRU_CONG_NO_KHACH', timestamps: true });

khauTruCongNoKhachSchema.index({ tenKhachHang: 1, trangThai: 1, ngayPhatSinhDate: -1 });
khauTruCongNoKhachSchema.index({ trangThai: 1, createdAt: -1 });
khauTruCongNoKhachSchema.index({ maPhieuGop: 1 });

module.exports = mongoose.model('KhauTruCongNoKhach', khauTruCongNoKhachSchema);
