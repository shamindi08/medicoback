const mongoose = require('mongoose');

const HospitalSchema = new mongoose.Schema({
  name: { type: String, required: true, index: true },
  address: String,
  contact: String,
}, { timestamps: true });

module.exports = mongoose.model('Hospital', HospitalSchema);
