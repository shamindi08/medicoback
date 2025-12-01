const mongoose = require('mongoose');

const LabTestSchema = new mongoose.Schema({
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor' },
  hospital: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital' },
  tests: [{ name: String, price: Number }],
  scheduledAt: Date,
  status: { type: String, enum: ['REQUESTED','SCHEDULED','IN_PROGRESS','COMPLETED'], default: 'REQUESTED' },
  results: String,
}, { timestamps: true });

module.exports = mongoose.model('LabTest', LabTestSchema);
