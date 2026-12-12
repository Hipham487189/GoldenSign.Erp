const mongoose = require('mongoose');

const quyDoiGoiSchema = new mongoose.Schema({
  tenGoiNcc: { type: String, required: true, trim: true, maxlength: 200 },
  tenGoiHeThong: { type: String, required: true, trim: true, maxlength: 200 }
}, { _id: false });

const mauDoiSoatNccSchema = new mongoose.Schema({
  ncc: { type: String, required: true, trim: true, unique: true, maxlength: 160 },
  tenSheetMacDinh: { type: String, default: '', trim: true, maxlength: 120 },
  dongTieuDe: { type: Number, default: 1, min: 1, max: 50 },
  anhXaCot: {
    mst: { type: String, default: '', trim: true, maxlength: 120 },
    tenCongTy: { type: String, default: '', trim: true, maxlength: 120 },
    goiSanPham: { type: String, default: '', trim: true, maxlength: 120 },
    hinhThuc: { type: String, default: '', trim: true, maxlength: 120 },
    ngay: { type: String, default: '', trim: true, maxlength: 120 },
    soTien: { type: String, default: '', trim: true, maxlength: 120 },
    serialCts: { type: String, default: '', trim: true, maxlength: 120 },
    ghiChu: { type: String, default: '', trim: true, maxlength: 120 }
  },
  cotTienHeThong: {
    type: String,
    enum: ['supplierCost', 'totalAmount', 'chiPhiCongTy'],
    default: 'supplierCost'
  },
  saiSoChoPhep: { type: Number, default: 0, min: 0 },
  phanMucBoQua: { type: [String], default: ['HỒ SƠ', 'GÓI MIỄN PHÍ', 'TĐTT', 'HỖ TRỢ ĐẠI LÝ'] },
  quyDoiGoi: { type: [quyDoiGoiSchema], default: [] },
  capNhatBoi: { type: String, default: 'Hệ thống', trim: true, maxlength: 120 }
}, {
  collection: 'MAU_DOI_SOAT_NCC',
  timestamps: true
});

module.exports = mongoose.model('MauDoiSoatNcc', mauDoiSoatNccSchema);
