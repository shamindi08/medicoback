const mongoose = require('mongoose');

const StaffSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  hospital: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital', required: true },
  role: { type: String, enum: ['RECEPTIONIST', 'LAB_STAFF', 'NURSE', 'DOCTOR_COORDINATOR'], required: true },
  
  // For DOCTOR_COORDINATOR role
  assignedDoctors: [{
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor' },
    schedule: [{
      day: String, // Monday, Tuesday, etc.
      from: String, // "09:00"
      to: String // "17:00"
    }]
  }]
}, { timestamps: true });

// Index for coordinator lookups
StaffSchema.index({ role: 1, hospital: 1 });

module.exports = mongoose.model('Staff', StaffSchema);
