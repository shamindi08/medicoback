const mongoose = require('mongoose');

const DoctorSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  hospitals: [{ 
    hospital: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital' },
    status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'APPROVED' },
    joinedAt: Date
  }], // Doctors can work at multiple hospitals
  specialty: { type: String, index: true },
  bio: String,
  availability: [{ day: String, from: String, to: String }],
  rating: { type: Number, default: 0 },
  
  // Daily schedule tracking - set by staff when doctor arrives
  dailySchedule: [{
    date: { type: Date, required: true }, // The date (day only)
    arrivalTime: { type: Date }, // Actual arrival time set by staff
    scheduledStartTime: { type: Date }, // Expected start time from availability
    scheduledEndTime: { type: Date }, // Expected end time from availability
    maxAppointments: { type: Number, default: 0 }, // Calculated based on available hours
    status: { type: String, enum: ['NOT_ARRIVED', 'ARRIVED', 'COMPLETED'], default: 'NOT_ARRIVED' }
  }],
  
  // Default settings
  avgConsultationMinutes: { type: Number, default: 5 }, // Average consultation time
}, { timestamps: true });

module.exports = mongoose.model('Doctor', DoctorSchema);
