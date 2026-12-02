const mongoose = require('mongoose');

const tokenKhoSchema = new mongoose.Schema({
  nhaCungCap: { type: String, required: true, trim: true, unique: true },
  tongNhap: { type: Number, default: 0, min: 0 },
  tonCongTy: { type: Number, default: 0, min: 0 },
  tonNhanVien: {
    type: Map,
    of: { soLuong: { type: Number, default: 0, min: 0 } },
    default: {}
  },
  tongSuDung: { type: Number, default: 0, min: 0 },
  nguongCanhBao: { type: Number, default: 20, min: 0 }
}, { collection: 'TOKEN_KHO', timestamps: true });

module.exports = mongoose.model('TokenKho', tokenKhoSchema);
