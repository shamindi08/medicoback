const Staff = require('../models/Staff');
const Doctor = require('../models/Doctor');
const Appointment = require('../models/Appointment');
const Announcement = require('../models/Announcement');
const User = require('../models/User');
const EmailService = require('./emailService');

class StaffService {
  // Queue Management
  async startQueue(userId, doctorId, date) {
    const staff = await Staff.findOne({ user: userId, role: 'DOCTOR_COORDINATOR' });
    if (!staff) throw new Error('Only doctor coordinators can manage queues');

    // Verify doctor is assigned to this coordinator
    const assigned = staff.assignedDoctors.find(ad => ad.doctor.toString() === doctorId);
    if (!assigned) throw new Error('Doctor not assigned to this coordinator');

    // Get day of week
    const dayOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(date).getDay()];
    
    // Check if coordinator works with this doctor on this day
    const hasSchedule = assigned.schedule.some(s => s.day === dayOfWeek);
    if (!hasSchedule) throw new Error(`You are not scheduled to work with this doctor on ${dayOfWeek}`);

    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    // Update all appointments for this doctor today
    const result = await Appointment.updateMany({
      doctor: doctorId,
      scheduledAt: { $gte: startOfDay, $lte: endOfDay },
      status: { $in: ['SCHEDULED', 'CONFIRMED'] }
    }, {
      $set: {
        coordinator: staff._id,
        queueStartedAt: new Date(),
        queueStatus: 'WAITING'
      }
    });

