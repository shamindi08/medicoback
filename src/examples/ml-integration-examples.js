/**
 * ML Service Integration Examples
 * 
 * This file contains example code snippets for integrating
 * the ML backend with your Express application.
 */

const axios = require('axios');

// ============================================
// Configuration
// ============================================

const ML_BACKEND_URL = process.env.ML_BACKEND_URL || 'http://localhost:8001';
const EXPRESS_BACKEND_URL = process.env.EXPRESS_BACKEND_URL || 'http://localhost:5000';

// ============================================
// Example 1: Book Appointment with Prediction
// ============================================

async function bookAppointmentWithPrediction(appointmentData) {
  try {
    // 1. Create appointment in database
    const appointment = await Appointment.create({
      patient: appointmentData.patientId,
      doctor: appointmentData.doctorId,
      hospital: appointmentData.hospitalId,
      scheduledAt: appointmentData.scheduledAt,
      position: appointmentData.position,
      status: 'SCHEDULED'
    });

    // 2. Get prediction from ML backend
    const prediction = await axios.post(`${ML_BACKEND_URL}/api/predict-future-date`, {
      doctorId: appointmentData.doctorId,
      appointmentDate: appointmentData.scheduledAt,
      appointmentNumber: appointmentData.position,
      expectedPatientsCount: appointmentData.expectedPatientsCount
    });

    // 3. Update appointment with prediction
    appointment.predictedStartTime = prediction.data.predictedStartTime;
    appointment.predictedWaitMinutes = prediction.data.estimatedWaitMinutes;
    appointment.predictedDuration = prediction.data.estimatedDuration;
    appointment.predictionConfidence = prediction.data.confidence;
    appointment.predictionUpdatedAt = new Date();
    await appointment.save();

    // 4. Send confirmation email with predicted time
    await sendEmail(appointmentData.patientEmail, {
      subject: 'Appointment Confirmed',
      predictedTime: appointment.predictedStartTime,
      waitMinutes: appointment.predictedWaitMinutes
    });

    return appointment;

  } catch (error) {
    console.error('Error booking appointment:', error);
    
    // Fallback: create appointment without ML prediction
    const appointment = await Appointment.create({
      ...appointmentData,
      predictedWaitMinutes: (appointmentData.position - 1) * 5,
      predictedDuration: 5,
      predictionConfidence: 0.5
    });
    
    return appointment;
  }
}

// ============================================
// Example 2: Staff Updates Current Patient
// ============================================

async function updateCurrentPatient(doctorId, currentPatientNumber, delayMinutes = 0) {
  try {
    // 1. Get all remaining appointments for today
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const appointments = await Appointment.find({
      doctor: doctorId,
      scheduledAt: { $gte: today, $lt: tomorrow },
      status: { $in: ['SCHEDULED', 'CONFIRMED'] },
      position: { $gte: currentPatientNumber }
    }).sort({ position: 1 });

    if (appointments.length === 0) {
      return { message: 'No remaining appointments' };
    }

    // 2. Call ML backend to recalculate queue
    const response = await axios.post(`${ML_BACKEND_URL}/api/recalculate-queue`, {
      doctorId,
      date: today,
      currentQueueState: {
        currentPatientNumber,
        currentTime: new Date(),
        delayMinutes,
        forceUpdate: true
      },
      remainingAppointments: appointments.map(a => ({
        appointmentId: a._id.toString(),
        position: a.position
      }))
    });

    // 3. Update all appointments with new predictions
    const predictions = response.data.predictions;
    
    for (let i = 0; i < appointments.length; i++) {
      const appointment = appointments[i];
      const prediction = predictions[i];
      
      if (prediction) {
        appointment.predictedStartTime = prediction.predictedStartTime;
        appointment.predictedWaitMinutes = prediction.predictedWaitMinutes;
        appointment.predictedDuration = prediction.estimatedDuration;
        appointment.predictionConfidence = prediction.confidence;
        appointment.predictionUpdatedAt = new Date();
        await appointment.save();
        
        // Optional: Send push notification to patient
        await sendPushNotification(appointment.patient, {
          title: 'Your wait time has been updated',
          body: `Expected wait time: ${prediction.predictedWaitMinutes} minutes`,
          data: {
            appointmentId: appointment._id.toString(),
            predictedStartTime: prediction.predictedStartTime
          }
        });
      }
    }

    return {
      message: 'Queue updated successfully',
      updatedCount: appointments.length,
      predictions
    };

  } catch (error) {
    console.error('Error updating queue:', error);
    throw error;
  }
}

