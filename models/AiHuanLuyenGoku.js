const mongoose = require('mongoose');

const aiHuanLuyenGokuSchema = new mongoose.Schema({
  loai: {
    type: String,
    enum: ['quy_tac', 'viet_tat', 'vi_du', 'tai_lieu'],
    required: true,
    default: 'quy_tac'
  },
  tieuDe: {
    type: String,
    trim: true,
    maxlength: 160,
    default: ''
  },
  tenTep: {
    type: String,
    trim: true,
    maxlength: 260,
    default: ''
  },
  tuVietTat: {
    type: String,
    trim: true,
    maxlength: 60,
    default: ''
  },
  noiDung: {
    type: String,
    trim: true,
    required: true,
    maxlength: 30000
  },
  ketQuaMongMuon: {
    type: String,
    trim: true,
    maxlength: 1500,
    default: ''
  },
  doUuTien: {
    type: Number,
    default: 0,
    min: -100,
    max: 100
  },
  dangBat: {
    type: Boolean,
    default: true
  },
  nguoiTao: {
    type: String,
    trim: true,
    default: ''
  },
  nguoiCapNhat: {
    type: String,
    trim: true,
    default: ''
  }
}, {
  timestamps: true,
  collection: 'ai_huan_luyen_goku'
});

aiHuanLuyenGokuSchema.index({ dangBat: 1, loai: 1, doUuTien: -1, updatedAt: -1 });

module.exports = mongoose.model('AiHuanLuyenGoku', aiHuanLuyenGokuSchema);