    return {
      message: 'Queue started successfully',
      appointmentsUpdated: result.modifiedCount
    };
  }

  async getQueue(userId, doctorId, date) {
    const staff = await Staff.findOne({ user: userId, role: 'DOCTOR_COORDINATOR' });
    if (!staff) throw new Error('Only doctor coordinators can view queues');

    const assigned = staff.assignedDoctors.find(ad => ad.doctor.toString() === doctorId);
    if (!assigned) throw new Error('Doctor not assigned to this coordinator');

    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    const queue = await Appointment.find({
      doctor: doctorId,
      scheduledAt: { $gte: startOfDay, $lte: endOfDay },
      status: { $in: ['SCHEDULED', 'CONFIRMED', 'COMPLETED'] }
    })
      .populate('patient', 'name email')
      .populate('doctor')
      .sort({ position: 1 });

    return queue;
  }

  async updatePatientStatus(userId, appointmentId, queueStatus) {
    const staff = await Staff.findOne({ user: userId, role: 'DOCTOR_COORDINATOR' });
    if (!staff) throw new Error('Only doctor coordinators can update queue status');

    const appointment = await Appointment.findById(appointmentId);
    if (!appointment) throw new Error('Appointment not found');

    // Verify coordinator manages this appointment
    if (appointment.coordinator && appointment.coordinator.toString() !== staff._id.toString()) {
      throw new Error('You are not the coordinator for this appointment');
    }

    const previousStatus = appointment.queueStatus;
    appointment.queueStatus = queueStatus;

    if (queueStatus === 'CONSULTING') {
      appointment.consultationStartedAt = new Date();
      appointment.actualStartTime = new Date();
    } else if (queueStatus === 'COMPLETED') {
      appointment.consultationEndedAt = new Date();
      appointment.actualEndTime = new Date();
      appointment.status = 'COMPLETED';
      
      if (appointment.consultationStartedAt) {
        const duration = (appointment.consultationEndedAt - appointment.consultationStartedAt) / (1000 * 60);
        appointment.actualDuration = Math.round(duration);
      }
    }

    await appointment.save();

    // Notify patient
    const patient = await User.findById(appointment.patient);
    if (patient && queueStatus === 'CONSULTING') {
      await EmailService.sendEmail(
        patient.email, 
        'Your Turn', 
        'patient_attendance_confirmed.html', 
        { 
          appointment,
          message: 'Please proceed to the doctor\'s room. It\'s your turn now.' 
        }
      );
    }

    return await appointment.populate('patient doctor');
  }

  async addDelay(userId, appointmentId, delayMinutes, delayReason) {
    const staff = await Staff.findOne({ user: userId, role: 'DOCTOR_COORDINATOR' });
    if (!staff) throw new Error('Only doctor coordinators can add delays');

    const appointment = await Appointment.findById(appointmentId)
      .populate('patient', 'name email')
      .populate('doctor');
    
    if (!appointment) throw new Error('Appointment not found');

    appointment.delayMinutes = (appointment.delayMinutes || 0) + delayMinutes;
    appointment.delayReason = delayReason;
    appointment.wasDelayed = true;
    await appointment.save();

    // Notify patient
    const patient = await User.findById(appointment.patient);
    if (patient) {
      await EmailService.sendEmail(
        patient.email,
        'Appointment Delayed',
        'patient_appointment_rescheduled.html',
        {
          appointment,
          delayMinutes,
          reason: delayReason,
          message: `Your appointment has been delayed by ${delayMinutes} minutes. Reason: ${delayReason}`
        }
      );
    }

    return appointment;
  }

  async addQueueDelay(userId, doctorId, date, delayMinutes, delayReason) {
    const staff = await Staff.findOne({ user: userId, role: 'DOCTOR_COORDINATOR' });
    if (!staff) throw new Error('Only doctor coordinators can add delays');

    const assigned = staff.assignedDoctors.find(ad => ad.doctor.toString() === doctorId);
    if (!assigned) throw new Error('Doctor not assigned to this coordinator');

    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    // Add delay to all waiting appointments
    const appointments = await Appointment.find({
      doctor: doctorId,
      scheduledAt: { $gte: startOfDay, $lte: endOfDay },
      queueStatus: 'WAITING',
      status: { $in: ['SCHEDULED', 'CONFIRMED'] }
    }).populate('patient');

    for (const appointment of appointments) {
      appointment.delayMinutes = (appointment.delayMinutes || 0) + delayMinutes;
      appointment.delayReason = delayReason;
      appointment.wasDelayed = true;
      await appointment.save();

      // Notify patient
      const patient = await User.findById(appointment.patient);
      if (patient) {
        await EmailService.sendEmail(
          patient.email,
          'Queue Delayed',
          'patient_appointment_rescheduled.html',
          {
            appointment,
            delayMinutes,
            reason: delayReason,
            message: `The appointment queue has been delayed by ${delayMinutes} minutes. Reason: ${delayReason}`
          }
        );
      }
    }

    return {
      message: 'Delay added to queue',
      affectedAppointments: appointments.length
    };
  }

  // Announcements
  async createAnnouncement(userId, { doctorId, type, message, priority, delayMinutes, affectedDate }) {
    const staff = await Staff.findOne({ user: userId, role: 'DOCTOR_COORDINATOR' });
    if (!staff) throw new Error('Only doctor coordinators can make announcements');

    const assigned = staff.assignedDoctors.find(ad => ad.doctor.toString() === doctorId);
    if (!assigned) throw new Error('Doctor not assigned to this coordinator');

    // Get affected appointments
    let affectedAppointments = [];
    if (affectedDate) {
      const startOfDay = new Date(affectedDate);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(affectedDate);
      endOfDay.setHours(23, 59, 59, 999);

      const appointments = await Appointment.find({
        doctor: doctorId,
        scheduledAt: { $gte: startOfDay, $lte: endOfDay },
        status: { $in: ['SCHEDULED', 'CONFIRMED'] }
      });

      affectedAppointments = appointments.map(a => a._id);
    }

    const announcement = await Announcement.create({
      hospital: staff.hospital,
      doctor: doctorId,
      createdBy: userId,
      creatorRole: 'DOCTOR_COORDINATOR',
      type,
      message,
      priority,
      delayMinutes,
      affectedAppointments,
      expiresAt: affectedDate ? new Date(new Date(affectedDate).getTime() + 24 * 60 * 60 * 1000) : undefined
    });

    // Notify affected patients
    if (affectedAppointments.length > 0) {
      const appointments = await Appointment.find({ _id: { $in: affectedAppointments } })
        .populate('patient');
      
      for (const appointment of appointments) {
        const patient = await User.findById(appointment.patient);
        if (patient) {
          await EmailService.sendEmail(
            patient.email,
            `Important Announcement - ${type}`,
            'patient_appointment_rescheduled.html',
            { appointment, message, priority }
          );
        }
      }
    }

    return await announcement.populate('doctor');
  }

  async listAnnouncements(userId, doctorId) {
    const staff = await Staff.findOne({ user: userId, role: 'DOCTOR_COORDINATOR' });
    if (!staff) throw new Error('Only doctor coordinators can view announcements');

    const query = { hospital: staff.hospital, isActive: true };
    if (doctorId) query.doctor = doctorId;

    const announcements = await Announcement.find(query)
      .populate('doctor')
      .populate('createdBy', 'name')
      .sort({ createdAt: -1 });

    return announcements;
  }

  async getMyDoctors(userId) {
    const staff = await Staff.findOne({ user: userId, role: 'DOCTOR_COORDINATOR' })
      .populate({
        path: 'assignedDoctors.doctor',
        populate: { path: 'user', select: 'name email' }
      });
    
    if (!staff) throw new Error('Only doctor coordinators can view assigned doctors');

    // Transform to match the structure expected by frontend
    const doctors = staff.assignedDoctors.map(assigned => {
      const doctor = assigned.doctor;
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
        assignedSchedule: assigned.schedule // Keep the coordinator's assigned schedule
      };
    });

    return doctors;
  }
}

module.exports = new StaffService();
