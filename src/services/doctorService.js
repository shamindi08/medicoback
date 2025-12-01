const Doctor = require('../models/Doctor');
const Appointment = require('../models/Appointment');
const LabTest = require('../models/LabTest');

class DoctorService {
  async getProfile(userId) {
    const doctor = await Doctor.findOne({ user: userId })
      .populate('user')
      .populate('hospitals.hospital');
    if (!doctor) throw new Error('Doctor profile not found');
    return doctor;
  }

  async updateProfile(userId, updates) {
    const doctor = await Doctor.findOne({ user: userId });
    if (!doctor) throw new Error('Doctor profile not found');

    if (updates.specialty) doctor.specialty = updates.specialty;
    if (updates.bio) doctor.bio = updates.bio;
    if (updates.availability) doctor.availability = updates.availability;
    if (updates.avgConsultationMinutes) doctor.avgConsultationMinutes = updates.avgConsultationMinutes;
    
    await doctor.save();
    return await doctor.populate('user hospitals.hospital');
  }

  async updateAvailability(userId, availability) {
    const doctor = await Doctor.findOne({ user: userId });
    if (!doctor) throw new Error('Doctor profile not found');

    doctor.availability = availability;
    await doctor.save();
    return doctor;
  }

  async updateSchedule(userId, scheduleData) {
    // scheduleData can include delay, early finish, etc.
    // This is for real-time schedule adjustments
    const doctor = await Doctor.findOne({ user: userId });
    if (!doctor) throw new Error('Doctor profile not found');
    
    // Store schedule adjustments in a metadata field if needed
    // For now, return acknowledgment
    return { doctorId: doctor._id, ...scheduleData };
  }

  async listAppointments(userId) {
    const MLService = require('./mlService');
    
    const doctor = await Doctor.findOne({ user: userId });
    if (!doctor) throw new Error('Doctor profile not found');

    const appointments = await Appointment.find({ doctor: doctor._id })
      .populate('patient', 'name email')
      .populate({
        path: 'doctor',
        populate: { path: 'user', select: 'name email' }
      })
      .populate('hospital', 'name')
      .sort({ scheduledAt: 1 });
    
    // Get ML predictions for upcoming appointments
    const now = new Date();
    for (const appointment of appointments) {
      if (appointment.status === 'SCHEDULED' || appointment.status === 'CONFIRMED') {
        if (appointment.scheduledAt > now) {
          // Update prediction if it's stale (> 30 minutes old)
          const predictionAge = appointment.predictionUpdatedAt ? 
            (now - appointment.predictionUpdatedAt) / (1000 * 60) : 999;
          
          if (predictionAge > 30) {
            try {
              const prediction = await MLService.predictConsultationTime({
                doctorId: appointment.doctor._id,
                appointmentDate: appointment.scheduledAt,
                patientNumberInQueue: appointment.position
              });

              appointment.predictedStartTime = prediction.predictedStartTime;
              appointment.predictedWaitMinutes = prediction.predictedWaitMinutes;
              appointment.predictedDuration = prediction.estimatedDuration;
              appointment.predictionConfidence = prediction.confidence;
              appointment.predictionUpdatedAt = new Date();
              
              // Calculate if delayed
              const scheduledTime = appointment.scheduledAt.getTime();
              const predictedTime = prediction.predictedStartTime.getTime();
              appointment.wasDelayed = predictedTime > scheduledTime;
              
              await appointment.save();
            } catch (error) {
              console.error('Failed to update prediction for doctor appointments:', error.message);
            }
          }
        }
      }
    }
    
    return appointments;
  }

