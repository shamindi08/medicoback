const Staff = require('../models/Staff');
const User = require('../models/User');
const Doctor = require('../models/Doctor');
const Appointment = require('../models/Appointment');
const MLService = require('../services/mlService');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { JWT_SECRET, JWT_EXPIRES_IN } = require('../config');
const { sendSuccess } = require('../utils/response');

/**
 * Staff Controller
 * 
 * Handles:
 * - Staff authentication
 * - Real-time queue management
 * - Doctor assignments
 * - Queue updates for ML backend
 */

/**
 * Set Doctor Arrival Time
 * POST /staff/doctor/:doctorId/arrival
 * 
 * Body: { 
 *   arrivalTime: '2025-11-22T09:15:00',
 *   date?: '2025-11-22' (optional, defaults to today)
 * }
 * 
 * Returns: { doctor, schedule, maxAppointments }
 */
exports.setDoctorArrival = async (req, res) => {
  const { doctorId } = req.params;
  const { arrivalTime, date } = req.body;

  if (!arrivalTime) {
    return res.status(400).json({ success: false, message: 'arrivalTime is required' });
  }

  // Validate arrivalTime is a valid date
  const arrival = new Date(arrivalTime);
  if (isNaN(arrival.getTime())) {
    return res.status(400).json({ 
      success: false, 
      message: 'Invalid arrivalTime format. Please provide a valid ISO date string.',
      received: arrivalTime
    });
  }

  // Get staff's hospital
  const staff = await Staff.findOne({ user: req.user._id });
  if (!staff) {
    return res.status(404).json({ success: false, message: 'Staff record not found' });
  }

  // Verify doctor access based on staff role
  let doctor;
  if (staff.role === 'DOCTOR_COORDINATOR') {
    // Check if doctor is in assigned doctors
    const isAssigned = staff.assignedDoctors.some(
      assigned => assigned.doctor.toString() === doctorId.toString()
    );
    if (!isAssigned) {
      return res.status(403).json({ success: false, message: 'You are not assigned to manage this doctor' });
    }
    doctor = await Doctor.findById(doctorId).populate('user');
    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Doctor not found' });
    }
  } else {
    // For other staff, check hospital (doctors have a hospitals array)
    doctor = await Doctor.findOne({ 
      _id: doctorId, 
      'hospitals.hospital': staff.hospital 
    }).populate('user');
    if (!doctor) {
      return res.status(403).json({ success: false, message: 'Doctor not found in your hospital' });
    }
  }

  // Determine date (today if not provided)
  let scheduleDate = date ? new Date(date) : new Date();
  scheduleDate.setHours(0, 0, 0, 0);
  
  // Use the validated arrival date from above
  const dayOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][arrival.getDay()];

  // Find doctor's availability for this day
  const dayAvailability = doctor.availability.find(a => a.day === dayOfWeek);
  
  if (!dayAvailability) {
    return res.status(400).json({
      success: false,
      message: `Doctor is not available on ${dayOfWeek}`
    });
  }

  // Parse scheduled times
  const [startHour, startMin] = dayAvailability.from.split(':').map(Number);
  const [endHour, endMin] = dayAvailability.to.split(':').map(Number);
  
  const scheduledStart = new Date(scheduleDate);
  scheduledStart.setHours(startHour, startMin, 0, 0);
  
  const scheduledEnd = new Date(scheduleDate);
  scheduledEnd.setHours(endHour, endMin, 0, 0);

  // Calculate available hours from arrival time to scheduled end time
  const effectiveEndTime = arrival > scheduledEnd ? arrival : scheduledEnd;
  const availableMinutes = Math.max(0, (effectiveEndTime - arrival) / 60000);
  
  // Calculate max appointments based on available time and avg consultation time
  const maxAppointments = Math.floor(availableMinutes / doctor.avgConsultationMinutes);

  // Update or create daily schedule entry
  const existingScheduleIndex = doctor.dailySchedule.findIndex(
    s => s.date.getTime() === scheduleDate.getTime()
  );

  const scheduleEntry = {
    date: scheduleDate,
    arrivalTime: arrival,
    scheduledStartTime: scheduledStart,
    scheduledEndTime: scheduledEnd,
    maxAppointments,
    status: 'ARRIVED'
  };

  if (existingScheduleIndex >= 0) {
    doctor.dailySchedule[existingScheduleIndex] = scheduleEntry;
  } else {
    doctor.dailySchedule.push(scheduleEntry);
  }

  await doctor.save();

  // Update all appointments to start from arrival time
  const startOfDay = new Date(scheduleDate);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(scheduleDate);
  endOfDay.setHours(23, 59, 59, 999);

  const appointments = await Appointment.find({
    doctor: doctorId,
    scheduledAt: { $gte: startOfDay, $lte: endOfDay },
    status: { $in: ['SCHEDULED', 'CONFIRMED'] }
  }).sort({ position: 1 });

  // Recalculate queue from arrival time
  if (appointments.length > 0) {
    try {
      await MLService.recalculateQueue({
        doctorId,
        date: scheduleDate,
        currentQueueState: {
          currentPatientNumber: 1,
          currentTime: arrival,
          delayMinutes: 0,
          forceUpdate: true
        },
        remainingAppointments: appointments.map(a => ({
          appointmentId: a._id.toString(),
          position: a.position
        }))
      });
    } catch (error) {
      console.error('Error recalculating queue with ML, using fallback:', error.message);
      
      // Fallback: Manually update appointments based on arrival time
      let currentTime = arrival;
      for (const appointment of appointments) {
        const waitMinutes = appointment.position === 1 ? 0 : (appointment.position - 1) * doctor.avgConsultationMinutes;
        const predictedStart = new Date(arrival.getTime() + waitMinutes * 60000);
        
        await Appointment.findByIdAndUpdate(appointment._id, {
          predictedStartTime: predictedStart,
          predictedWaitMinutes: waitMinutes,
          predictionUpdatedAt: new Date()
        });
        
        currentTime = new Date(predictedStart.getTime() + doctor.avgConsultationMinutes * 60000);
      }
    }
  }

  sendSuccess(res, 200, {
    message: 'Doctor arrival time set and queue updated',
    doctor: {
      id: doctor._id,
      name: doctor.user.name,
      specialty: doctor.specialty
    },
    schedule: {
      date: scheduleDate,
      arrivalTime: arrival,
      scheduledStart: scheduledStart,
      scheduledEnd: scheduledEnd,
      availableMinutes,
      maxAppointments,
      currentAppointments: appointments.length,
      canAcceptMore: appointments.length < maxAppointments
    }
  });
};

