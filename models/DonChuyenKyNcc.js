const mongoose = require('mongoose');

const donChuyenKyNccSchema = new mongoose.Schema({
  ncc: { type: String, required: true, trim: true, maxlength: 160 },
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
  maDong: { type: String, default: '', trim: true, maxlength: 120 },
  maDonHang: { type: String, default: '', trim: true, maxlength: 120 },
  mst: { type: String, default: '', trim: true, maxlength: 40 },
  tenCongTy: { type: String, default: '', trim: true, maxlength: 300 },
  goiSanPham: { type: String, default: '', trim: true, maxlength: 200 },
  soTienHeThong: { type: Number, default: 0 },
  kyNguon: { type: String, required: true, trim: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
  kyDich: { type: String, required: true, trim: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
  phienNguonId: { type: mongoose.Schema.Types.ObjectId, ref: 'PhienDoiSoatNcc', default: null },
  ghiChu: { type: String, default: '', trim: true, maxlength: 500 },
  trangThai: {
    type: String,
    enum: ['cho_doi_soat', 'da_doi_soat', 'da_huy'],
    default: 'cho_doi_soat'
  },
  phienDaKhopId: { type: mongoose.Schema.Types.ObjectId, ref: 'PhienDoiSoatNcc', default: null },
  nguoiTao: { type: String, default: 'Hệ thống', trim: true, maxlength: 120 }
}, {
  collection: 'DON_CHUYEN_KY_NCC',
  timestamps: true
});

donChuyenKyNccSchema.index({ ncc: 1, orderId: 1, maDong: 1, kyDich: 1 }, { unique: true });
donChuyenKyNccSchema.index({ ncc: 1, kyDich: 1, trangThai: 1 });

module.exports = mongoose.model('DonChuyenKyNcc', donChuyenKyNccSchema);