  async getAppointment(appointmentId) {
    const MLService = require('./mlService');
    
    const appointment = await Appointment.findById(appointmentId)
      .populate('patient', 'name email')
      .populate({
        path: 'doctor',
        populate: { path: 'user', select: 'name email' }
      })
      .populate('hospital', 'name');
    
    if (!appointment) throw new Error('Appointment not found');
    
    // Get real-time ML prediction for scheduled/confirmed appointments
    const now = new Date();
    if ((appointment.status === 'SCHEDULED' || appointment.status === 'CONFIRMED') && appointment.scheduledAt > now) {
      try {
        const prediction = await MLService.predictConsultationTime({
          doctorId: appointment.doctor._id,
          appointmentDate: appointment.scheduledAt,
          patientNumberInQueue: appointment.position
        });

        // Get doctor statistics
        const doctorStats = await MLService.getDoctorStatistics(appointment.doctor._id.toString());

        // Calculate delay information
        const scheduledTime = appointment.scheduledAt.getTime();
        const predictedTime = prediction.predictedStartTime.getTime();
        const delayMinutes = Math.max(0, Math.round((predictedTime - scheduledTime) / (1000 * 60)));
        const isDelayed = delayMinutes > 5;

        return {
          ...appointment.toObject(),
          prediction: {
            predictedStartTime: prediction.predictedStartTime,
            predictedWaitMinutes: prediction.predictedWaitMinutes,
            estimatedDuration: prediction.estimatedDuration,
            confidence: prediction.confidence,
            queuePosition: prediction.queuePosition,
            patientsAhead: prediction.patientsAhead
          },
          delayInfo: {
            isDelayed,
            delayMinutes,
            originalTime: appointment.scheduledAt,
            newEstimatedTime: prediction.predictedStartTime
          },
          doctorStats: {
            averageDuration: doctorStats.averageDuration,
            averageDelay: doctorStats.averageDelay,
            consultationCount: doctorStats.consultationCount
          }
        };
      } catch (error) {
        console.error('Failed to get ML prediction for doctor appointment:', error.message);
      }
    }
    
    return appointment;
  }

  async listLabTests(userId) {
    const doctor = await Doctor.findOne({ user: userId });
    if (!doctor) throw new Error('Doctor profile not found');

    const labTests = await LabTest.find({ doctor: doctor._id })
      .populate('patient', 'name email')
      .populate('hospital', 'name')
      .sort({ scheduledAt: -1 });
    
    return labTests;
  }

  async getLabTest(labTestId) {
    const labTest = await LabTest.findById(labTestId)
      .populate('patient', 'name email')
      .populate({
        path: 'doctor',
        populate: { path: 'user', select: 'name email' }
      })
      .populate('hospital', 'name');
    
    if (!labTest) throw new Error('Lab test not found');
    return labTest;
  }

  async listInvitations(userId) {
    const HospitalRequest = require('../models/HospitalRequest');
    
    const doctor = await Doctor.findOne({ user: userId });
    if (!doctor) throw new Error('Doctor profile not found');

    const invitations = await HospitalRequest.find({ doctor: doctor._id })
      .populate('hospital', 'name contact location')
      .populate('invitedBy', 'name email')
      .sort({ createdAt: -1 });

    return invitations;
  }

  async acceptInvitation(userId, invitationId) {
    const HospitalRequest = require('../models/HospitalRequest');
    
    const doctor = await Doctor.findOne({ user: userId });
    if (!doctor) throw new Error('Doctor profile not found');

    const invitation = await HospitalRequest.findById(invitationId);
    if (!invitation) throw new Error('Invitation not found');
    if (invitation.doctor.toString() !== doctor._id.toString()) throw new Error('Unauthorized');
    if (invitation.status !== 'PENDING') throw new Error('Invitation already responded to');

    // Update invitation status
    invitation.status = 'ACCEPTED';
    invitation.respondedAt = new Date();
    await invitation.save();

    // Add hospital to doctor's hospitals array
    doctor.hospitals.push({
      hospital: invitation.hospital,
      status: 'APPROVED',
      joinedAt: new Date()
    });
    await doctor.save();

    return await invitation.populate([
      { path: 'hospital', select: 'name contact' },
      { path: 'invitedBy', select: 'name email' }
    ]);
  }

  async rejectInvitation(userId, invitationId, rejectionReason) {
    const HospitalRequest = require('../models/HospitalRequest');
    
    const doctor = await Doctor.findOne({ user: userId });
    if (!doctor) throw new Error('Doctor profile not found');

    const invitation = await HospitalRequest.findById(invitationId);
    if (!invitation) throw new Error('Invitation not found');
    if (invitation.doctor.toString() !== doctor._id.toString()) throw new Error('Unauthorized');
    if (invitation.status !== 'PENDING') throw new Error('Invitation already responded to');

    invitation.status = 'REJECTED';
    invitation.respondedAt = new Date();
    invitation.rejectionReason = rejectionReason;
    await invitation.save();

    return await invitation.populate([
      { path: 'hospital', select: 'name contact' },
      { path: 'invitedBy', select: 'name email' }
    ]);
  }

  async getMyHospitals(userId) {
    const doctor = await Doctor.findOne({ user: userId })
      .populate('hospitals.hospital', 'name contact location');
    if (!doctor) throw new Error('Doctor profile not found');

    return doctor.hospitals.filter(h => h.status === 'APPROVED');
  }