/**
 * Staff Login
 * POST /staff/login
 * 
 * Body: { email, password }
 * Returns: { token, staff, user }
 */
exports.login = async (req, res) => {
  const { email, password } = req.body;

  // Find user
  const user = await User.findOne({ email, role: 'STAFF' });
  if (!user) {
    return res.status(401).json({ success: false, message: 'Invalid credentials' });
  }

  // Check password
  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) {
    return res.status(401).json({ success: false, message: 'Invalid credentials' });
  }

  // Get staff record
  const staff = await Staff.findOne({ user: user._id }).populate('hospital');
  if (!staff) {
    return res.status(404).json({ success: false, message: 'Staff record not found' });
  }

  // Generate JWT token
  const token = jwt.sign(
    {
      _id: user._id,
      email: user.email,
      role: user.role,
      staffId: staff._id,
      hospitalId: staff.hospital._id
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );

  sendSuccess(res, 200, {
    token,
    staff: {
      id: staff._id,
      role: staff.role,
      hospital: staff.hospital
    },
    user: {
      id: user._id,
      name: user.name,
      email: user.email
    }
  });
};

/**
 * Get doctors assigned to staff's hospital
 * GET /staff/doctors
 * 
 * Returns: { doctors: [...] }
 */
exports.getDoctors = async (req, res) => {
  // Get staff's hospital from authenticated user
  const staff = await Staff.findOne({ user: req.user._id }).populate('hospital');
  if (!staff) {
    return res.status(404).json({ success: false, message: 'Staff record not found' });
  }

  // If staff is a DOCTOR_COORDINATOR, return only their assigned doctors
  if (staff.role === 'DOCTOR_COORDINATOR') {
    const staffWithDoctors = await Staff.findOne({ user: req.user._id })
      .populate({
        path: 'assignedDoctors.doctor',
        populate: { path: 'user', select: 'name email' }
      });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const doctorsWithStats = await Promise.all(staffWithDoctors.assignedDoctors.map(async (assigned) => {
      const doctor = assigned.doctor;
      
      const todayAppointments = await Appointment.countDocuments({
        doctor: doctor._id,
        scheduledAt: { $gte: today, $lt: tomorrow },
        status: { $in: ['SCHEDULED', 'CONFIRMED'] }
      });

      // Get ML statistics
      let mlStats = null;
      try {
        mlStats = await MLService.getDoctorStatistics(doctor._id.toString());
      } catch (error) {
        console.error(`Error fetching ML stats for doctor ${doctor._id}:`, error.message);
      }

      return {
        _id: doctor._id,
        id: doctor._id,
        name: doctor.user.name,
        email: doctor.user.email,
        specialty: doctor.specialty,
        bio: doctor.bio,
        availability: doctor.availability,
        rating: doctor.rating,
        avgConsultationMinutes: doctor.avgConsultationMinutes,
        todayAppointments,
        mlStats,
        assignedSchedule: assigned.schedule
      };
    }));

    return sendSuccess(res, 200, { doctors: doctorsWithStats });
  }

  // Get all doctors in the same hospital (for other staff roles)
  const doctors = await Doctor.find({ hospital: staff.hospital._id })
    .populate('user', 'name email')
    .select('specialty bio availability rating avgConsultationMinutes');

  // Get today's appointments count for each doctor
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const doctorsWithStats = await Promise.all(doctors.map(async (doctor) => {
    const todayAppointments = await Appointment.countDocuments({
      doctor: doctor._id,
      scheduledAt: { $gte: today, $lt: tomorrow },
      status: { $in: ['SCHEDULED', 'CONFIRMED'] }
    });

    // Get ML statistics
    let mlStats = null;
    try {
      mlStats = await MLService.getDoctorStatistics(doctor._id.toString());
    } catch (error) {
      console.error(`Error fetching ML stats for doctor ${doctor._id}:`, error.message);
    }

    return {
      _id: doctor._id,
      id: doctor._id,
      name: doctor.user.name,
      email: doctor.user.email,
      specialty: doctor.specialty,
      bio: doctor.bio,
      availability: doctor.availability,
      rating: doctor.rating,
      avgConsultationMinutes: doctor.avgConsultationMinutes,
      todayAppointments,
      mlStats
    };
  }));

  sendSuccess(res, 200, { doctors: doctorsWithStats });
};

