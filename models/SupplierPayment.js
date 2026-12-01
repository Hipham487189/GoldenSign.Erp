const mongoose = require('mongoose');

const supplierPaymentSchema = new mongoose.Schema({
  supplier: { type: String, required: true, trim: true },
  amount: { type: Number, required: true, min: 0 },
  paymentDate: { type: String, required: true, trim: true },
  paymentPeriod: { type: String, default: '', trim: true, validate: value => !value || /^\d{4}-(0[1-9]|1[0-2])$/.test(value) },
  employee: { type: String, default: '', trim: true },
  enteredBy: { type: String, default: '', trim: true },
  paymentMethod: { type: String, default: '', trim: true },
  imageData: { type: String, default: '' },
  imageName: { type: String, default: '', trim: true },
  note: { type: String, default: '', trim: true },
  sourceOrderId: { type: String, default: '', trim: true },
  sourceUncId: { type: String, default: '', trim: true },
  maGoogleSheet: { type: String, default: '', index: true },
  createdBy: { type: String, default: 'Hệ thống', trim: true }
}, { collection: 'SUPPLIER_PAYMENTS', timestamps: true });

supplierPaymentSchema.index({ supplier: 1, paymentDate: -1 });
supplierPaymentSchema.index({ supplier: 1, paymentPeriod: 1 });
supplierPaymentSchema.index(
  { sourceOrderId: 1, sourceUncId: 1 },
  { unique: true, partialFilterExpression: { sourceOrderId: { $type: 'string', $gt: '' }, sourceUncId: { $type: 'string', $gt: '' } } }
);
supplierPaymentSchema.index({ paymentDate: -1 });
supplierPaymentSchema.index({ paymentDate: -1, _id: -1 });

module.exports = mongoose.model('SupplierPayment', supplierPaymentSchema);
