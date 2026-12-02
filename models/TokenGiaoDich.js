const mongoose = require('mongoose');

const tokenGiaoDichSchema = new mongoose.Schema({
  loai: { type: String, required: true, enum: ['NHAP', 'CAP_PHAT', 'SU_DUNG', 'HOAN_TRA', 'DIEU_CHINH'] },
  nhaCungCap: { type: String, required: true, trim: true, index: true },
  soLuong: { type: Number, required: true, min: 1 },
  employeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null, index: true },
  tenNhanVien: { type: String, default: '' },
  maDonHang: { type: String, default: '', index: true },
  orderId: { type: mongoose.Schema.Types.ObjectId, default: null },
  khoaDongToken: { type: String, default: '' },
  donGia: { type: Number, default: 0, min: 0 },
  thanhTien: { type: Number, default: 0, min: 0 },
  ngayNhap: { type: Date, default: null },
  trangThaiNhap: { type: String, enum: ['CHO_NHAN', 'DA_NHAP'], default: 'CHO_NHAN', index: true },
  ngayNhanKho: { type: Date, default: null },
  nguoiNhanKho: { type: String, default: '' },
  soHoaDon: { type: String, default: '' },
  trangThaiUnc: { type: String, enum: ['CHUA_CO', 'CHO_DUYET', 'DA_DUYET', 'DA_THANH_TOAN', 'TU_CHOI'], default: 'CHUA_CO' },
  soPhieuUnc: { type: String, default: '' },
  ngayThanhToanUnc: { type: Date, default: null },
  noiDungUnc: { type: String, default: '' },
  tepUnc: { type: String, default: '' },
  ghiChu: { type: String, default: '', maxlength: 2000 },
  nguoiTaoId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  nguoiTao: { type: String, default: '' }
}, { collection: 'TOKEN_GIAO_DICH', timestamps: true });

tokenGiaoDichSchema.index({ khoaDongToken: 1 }, {
  unique: true,
  partialFilterExpression: { khoaDongToken: { $type: 'string', $gt: '' } }
});
tokenGiaoDichSchema.index({ loai: 1, createdAt: -1, _id: -1 });
tokenGiaoDichSchema.index({ nhaCungCap: 1, createdAt: -1, _id: -1 });

module.exports = mongoose.model('TokenGiaoDich', tokenGiaoDichSchema);