/**
 * Update doctor's queue in real-time
 * PATCH /staff/doctor/:doctorId/queue
 * 
 * Body: {
 *   currentPatientNumber: 3,
 *   delayMinutes: 10,
 *   forceUpdate: true,
 *   date?: '2025-11-22'
 * }
 * 
 * Returns: { updatedAppointments: [...] }
 */
exports.updateDoctorQueue = async (req, res) => {
  const { doctorId } = req.params;
  const { currentPatientNumber, delayMinutes = 0, forceUpdate = false, date } = req.body;

  // Validate inputs
  if (!currentPatientNumber || currentPatientNumber < 1) {
    return res.status(400).json({ success: false, message: 'Invalid currentPatientNumber' });
  }

  // Get staff record
  const staff = await Staff.findOne({ user: req.user._id });
  if (!staff) {
    return res.status(404).json({ success: false, message: 'Staff record not found' });
  }

  // Verify doctor access based on staff role
  let doctor;
  if (staff.role === 'DOCTOR_COORDINATOR') {
    // Check if doctor is in assigned doctors
    console.log('Checking DOCTOR_COORDINATOR access for updateDoctorQueue:');
    console.log('  Assigned doctors:', staff.assignedDoctors.map(a => a.doctor.toString()));
    console.log('  Looking for doctor:', doctorId.toString());
    
    const isAssigned = staff.assignedDoctors.some(
      assigned => assigned.doctor.toString() === doctorId.toString()
    );
    
    if (!isAssigned) {
      return res.status(403).json({ 
        success: false, 
        message: 'You are not assigned to manage this doctor',
        debug: {
          assignedDoctors: staff.assignedDoctors.map(a => a.doctor.toString()),
          requestedDoctor: doctorId.toString()
        }
      });
    }
    doctor = await Doctor.findById(doctorId);
    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Doctor not found' });
    }
  } else {
    // For other staff, check hospital (doctors have a hospitals array)
    doctor = await Doctor.findOne({ 
      _id: doctorId, 
      'hospitals.hospital': staff.hospital 
    });
    if (!doctor) {
      return res.status(403).json({ success: false, message: 'Doctor not found in your hospital' });
    }
  }

  // Determine date (today if not provided)
  let appointmentDate = date ? new Date(date) : new Date();
  appointmentDate.setHours(0, 0, 0, 0);
  const nextDay = new Date(appointmentDate);
  nextDay.setDate(nextDay.getDate() + 1);

  // Check if doctor has arrived for this day
  const scheduleDate = new Date(appointmentDate);
  scheduleDate.setHours(0, 0, 0, 0);
  
  const daySchedule = doctor.dailySchedule.find(
    s => s.date.getTime() === scheduleDate.getTime()
  );
  
  if (!daySchedule || daySchedule.status === 'NOT_ARRIVED') {
    return res.status(400).json({
      success: false,
      message: 'Doctor has not arrived yet. Please set arrival time first using POST /staff/doctor/:doctorId/arrival'
    });
  }

  // Get all appointments for that day
  const appointments = await Appointment.find({
    doctor: doctorId,
    scheduledAt: { $gte: appointmentDate, $lt: nextDay },
    status: { $in: ['SCHEDULED', 'CONFIRMED'] }
  }).sort({ position: 1, scheduledAt: 1 });

  if (appointments.length === 0) {
    return res.status(404).json({ success: false, message: 'No appointments found for this doctor today' });
  }

  // Build current queue state - use arrival time as base for first update
  const currentQueueState = {
    currentPatientNumber,
    currentTime: currentPatientNumber === 1 ? daySchedule.arrivalTime : new Date(),
    delayMinutes,
    forceUpdate
  };

  // Get remaining appointments (those not yet seen)
  const remainingAppointments = appointments
    .filter(appt => appt.position >= currentPatientNumber)
    .map(appt => ({
      appointmentId: appt._id.toString(),
      position: appt.position
    }));

  if (remainingAppointments.length === 0) {
    return res.status(200).json({
      success: true,
      message: 'All appointments completed',
      updatedCount: 0
    });
  }

  try {
    // Call ML backend to recalculate queue
    const predictions = await MLService.recalculateQueue({
      doctorId,
      date: appointmentDate,
      currentQueueState,
      remainingAppointments
    });

    // Fetch updated appointments
    const updatedAppointments = await Appointment.find({
      _id: { $in: remainingAppointments.map(a => a.appointmentId) }
    })
      .populate('patient', 'name email')
      .select('patient position scheduledAt predictedStartTime predictedWaitMinutes predictedDuration predictionConfidence status');

    sendSuccess(res, 200, {
      message: 'Queue updated successfully',
      updatedCount: predictions.length,
      currentPatientNumber,
      delayMinutes,
      updatedAt: new Date(),
      appointments: updatedAppointments.map(appt => ({
        id: appt._id,
        patientName: appt.patient.name,
        patientEmail: appt.patient.email,
        position: appt.position,
        scheduledAt: appt.scheduledAt,
        predictedStartTime: appt.predictedStartTime,
        predictedWaitMinutes: appt.predictedWaitMinutes,
        predictedDuration: appt.predictedDuration,
        confidence: appt.predictionConfidence,
        status: appt.status
      }))
    });

  } catch (error) {
    console.error('Error updating queue:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update queue',
      error: error.message
    });
  }
};

