const mongoose = require('mongoose');

const sanPhamSchema = new mongoose.Schema({
  VAT: {
    type: mongoose.Schema.Types.Mixed,
    validate: {
      validator(value) {
        if (value === undefined || value === null || value === '') return true;
        const text = String(value).trim().toUpperCase();
        if (text === 'KCT' || text === 'KHÔNG CHỊU THUẾ' || text === 'KHONG CHIU THUE') return true;
        const num = Number(value);
        return Number.isFinite(num) && num >= 0 && num <= 100;
      },
      message: 'VAT phải là KCT hoặc số từ 0 đến 100.'
    }
  }
}, {
  collection: 'SANPHAM',
  strict: false
});

module.exports = mongoose.model('SanPham', sanPhamSchema);