  async cancelAppointment(userId, appointmentId, reason) {
    const Announcement = require('../models/Announcement');
    const EmailService = require('./emailService');
    
    const doctor = await Doctor.findOne({ user: userId });
    if (!doctor) throw new Error('Doctor profile not found');

    const appointment = await Appointment.findById(appointmentId)
      .populate('patient', 'name email');
    
    if (!appointment) throw new Error('Appointment not found');
    if (appointment.doctor.toString() !== doctor._id.toString()) throw new Error('Unauthorized');

    appointment.status = 'CANCELLED';
    await appointment.save();

    // Create announcement
    await Announcement.create({
      hospital: appointment.hospital,
      doctor: doctor._id,
      createdBy: userId,
      creatorRole: 'DOCTOR',
      type: 'CANCELLATION',
      message: `Appointment cancelled by doctor. Reason: ${reason}`,
      priority: 'HIGH',
      affectedAppointments: [appointmentId]
    });

    // Notify patient
    const patient = await User.findById(appointment.patient);
    if (patient) {
      await EmailService.sendEmail(
        patient.email,
        'Appointment Cancelled by Doctor',
        'patient_appointment_cancelled.html',
        { appointment, reason, message: 'Your appointment has been cancelled by the doctor. Please book a new appointment if needed.' }
      );
    }

    return appointment;
  }

  async rescheduleAppointment(userId, appointmentId, newScheduledAt, reason) {
    const Announcement = require('../models/Announcement');
    const EmailService = require('./emailService');
    
    const doctor = await Doctor.findOne({ user: userId });
    if (!doctor) throw new Error('Doctor profile not found');

    const appointment = await Appointment.findById(appointmentId)
      .populate('patient', 'name email');
    
    if (!appointment) throw new Error('Appointment not found');
    if (appointment.doctor.toString() !== doctor._id.toString()) throw new Error('Unauthorized');

    const originalDate = appointment.scheduledAt;
    appointment.scheduledAt = new Date(newScheduledAt);
    appointment.status = 'SCHEDULED';
    appointment.queueStatus = 'WAITING';
    await appointment.save();

    // Create announcement
    await Announcement.create({
      hospital: appointment.hospital,
      doctor: doctor._id,
      createdBy: userId,
      creatorRole: 'DOCTOR',
      type: 'RESCHEDULE',
      message: `Appointment rescheduled by doctor. Reason: ${reason}`,
      priority: 'HIGH',
      affectedAppointments: [appointmentId],
      originalDate,
      newDate: new Date(newScheduledAt)
    });

    // Notify patient
    const patient = await User.findById(appointment.patient);
    if (patient) {
      await EmailService.sendEmail(
        patient.email,
        'Appointment Rescheduled by Doctor',
        'patient_appointment_rescheduled.html',
        { 
          appointment, 
          originalDate, 
          newDate: newScheduledAt,
          reason, 
          message: 'Your appointment has been rescheduled by the doctor. No action required from your end.' 
        }
      );
    }

    return appointment;
  }

  async makeAnnouncement(userId, { message, priority, affectedDate }) {
    const Announcement = require('../models/Announcement');
    const EmailService = require('./emailService');
    
    const doctor = await Doctor.findOne({ user: userId });
    if (!doctor) throw new Error('Doctor profile not found');

    // Get affected appointments
    let affectedAppointments = [];
    if (affectedDate) {
      const startOfDay = new Date(affectedDate);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(affectedDate);
      endOfDay.setHours(23, 59, 59, 999);

      const appointments = await Appointment.find({
        doctor: doctor._id,
        scheduledAt: { $gte: startOfDay, $lte: endOfDay },
        status: { $in: ['SCHEDULED', 'CONFIRMED'] }
      });

      affectedAppointments = appointments.map(a => a._id);

      // Notify affected patients
      for (const appointment of appointments) {
        const patient = await User.findById(appointment.patient);
        if (patient) {
          await EmailService.sendEmail(
            patient.email,
            'Important Announcement from Doctor',
            'patient_appointment_rescheduled.html',
            { appointment, message, priority }
          );
        }
      }
    }

    const announcement = await Announcement.create({
      hospital: doctor.hospitals.find(h => h.status === 'APPROVED').hospital,
      doctor: doctor._id,
      createdBy: userId,
      creatorRole: 'DOCTOR',
      type: 'GENERAL',
      message,
      priority: priority || 'MEDIUM',
      affectedAppointments,
      expiresAt: affectedDate ? new Date(new Date(affectedDate).getTime() + 24 * 60 * 60 * 1000) : undefined
    });

    return announcement;
  }
}

module.exports = new DoctorService();
