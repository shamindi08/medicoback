const mongoose = require('mongoose');

const HospitalRequestSchema = new mongoose.Schema({
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
  hospital: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
  status: { 
    type: String, 
    enum: ['PENDING', 'ACCEPTED', 'REJECTED'], 
    default: 'PENDING',
    index: true 
  },
  message: String, // Optional message from hospital admin when inviting
  rejectionReason: String, // Optional reason if doctor rejects
  invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Hospital admin who sent invitation
  respondedAt: Date
}, { timestamps: true });

// Prevent duplicate pending requests
HospitalRequestSchema.index({ doctor: 1, hospital: 1, status: 1 });

module.exports = mongoose.model('HospitalRequest', HospitalRequestSchema);
