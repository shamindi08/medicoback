const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, index: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['ADMIN','HOSPITAL_ADMIN','STAFF','DOCTOR','PHARMACY_OWNER','PATIENT'], default: 'PATIENT' },
  hospital: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital' },
  pharmacy: { type: mongoose.Schema.Types.ObjectId, ref: 'Pharmacy' },
  resetPasswordToken: String,
  resetPasswordExpires: Date,
}, { timestamps: true });

module.exports = mongoose.model('User', UserSchema);
