const mongoose = require('mongoose');

const MedicineSchema = new mongoose.Schema({
  name: { type: String, required: true, index: true },
  description: String,
  manufacturer: String,
  sku: String
}, { timestamps: true });

module.exports = mongoose.model('Medicine', MedicineSchema);