/**
 * Get current queue for a doctor
 * GET /staff/doctor/:doctorId/queue
 * 
 * Query: ?date=2025-11-22 (optional)
 * 
 * Returns: { appointments: [...], stats: {...} }
 */
exports.getDoctorQueue = async (req, res) => {
  const { doctorId } = req.params;
  const { date } = req.query;

  // Get staff's hospital
  const staff = await Staff.findOne({ user: req.user._id });
  if (!staff) {
    return res.status(404).json({ success: false, message: 'Staff record not found' });
  }

  // Verify doctor access based on staff role
  let doctor;
  if (staff.role === 'DOCTOR_COORDINATOR') {
    // Check if doctor is in assigned doctors
    const isAssigned = staff.assignedDoctors.some(
      assigned => assigned.doctor.toString() === doctorId.toString()
    );
    if (!isAssigned) {
      return res.status(403).json({ success: false, message: 'You are not assigned to manage this doctor' });
    }
    doctor = await Doctor.findById(doctorId).populate('user');
    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Doctor not found' });
    }
  } else {
    // For other staff, check hospital (doctors have a hospitals array)
    doctor = await Doctor.findOne({ 
      _id: doctorId, 
      'hospitals.hospital': staff.hospital 
    }).populate('user');
    if (!doctor) {
      return res.status(403).json({ success: false, message: 'Doctor not found in your hospital' });
    }
  }

  // Determine date
  let appointmentDate = date ? new Date(date) : new Date();
  appointmentDate.setHours(0, 0, 0, 0);
  const nextDay = new Date(appointmentDate);
  nextDay.setDate(nextDay.getDate() + 1);

  // Get appointments
  const appointments = await Appointment.find({
    doctor: doctorId,
    scheduledAt: { $gte: appointmentDate, $lt: nextDay }
  })
    .populate('patient', 'name email')
    .sort({ position: 1, scheduledAt: 1 });

  // Calculate stats
  const totalAppointments = appointments.length;
  const completed = appointments.filter(a => a.status === 'COMPLETED').length;
  const scheduled = appointments.filter(a => a.status === 'SCHEDULED').length;
  const confirmed = appointments.filter(a => a.status === 'CONFIRMED').length;
  const cancelled = appointments.filter(a => a.status === 'CANCELLED').length;

  sendSuccess(res, 200, {
    doctor: {
      id: doctor._id,
      name: doctor.user.name,
      specialty: doctor.specialty
    },
    date: appointmentDate,
    stats: {
      total: totalAppointments,
      completed,
      scheduled,
      confirmed,
      cancelled,
      remaining: scheduled + confirmed
    },
    appointments: appointments.map(appt => ({
      id: appt._id,
      patientName: appt.patient.name,
      patientEmail: appt.patient.email,
      position: appt.position,
      scheduledAt: appt.scheduledAt,
      predictedStartTime: appt.predictedStartTime,
      predictedWaitMinutes: appt.predictedWaitMinutes,
      predictedDuration: appt.predictedDuration,
      confidence: appt.predictionConfidence,
      status: appt.status,
      actualStartTime: appt.actualStartTime,
      actualEndTime: appt.actualEndTime,
      actualDuration: appt.actualDuration
    }))
  });
};

