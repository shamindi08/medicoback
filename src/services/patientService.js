const Doctor = require('../models/Doctor');
const Appointment = require('../models/Appointment');
const LabTest = require('../models/LabTest');
const Medicine = require('../models/Medicine');
const PharmacyStock = require('../models/PharmacyStock');
const Pharmacy = require('../models/Pharmacy');
const User = require('../models/User');
const EmailService = require('./emailService');

class PatientService {
  async searchDoctors({ specialty, hospital, name }) {
    const query = {};
    if (specialty) query.specialty = new RegExp(specialty, 'i');
    
    if (name) {
      const users = await User.find({ name: new RegExp(name, 'i'), role: 'DOCTOR' });
      const userIds = users.map(u => u._id);
      query.user = { $in: userIds };
    }
    
    let doctors = await Doctor.find(query)
      .populate('user')
      .populate('hospitals.hospital', 'name contact location');
    
    // If hospital filter is provided, filter doctors who have that hospital approved
    if (hospital) {
      doctors = doctors.filter(doc => 
        doc.hospitals.some(h => 
          h.hospital._id.toString() === hospital && h.status === 'APPROVED'
        )
      );
    }
    
    // Return doctors with their availability and approved hospitals
    return doctors.map(doc => ({
      _id: doc._id,
      user: doc.user,
      specialty: doc.specialty,
      bio: doc.bio,
      availability: doc.availability,
      rating: doc.rating,
      hospitals: doc.hospitals.filter(h => h.status === 'APPROVED'),
      avgConsultationMinutes: doc.avgConsultationMinutes
    }));
  }

  async getDoctorAvailability(doctorId) {
    const doctor = await Doctor.findById(doctorId)
      .populate('user', 'name email')
      .populate('hospitals.hospital', 'name contact location address');
    
    if (!doctor) throw new Error('Doctor not found');
    
    // Return doctor details with availability and all approved hospitals
    return {
      _id: doctor._id,
      user: doctor.user,
      specialty: doctor.specialty,
      bio: doctor.bio,
      availability: doctor.availability,
      rating: doctor.rating,
      avgConsultationMinutes: doctor.avgConsultationMinutes,
      hospitals: doctor.hospitals
        .filter(h => h.status === 'APPROVED')
        .map(h => ({
          hospitalId: h.hospital._id,
          hospitalName: h.hospital.name,
          contact: h.hospital.contact,
          location: h.hospital.location,
          address: h.hospital.address,
          joinedAt: h.joinedAt
        }))
    };
  }

