const mongoose = require('mongoose');

const PharmacyStockSchema = new mongoose.Schema({
  pharmacy: { type: mongoose.Schema.Types.ObjectId, ref: 'Pharmacy', required: true, index: true },
  medicine: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
  quantity: { type: Number, default: 0 },
  expiry: Date,
  price: Number
}, { timestamps: true });

PharmacyStockSchema.index({ pharmacy: 1, medicine: 1 }, { unique: true });

module.exports = mongoose.model('PharmacyStock', PharmacyStockSchema);