// ============================================
// Example 3: Complete Appointment & Log Data
// ============================================

async function completeAppointment(appointmentId, actualStartTime, actualEndTime) {
  try {
    // 1. Get appointment
    const appointment = await Appointment.findById(appointmentId);
    if (!appointment) {
      throw new Error('Appointment not found');
    }

    // 2. Calculate actual duration
    const start = new Date(actualStartTime);
    const end = new Date(actualEndTime);
    const durationMinutes = Math.round((end - start) / 60000);
    const wasDelayed = start > appointment.scheduledAt;

    // 3. Update appointment
    appointment.status = 'COMPLETED';
    appointment.actualStartTime = start;
    appointment.actualEndTime = end;
    appointment.actualDuration = durationMinutes;
    appointment.wasDelayed = wasDelayed;
    await appointment.save();

    // 4. Log to ML backend (non-blocking)
    axios.post(`${ML_BACKEND_URL}/api/update-actual-data`, {
      appointmentId: appointment._id.toString(),
      doctorId: appointment.doctor.toString(),
      date: appointment.scheduledAt,
      queuePosition: appointment.position,
      scheduledTime: appointment.scheduledAt,
      actualStartTime: start,
      actualEndTime: end,
      actualDuration: durationMinutes,
      patientType: 'REGULAR',
      wasDelayed,
      dayOfWeek: start.getDay()
    }).catch(err => {
      console.error('Failed to log to ML backend:', err.message);
      // Don't throw - logging failures shouldn't break the flow
    });

    return appointment;

  } catch (error) {
    console.error('Error completing appointment:', error);
    throw error;
  }
}

// ============================================
// Example 4: Get Real-Time Prediction
// ============================================

async function getRealtimePrediction(doctorId, appointmentDate, queuePosition) {
  try {
    // 1. Check if appointment is today
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const apptDate = new Date(appointmentDate);
    apptDate.setHours(0, 0, 0, 0);
    const isToday = today.getTime() === apptDate.getTime();

    let currentQueueState = null;

    // 2. If today, get current queue state
    if (isToday) {
      const firstIncomplete = await Appointment.findOne({
        doctor: doctorId,
        scheduledAt: {
          $gte: today,
          $lt: new Date(today.getTime() + 86400000) // +24 hours
        },
        status: { $in: ['SCHEDULED', 'CONFIRMED'] }
      }).sort({ position: 1 });

      if (firstIncomplete) {
        currentQueueState = {
          currentPatientNumber: firstIncomplete.position,
          currentTime: new Date(),
          delayMinutes: 0,
          forceUpdate: false
        };
      }
    }

    // 3. Get prediction from ML backend
    const response = await axios.post(`${ML_BACKEND_URL}/api/predict-time`, {
      doctorId,
      appointmentDate,
      patientNumberInQueue: queuePosition,
      currentQueueState
    });

    return response.data;

  } catch (error) {
    console.error('Error getting prediction:', error);
    
    // Fallback calculation
    const waitMinutes = (queuePosition - 1) * 5;
    const predictedStart = new Date(new Date(appointmentDate).getTime() + waitMinutes * 60000);
    
    return {
      predictedStartTime: predictedStart,
      predictedWaitMinutes: waitMinutes,
      estimatedDuration: 5,
      confidence: 0.5,
      fallback: true
    };
  }
}

// ============================================
// Example 5: Get Doctor Statistics
// ============================================

async function getDoctorStats(doctorId) {
  try {
    const response = await axios.get(`${ML_BACKEND_URL}/api/doctor-stats/${doctorId}`);
    
    return {
      doctorId,
      averageDuration: response.data.averageDuration,
      averageDelay: response.data.averageDelay,
      consultationCount: response.data.consultationCount,
      dayPatterns: response.data.dayPatterns
    };

  } catch (error) {
    console.error('Error fetching doctor stats:', error);
    
    // Return defaults
    return {
      doctorId,
      averageDuration: 5.0,
      averageDelay: 0,
      consultationCount: 0,
      dayPatterns: {}
    };
  }
}

// ============================================
// Example 6: Batch Update Appointments
// ============================================

