const mongoose = require('mongoose');

const AnnouncementSchema = new mongoose.Schema({
  hospital: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital', required: true },
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // Doctor or Coordinator
  creatorRole: { type: String, enum: ['DOCTOR', 'DOCTOR_COORDINATOR'], required: true },
  
  type: { 
    type: String, 
    enum: ['DELAY', 'CANCELLATION', 'RESCHEDULE', 'GENERAL'], 
    required: true 
  },
  
  message: { type: String, required: true },
  priority: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], default: 'MEDIUM' },
  
  // Affected appointments
  affectedAppointments: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Appointment' }],
  
  // Delay information
  delayMinutes: Number,
  
  // Reschedule information
  originalDate: Date,
  newDate: Date,
  
  // Status
  isActive: { type: Boolean, default: true },
  expiresAt: Date
}, { timestamps: true });

// Indexes
AnnouncementSchema.index({ hospital: 1, doctor: 1, createdAt: -1 });
AnnouncementSchema.index({ isActive: 1, expiresAt: 1 });

module.exports = mongoose.model('Announcement', AnnouncementSchema);
