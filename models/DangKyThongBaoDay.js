const mongoose = require('mongoose');

const dangKyThongBaoDaySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  endpoint: { type: String, required: true, unique: true, trim: true },
  keys: {
    p256dh: { type: String, required: true, trim: true },
    auth: { type: String, required: true, trim: true }
  },
  soChuaDoc: { type: Number, default: 0, min: 0 },
  lanCuoiDocLuc: { type: Date, default: null },
  userAgent: { type: String, default: '' }
}, { collection: 'DANG_KY_THONG_BAO_DAY', timestamps: true });

dangKyThongBaoDaySchema.index({ userId: 1, lanCuoiDocLuc: -1 });

module.exports = mongoose.model('DangKyThongBaoDay', dangKyThongBaoDaySchema);