async function batchUpdateAppointments(doctorId, date) {
  try {
    // 1. Get all appointments for the date
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    const appointments = await Appointment.find({
      doctor: doctorId,
      scheduledAt: { $gte: startOfDay, $lte: endOfDay },
      status: { $in: ['SCHEDULED', 'CONFIRMED'] }
    }).sort({ position: 1 });

    // 2. Get predictions for all appointments
    const predictions = await Promise.all(
      appointments.map(async (appt) => {
        try {
          const pred = await axios.post(`${ML_BACKEND_URL}/api/predict-future-date`, {
            doctorId,
            appointmentDate: appt.scheduledAt,
            appointmentNumber: appt.position
          });
          return { appointmentId: appt._id, prediction: pred.data };
        } catch (error) {
          console.error(`Failed to get prediction for appointment ${appt._id}`);
          return null;
        }
      })
    );

    // 3. Update all appointments
    let updatedCount = 0;
    for (const item of predictions) {
      if (item && item.prediction) {
        await Appointment.findByIdAndUpdate(item.appointmentId, {
          predictedStartTime: item.prediction.predictedStartTime,
          predictedWaitMinutes: item.prediction.estimatedWaitMinutes,
          predictedDuration: item.prediction.estimatedDuration,
          predictionConfidence: item.prediction.confidence,
          predictionUpdatedAt: new Date()
        });
        updatedCount++;
      }
    }

    return {
      message: 'Batch update completed',
      total: appointments.length,
      updated: updatedCount
    };

  } catch (error) {
    console.error('Error in batch update:', error);
    throw error;
  }
}

// ============================================
// Example 7: Monitor ML Backend Health
// ============================================

async function checkMLBackendHealth() {
  try {
    const response = await axios.get(`${ML_BACKEND_URL}/api/health`, {
      timeout: 5000
    });
    
    return {
      status: 'healthy',
      mlBackend: response.data,
      timestamp: new Date()
    };

  } catch (error) {
    console.error('ML Backend health check failed:', error.message);
    
    return {
      status: 'unhealthy',
      error: error.message,
      timestamp: new Date()
    };
  }
}

// ============================================
// Example 8: Retry Logic for ML Requests
// ============================================

async function makeMLRequestWithRetry(endpoint, data, maxRetries = 3) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      console.log(`[Attempt ${attempt}/${maxRetries}] Calling ${endpoint}`);
      
      const response = await axios.post(`${ML_BACKEND_URL}${endpoint}`, data, {
        timeout: 10000,
        headers: { 'Content-Type': 'application/json' }
      });
      
      console.log(`[Success] ${endpoint}`);
      return response.data;

    } catch (error) {
      console.error(`[Attempt ${attempt} failed] ${error.message}`);
      
      if (attempt === maxRetries) {
        throw new Error(`All ${maxRetries} attempts failed for ${endpoint}`);
      }
      
      // Exponential backoff: wait 1s, 2s, 4s
      const waitTime = Math.pow(2, attempt - 1) * 1000;
      await new Promise(resolve => setTimeout(resolve, waitTime));
    }
  }
}

// ============================================
// Export functions
// ============================================

module.exports = {
  bookAppointmentWithPrediction,
  updateCurrentPatient,
  completeAppointment,
  getRealtimePrediction,
  getDoctorStats,
  batchUpdateAppointments,
  checkMLBackendHealth,
  makeMLRequestWithRetry
};

// ============================================
// Usage Examples
// ============================================

/*

// 1. Book an appointment
const appointment = await bookAppointmentWithPrediction({
  patientId: '507f1f77bcf86cd799439011',
  doctorId: '507f1f77bcf86cd799439012',
  hospitalId: '507f1f77bcf86cd799439013',
  scheduledAt: new Date('2025-11-25T09:00:00'),
  position: 3,
  patientEmail: 'patient@email.com',
  expectedPatientsCount: 10
});

// 2. Update queue when staff changes current patient
const result = await updateCurrentPatient(
  '507f1f77bcf86cd799439012', // doctorId
  3, // current patient number
  10 // delay in minutes
);

// 3. Complete an appointment
const completed = await completeAppointment(
  '507f1f77bcf86cd799439015', // appointmentId
  '2025-11-22T09:15:00', // actual start
  '2025-11-22T09:20:00'  // actual end
);

// 4. Get real-time prediction
const prediction = await getRealtimePrediction(
  '507f1f77bcf86cd799439012', // doctorId
  '2025-11-22T09:00:00', // appointment date
  5 // queue position
);

// 5. Get doctor statistics
const stats = await getDoctorStats('507f1f77bcf86cd799439012');

// 6. Check ML backend health
const health = await checkMLBackendHealth();
console.log('ML Backend Status:', health.status);

*/
