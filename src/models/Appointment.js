const mongoose = require('mongoose');

const AppointmentSchema = new mongoose.Schema({
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
  hospital: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital', required: true },
  scheduledAt: { type: Date, required: true, index: true },
  status: { type: String, enum: ['SCHEDULED','CONFIRMED','CANCELLED','COMPLETED'], default: 'SCHEDULED' },
  position: { type: Number, default: 0 },
  notes: String,
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  
  // Queue Management
  queueStatus: { 
    type: String, 
    enum: ['WAITING', 'CONSULTING', 'COMPLETED', 'SKIPPED'], 
    default: 'WAITING' 
  },
  queueStartedAt: { type: Date }, // When coordinator started the queue for the day
  consultationStartedAt: { type: Date }, // When patient entered doctor's room
  consultationEndedAt: { type: Date }, // When consultation completed
  
  // Delay tracking
  delayMinutes: { type: Number, default: 0 }, // Total delay added by coordinator
  delayReason: String,
  
  // Coordinator who manages this appointment
  coordinator: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' },
  
  // ML Prediction fields
  predictedStartTime: { type: Date },
  predictedWaitMinutes: { type: Number },
  predictedDuration: { type: Number, default: 5 }, // minutes
  predictionConfidence: { type: Number },
  predictionUpdatedAt: { type: Date },
  
  // Actual completion data for ML training
  actualStartTime: { type: Date },
  actualEndTime: { type: Date },
  actualDuration: { type: Number }, // minutes
  wasDelayed: { type: Boolean, default: false }
}, { timestamps: true });

module.exports = mongoose.model('Appointment', AppointmentSchema);