/**
 * Mark appointment as completed and log to ML
 * POST /staff/appointment/:appointmentId/complete
 * 
 * Body: {
 *   actualStartTime: '2025-11-22T09:15:00',
 *   actualEndTime: '2025-11-22T09:20:00'
 * }
 */
exports.completeAppointment = async (req, res) => {
  const { appointmentId } = req.params;
  const { actualStartTime, actualEndTime } = req.body;

  if (!actualStartTime || !actualEndTime) {
    return res.status(400).json({
      success: false,
      message: 'actualStartTime and actualEndTime are required'
    });
  }

  // Get appointment
  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) {
    return res.status(404).json({ success: false, message: 'Appointment not found' });
  }

  // Calculate actual duration
  const start = new Date(actualStartTime);
  const end = new Date(actualEndTime);
  const durationMinutes = Math.round((end - start) / 60000);

  // Check if delayed
  const wasDelayed = appointment.scheduledAt && start > appointment.scheduledAt;

  // Update appointment
  appointment.status = 'COMPLETED';
  appointment.actualStartTime = start;
  appointment.actualEndTime = end;
  appointment.actualDuration = durationMinutes;
  appointment.wasDelayed = wasDelayed;
  await appointment.save();

  // Log to ML backend (non-blocking)
  MLService.logActualConsultationData({
    appointmentId: appointment._id,
    doctorId: appointment.doctor,
    date: appointment.scheduledAt,
    queuePosition: appointment.position,
    scheduledTime: appointment.scheduledAt,
    actualStartTime: start,
    actualEndTime: end,
    actualDuration: durationMinutes,
    patientType: 'REGULAR', // Could be extended
    wasDelayed
  }).catch(err => {
    console.error('Error logging to ML:', err.message);
  });

  sendSuccess(res, 200, {
    message: 'Appointment completed and logged',
    appointment: {
      id: appointment._id,
      status: appointment.status,
      actualDuration: durationMinutes,
      wasDelayed
    }
  });
};