  async listAppointments(patientId) {
    const MLService = require('./mlService');
    
    const appointments = await Appointment.find({ patient: patientId })
      .populate({
        path: 'doctor',
        populate: { path: 'user', select: 'name email' }
      })
      .populate('hospital')
      .sort({ scheduledAt: 1 });

    // Get ML predictions for upcoming appointments and auto-complete past ones
    const now = new Date();
    for (const appointment of appointments) {
      // Auto-complete appointments that are past their consultation time
      if ((appointment.status === 'SCHEDULED' || appointment.status === 'CONFIRMED') && 
          appointment.consultationEndedAt) {
        // If consultation has ended, mark as completed
        appointment.status = 'COMPLETED';
        await appointment.save();
      } else if ((appointment.status === 'SCHEDULED' || appointment.status === 'CONFIRMED') && 
                 appointment.scheduledAt < now) {
        // If appointment time passed and no consultation data, check if it's more than 2 hours past
        const hoursPast = (now - appointment.scheduledAt) / (1000 * 60 * 60);
        if (hoursPast > 2) {
          // Mark as completed if more than 2 hours past scheduled time
          appointment.status = 'COMPLETED';
          await appointment.save();
        }
      }
      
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
              console.error('Failed to update prediction:', error.message);
            }
          }
        }
      }
    }

    return appointments;
  }

  async bookAppointment(patientId, { doctor, hospital, scheduledAt, notes }) {
    const MLService = require('./mlService');
    
    // Get appointment date
    const appointmentDate = new Date(scheduledAt);
    
    // Count existing appointments for that doctor on that day to determine position
    const startOfDay = new Date(appointmentDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(appointmentDate);
    endOfDay.setHours(23, 59, 59, 999);
    
    // Check if patient already has an appointment with this doctor on this day
    const existingPatientAppointment = await Appointment.findOne({
      patient: patientId,
      doctor,
      scheduledAt: { $gte: startOfDay, $lte: endOfDay },
      status: { $in: ['SCHEDULED', 'CONFIRMED'] }
    });
    
    if (existingPatientAppointment) {
      throw new Error('You already have an appointment with this doctor on this date. Please choose a different date.');
    }
    
    const existingCount = await Appointment.countDocuments({
      doctor,
      scheduledAt: { $gte: startOfDay, $lte: endOfDay },
      status: { $in: ['SCHEDULED', 'CONFIRMED'] }
    });
    
    // Get doctor's schedule for this day to check appointment limits
    const doctorDoc = await Doctor.findById(doctor);
    if (!doctorDoc) {
      throw new Error('Doctor not found');
    }
    
    // Validate doctor is approved for this hospital
    const hospitalApproval = doctorDoc.hospitals.find(
      h => h.hospital.toString() === hospital && h.status === 'APPROVED'
    );
    if (!hospitalApproval) {
      throw new Error('Doctor is not affiliated with this hospital');
    }
    
    // Check if doctor has a schedule set for this day
    const scheduleDate = new Date(appointmentDate);
    scheduleDate.setHours(0, 0, 0, 0);
    
    const daySchedule = doctorDoc.dailySchedule.find(
      s => s.date.getTime() === scheduleDate.getTime()
    );
    
    // If schedule exists, check if max appointments reached
    if (daySchedule && daySchedule.maxAppointments > 0) {
      if (existingCount >= daySchedule.maxAppointments) {
        throw new Error(`This doctor's appointment slots are fully booked for this date. Maximum ${daySchedule.maxAppointments} appointments allowed.`);
      }
    } else {
      // If no schedule set yet, calculate default max based on availability
      const dayOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][appointmentDate.getDay()];
      const dayAvailability = doctorDoc.availability.find(a => a.day === dayOfWeek);
      
      if (!dayAvailability) {
        throw new Error(`Doctor is not available on ${dayOfWeek}`);
      }
      
      // Calculate default max appointments from availability hours
      const [startHour, startMin] = dayAvailability.from.split(':').map(Number);
      const [endHour, endMin] = dayAvailability.to.split(':').map(Number);
      const totalMinutes = (endHour * 60 + endMin) - (startHour * 60 + startMin);
      const defaultMaxAppointments = Math.floor(totalMinutes / doctorDoc.avgConsultationMinutes);
      
      if (existingCount >= defaultMaxAppointments) {
        throw new Error(`This doctor's appointment slots are fully booked for this date. Maximum ${defaultMaxAppointments} appointments allowed based on available hours.`);
      }
    }
    
    const position = existingCount + 1;
    
    // Determine the base scheduled time for all appointments on this day
    // All appointments should use the same scheduledAt (doctor's start time)
    let baseScheduledTime;
    if (existingCount > 0) {
      // Use the scheduledAt from the first existing appointment
      const firstAppointment = await Appointment.findOne({
        doctor,
        scheduledAt: { $gte: startOfDay, $lte: endOfDay },
        status: { $in: ['SCHEDULED', 'CONFIRMED'] }
      }).sort({ position: 1 });
      baseScheduledTime = firstAppointment ? new Date(firstAppointment.scheduledAt) : new Date(scheduledAt);
    } else {
      // First appointment - use the provided scheduledAt
      baseScheduledTime = new Date(scheduledAt);
    }
    
    // Get ML prediction for future appointment
    let prediction = null;
    try {
      prediction = await MLService.predictFutureAppointment({
        doctorId: doctor,
        appointmentDate: baseScheduledTime,
        appointmentNumber: position
      });
    } catch (error) {
      console.error('ML prediction failed:', error.message);
      // Continue without prediction - will use defaults
    }
    
    // Calculate predictedStartTime (when patient will actually be seen)
    // This is different from scheduledAt (doctor's schedule start time)
    let predictedStart;
    let estimatedWaitMinutes;
    
    if (position === 1) {
      // First patient starts at doctor's scheduled time
      predictedStart = baseScheduledTime;
      estimatedWaitMinutes = 0;
    } else {
      // Later patients: calculate from base time + accumulated consultation time
      estimatedWaitMinutes = (position - 1) * doctorDoc.avgConsultationMinutes;
      predictedStart = new Date(baseScheduledTime.getTime() + estimatedWaitMinutes * 60000);
    }
    
    // Create appointment with prediction data
    const appointment = await Appointment.create({
      patient: patientId,
      doctor,
      hospital,
      scheduledAt: baseScheduledTime, // All appointments use same base time
      notes,
      status: 'SCHEDULED',
      position,
      predictedStartTime: prediction?.predictedStartTime || predictedStart,
      predictedWaitMinutes: estimatedWaitMinutes,
      predictedDuration: prediction?.estimatedDuration || doctorDoc.avgConsultationMinutes,
      predictionConfidence: prediction?.confidence || 0.5,
      predictionUpdatedAt: new Date()
    });

    const patient = await User.findById(patientId);
    const doctorData = await Doctor.findById(doctor).populate('user');

    await EmailService.sendEmail(patient.email, 'Appointment Booked', 'patient_appointment_booked.html', { appointment });
    if (doctorData && doctorData.user) {
      await EmailService.sendEmail(doctorData.user.email, 'New Appointment', 'doctor_appointment_assigned.html', { appointment });
    }

    return appointment;
  }

  async rescheduleAppointment(appointmentId, { scheduledAt }) {
    const appointment = await Appointment.findByIdAndUpdate(appointmentId, { scheduledAt }, { new: true })
      .populate('patient doctor');

    const patientUser = await User.findById(appointment.patient);
    const doctorDoc = await Doctor.findById(appointment.doctor).populate('user');

    await EmailService.sendEmail(patientUser.email, 'Appointment Rescheduled', 'patient_appointment_rescheduled.html', { appointment });
    if (doctorDoc && doctorDoc.user) {
      await EmailService.sendEmail(doctorDoc.user.email, 'Appointment Rescheduled', 'doctor_appointment_rescheduled.html', { appointment });
    }

    return appointment;
  }

  async cancelAppointment(appointmentId, patientId) {
    const appointment = await Appointment.findById(appointmentId).populate({
      path: 'doctor',
      populate: { path: 'user', select: 'name email' }
    });
    if (!appointment) throw new Error('Appointment not found');
    if (appointment.patient.toString() !== patientId.toString()) throw new Error('Unauthorized');

    const cancelledPosition = appointment.position;
    const doctorId = appointment.doctor._id;
    const appointmentDate = new Date(appointment.scheduledAt);
    
    appointment.status = 'CANCELLED';
    await appointment.save();

    // Update queue positions for remaining appointments
    const startOfDay = new Date(appointmentDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(appointmentDate);
    endOfDay.setHours(23, 59, 59, 999);

    // Find all appointments after the cancelled one
    const remainingAppointments = await Appointment.find({
      doctor: doctorId,
      scheduledAt: { $gte: startOfDay, $lte: endOfDay },
      status: { $in: ['SCHEDULED', 'CONFIRMED'] },
      position: { $gt: cancelledPosition }
    }).sort({ position: 1 });

    // Shift positions down and recalculate predicted start times
    const doctorDoc = await Doctor.findById(doctorId);
    const baseStartTime = new Date(appointment.scheduledAt);

    for (const appt of remainingAppointments) {
      const newPosition = appt.position - 1;
      const waitMinutes = (newPosition - 1) * doctorDoc.avgConsultationMinutes;
      const newPredictedStart = new Date(baseStartTime.getTime() + waitMinutes * 60000);

      await Appointment.findByIdAndUpdate(appt._id, {
        position: newPosition,
        predictedStartTime: newPredictedStart,
        predictedWaitMinutes: waitMinutes,
        predictionUpdatedAt: new Date()
      });
    }

    const patient = await User.findById(patientId);
    const doctorData = await Doctor.findById(doctorId).populate('user');

    await EmailService.sendEmail(patient.email, 'Appointment Cancelled', 'patient_appointment_cancelled.html', { appointment });
    if (doctorData && doctorData.user) {
      await EmailService.sendEmail(doctorData.user.email, 'Appointment Cancelled', 'doctor_appointment_cancelled.html', { appointment });
    }
  }

  async confirmAttendance(appointmentId, patientId) {
    const appointment = await Appointment.findById(appointmentId);
    if (!appointment) throw new Error('Appointment not found');
    if (appointment.patient.toString() !== patientId.toString()) throw new Error('Unauthorized');

    appointment.status = 'CONFIRMED';
    await appointment.save();

    const patient = await User.findById(patientId);
    await EmailService.sendEmail(patient.email, 'Attendance Confirmed', 'patient_attendance_confirmed.html', { appointment });
  }

  async bookLabTest(patientId, { doctor, hospital, tests, scheduledAt }) {
    const labTest = await LabTest.create({
      patient: patientId,
      doctor,
      hospital,
      tests,
      scheduledAt,
      status: 'REQUESTED'
    });

    const patient = await User.findById(patientId);
    await EmailService.sendEmail(patient.email, 'Lab Test Booked', 'patient_lab_test_booked.html', { labTest });

    return labTest;
  }

  async listLabTests(patientId) {
    return await LabTest.find({ patient: patientId })
      .populate({
        path: 'doctor',
        populate: { path: 'user', select: 'name email' }
      })
      .populate('hospital');
  }

  async cancelLabTest(labTestId, patientId) {
    const labTest = await LabTest.findById(labTestId);
    if (!labTest) throw new Error('Lab test not found');
    if (labTest.patient.toString() !== patientId.toString()) throw new Error('Unauthorized');

    labTest.status = 'CANCELLED';
    await labTest.save();
  }

  async deleteAppointment(patientId, appointmentId) {
    const appointment = await Appointment.findById(appointmentId);
    if (!appointment) throw new Error('Appointment not found');
    if (appointment.patient.toString() !== patientId.toString()) throw new Error('Unauthorized');

    // Only allow deletion of cancelled or completed appointments
    if (appointment.status !== 'CANCELLED' && appointment.status !== 'COMPLETED') {
      throw new Error('Only cancelled or completed appointments can be deleted');
    }

    await Appointment.findByIdAndDelete(appointmentId);
    return { message: 'Appointment deleted successfully' };
  }

  async searchMedicines({ name, medicineName }) {
    const query = {};
    if (name || medicineName) query.name = new RegExp(name || medicineName, 'i');
    const medicines = await Medicine.find(query);
    return medicines;
  }

  async findPharmaciesNear({ lat, lng, medicineName, maxDistance = 10000 }) {
    let medicineIds = [];
    if (medicineName) {
      const medicines = await Medicine.find({ name: new RegExp(medicineName, 'i') });
      medicineIds = medicines.map(m => m._id);
    }

    const stockQuery = medicineIds.length > 0 ? { medicine: { $in: medicineIds }, quantity: { $gt: 0 } } : { quantity: { $gt: 0 } };
    const stocks = await PharmacyStock.find(stockQuery).populate('pharmacy medicine');

    const pharmacyIds = [...new Set(stocks.map(s => s.pharmacy._id.toString()))];

    const pharmacies = await Pharmacy.find({
      _id: { $in: pharmacyIds },
      location: {
        $near: {
          $geometry: { type: 'Point', coordinates: [parseFloat(lng), parseFloat(lat)] },
          $maxDistance: maxDistance
        }
      }
    }).populate('owner');

    return pharmacies.map(p => {
      const stocksForPharmacy = stocks.filter(s => s.pharmacy._id.toString() === p._id.toString());
      return { ...p.toObject(), stocks: stocksForPharmacy };
    });
  }

  async getAppointmentDetails(appointmentId) {
    const MLService = require('./mlService');
    
    const appointment = await Appointment.findById(appointmentId)
      .populate({
        path: 'doctor',
        populate: { path: 'user', select: 'name email phone' }
      })
      .populate('hospital')
      .populate('patient');

    if (!appointment) {
      throw new Error('Appointment not found');
    }

    // Get real-time prediction
    let prediction = null;
    let doctorStats = null;
    const now = new Date();
    
    if ((appointment.status === 'SCHEDULED' || appointment.status === 'CONFIRMED') && appointment.scheduledAt > now) {
      try {
        // Get current queue state
        const startOfDay = new Date(appointment.scheduledAt);
        startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = new Date(appointment.scheduledAt);
        endOfDay.setHours(23, 59, 59, 999);
        
        const todayAppointments = await Appointment.find({
          doctor: appointment.doctor._id,
          scheduledAt: { $gte: startOfDay, $lte: endOfDay },
          status: { $in: ['SCHEDULED', 'CONFIRMED'] }
        }).sort({ position: 1 });

        // Find current patient
        let currentPatientNumber = 1;
        for (const appt of todayAppointments) {
          if (appt.actualStartTime && appt.actualStartTime >= startOfDay) {
            currentPatientNumber = appt.position;
            break;
          }
        }

        prediction = await MLService.predictConsultationTime({
          doctorId: appointment.doctor._id,
          appointmentDate: appointment.scheduledAt,
          patientNumberInQueue: appointment.position,
          currentQueueState: {
            currentPatientNumber,
            currentTime: now,
            delayMinutes: null,
            forceUpdate: false
          }
        });

        // Get doctor statistics
        doctorStats = await MLService.getDoctorStatistics(appointment.doctor._id.toString());

      } catch (error) {
        console.error('Failed to get prediction:', error.message);
      }
    }

    // Calculate delay information
    const scheduledTime = appointment.scheduledAt.getTime();
    const predictedTime = prediction?.predictedStartTime.getTime() || scheduledTime;
    const delayMinutes = Math.max(0, Math.round((predictedTime - scheduledTime) / (1000 * 60)));
    const isDelayed = delayMinutes > 5;

    return {
      ...appointment.toObject(),
      prediction: prediction ? {
        predictedStartTime: prediction.predictedStartTime,
        predictedWaitMinutes: prediction.predictedWaitMinutes,
        estimatedDuration: prediction.estimatedDuration,
        confidence: prediction.confidence,
        queuePosition: prediction.queuePosition,
        patientsAhead: prediction.patientsAhead
      } : null,
      delayInfo: {
        isDelayed,
        delayMinutes,
        originalTime: appointment.scheduledAt,
        newEstimatedTime: prediction?.predictedStartTime || appointment.scheduledAt
      },
      doctorStats: doctorStats ? {
        averageDuration: doctorStats.averageDuration,
        averageDelay: doctorStats.averageDelay,
        consultationCount: doctorStats.consultationCount
      } : null
    };
  }

  async completeAppointment(appointmentId, actualEndTime) {
    const MLService = require('./mlService');
    
    const appointment = await Appointment.findById(appointmentId);
    if (!appointment) throw new Error('Appointment not found');

    const actualStart = appointment.actualStartTime || new Date();
    const actualEnd = actualEndTime ? new Date(actualEndTime) : new Date();
    const actualDuration = Math.round((actualEnd - actualStart) / (1000 * 60));
    
    // Calculate if was delayed
    const scheduledTime = appointment.scheduledAt.getTime();
    const actualStartTime = actualStart.getTime();
    const wasDelayed = actualStartTime > scheduledTime + (5 * 60 * 1000);

    // Update appointment
    appointment.status = 'COMPLETED';
    appointment.actualStartTime = actualStart;
    appointment.actualEndTime = actualEnd;
    appointment.actualDuration = actualDuration;
    appointment.wasDelayed = wasDelayed;
    await appointment.save();

    // Log to ML backend for training
    try {
      await MLService.logActualConsultationData({
        appointmentId: appointment._id,
        doctorId: appointment.doctor,
        date: appointment.scheduledAt,
        queuePosition: appointment.position,
        scheduledTime: appointment.scheduledAt,
        actualStartTime: actualStart,
        actualEndTime: actualEnd,
        actualDuration,
        patientType: 'REGULAR',
        wasDelayed,
        dayOfWeek: appointment.scheduledAt.getDay()
      });
    } catch (error) {
      console.error('Failed to log to ML backend:', error.message);
    }

    return appointment;
  }

  async getAppointmentPrediction({ doctorId, appointmentDate, queueNumber }) {
    const MLService = require('./mlService');
    
    // Parse date
    const date = new Date(appointmentDate);
    const position = parseInt(queueNumber);
    
    if (isNaN(position) || position < 1) {
      throw new Error('Invalid queue number');
    }
    
    // Get doctor info for avg consultation time
    const doctor = await Doctor.findById(doctorId);
    if (!doctor) {
      throw new Error('Doctor not found');
    }
    
    // Count existing appointments on this date to estimate actual queue position
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);
    
    const existingCount = await Appointment.countDocuments({
      doctor: doctorId,
      scheduledAt: { $gte: startOfDay, $lte: endOfDay },
      status: { $in: ['SCHEDULED', 'CONFIRMED'] }
    });
    
    // Get the first appointment's scheduled time (doctor's start time for that day)
    const firstAppointment = await Appointment.findOne({
      doctor: doctorId,
      scheduledAt: { $gte: startOfDay, $lte: endOfDay },
      status: { $in: ['SCHEDULED', 'CONFIRMED'] }
    }).sort({ position: 1 });
    
    // Determine the base start time
    let baseStartTime;
    if (firstAppointment) {
      // Use existing first appointment's scheduled time
      baseStartTime = new Date(firstAppointment.scheduledAt);
    } else {
      // No appointments yet - use the date with doctor's schedule time
      const dayOfWeek = date.toLocaleDateString('en-US', { weekday: 'long' });
      const dayAvailability = doctor.availability.find(a => a.day === dayOfWeek);
      
      if (!dayAvailability) {
        throw new Error(`Doctor is not available on ${dayOfWeek}`);
      }
      
      const [startHour, startMin] = dayAvailability.from.split(':').map(Number);
      baseStartTime = new Date(date);
      baseStartTime.setHours(startHour, startMin, 0, 0);
    }
    
    // Calculate prediction based on position
    const actualPosition = existingCount + 1;
    let predictedStartTime;
    let predictedWaitMinutes;
    
    if (actualPosition === 1) {
      // First patient - starts at doctor's scheduled time
      predictedStartTime = baseStartTime;
      predictedWaitMinutes = 0;
    } else {
      // Calculate wait time based on queue position
      predictedWaitMinutes = (actualPosition - 1) * doctor.avgConsultationMinutes;
      predictedStartTime = new Date(baseStartTime.getTime() + predictedWaitMinutes * 60000);
    }
    
    return {
      doctorId,
      appointmentDate: date,
      queueNumber: actualPosition,
      prediction: {
        predictedStartTime: predictedStartTime,
        predictedWaitMinutes: predictedWaitMinutes,
        estimatedDuration: doctor.avgConsultationMinutes,
        confidence: 0.85,
        lastUpdated: new Date(),
        queuePosition: actualPosition,
        patientsAhead: actualPosition - 1
      }
    };
  }
}

module.exports = new PatientService();