// Coordinator Queue Management
exports.startQueue = async (req, res) => {
  const StaffService = require('../services/staffService');
  const result = await StaffService.startQueue(req.user._id, req.body.doctorId, req.body.date);
  sendSuccess(res, 200, result);
};

exports.getQueue = async (req, res) => {
  const StaffService = require('../services/staffService');
  const queue = await StaffService.getQueue(req.user._id, req.params.doctorId, req.query.date || new Date());
  sendSuccess(res, 200, { queue });
};

exports.updatePatientStatus = async (req, res) => {
  const StaffService = require('../services/staffService');
  const appointment = await StaffService.updatePatientStatus(req.user._id, req.params.appointmentId, req.body.queueStatus);
  sendSuccess(res, 200, { appointment });
};

exports.addDelay = async (req, res) => {
  const StaffService = require('../services/staffService');
  const appointment = await StaffService.addDelay(req.user._id, req.params.appointmentId, req.body.delayMinutes, req.body.delayReason);
  sendSuccess(res, 200, { appointment });
};

exports.addQueueDelay = async (req, res) => {
  const StaffService = require('../services/staffService');
  const result = await StaffService.addQueueDelay(req.user._id, req.body.doctorId, req.body.date, req.body.delayMinutes, req.body.delayReason);
  sendSuccess(res, 200, result);
};

exports.createAnnouncement = async (req, res) => {
  const StaffService = require('../services/staffService');
  const announcement = await StaffService.createAnnouncement(req.user._id, req.body);
  sendSuccess(res, 201, { announcement });
};

exports.listAnnouncements = async (req, res) => {
  const StaffService = require('../services/staffService');
  const announcements = await StaffService.listAnnouncements(req.user._id, req.query.doctorId);
  sendSuccess(res, 200, { announcements });
};

exports.getMyDoctors = async (req, res) => {
  const StaffService = require('../services/staffService');
  const doctors = await StaffService.getMyDoctors(req.user._id);
  sendSuccess(res, 200, { doctors });
};

module.exports = exports;
