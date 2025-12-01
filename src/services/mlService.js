const Appointment = require('../models/Appointment');
const Doctor = require('../models/Doctor');
const { ML_BACKEND_URL } = require('../config');
const axios = require('axios');

/**
 * MLService - Integration layer between Express and ML Backend
 * 
 * Handles all communication with the Python ML backend for:
 * - Real-time queue predictions
 * - Future appointment predictions
 * - Actual data logging for model training
 * - Queue recalculation on staff updates
 */
class MLService {
  constructor() {
    this.mlBaseUrl = ML_BACKEND_URL || 'http://localhost:8001';
    this.timeout = 10000; // 10 seconds
    this.retryAttempts = 3;
  }

  /**
   * Make HTTP request to ML backend with retry logic
   */
  async makeMLRequest(endpoint, data, retries = this.retryAttempts) {
    const url = `${this.mlBaseUrl}${endpoint}`;
    
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        console.log(`[ML Service] Request to ${endpoint} (attempt ${attempt}/${retries})`);
        
        const response = await axios.post(url, data, {
          timeout: this.timeout,
          headers: { 'Content-Type': 'application/json' }
        });
        
        console.log(`[ML Service] Success: ${endpoint}`);
        return response.data;
        
      } catch (error) {
        console.error(`[ML Service] Error on attempt ${attempt}:`, error.message);
        
        if (attempt === retries) {
          // Last attempt failed
          console.error(`[ML Service] All attempts failed for ${endpoint}`);
          throw new Error(`ML Backend request failed: ${error.message}`);
        }
        
        // Wait before retry (exponential backoff)
        await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
      }
    }
  }

  /**
   * Predict consultation time for real-time queue
   * 
   * @param {Object} params
   * @param {string} params.doctorId - Doctor's ID
   * @param {Date} params.appointmentDate - Date of appointment
   * @param {number} params.patientNumberInQueue - Patient's position (1-based)
   * @param {Object} params.currentQueueState - Optional current state from staff
   * 
   * @returns {Object} Prediction with startTime, waitMinutes, duration, confidence
   */
  async predictConsultationTime({ doctorId, appointmentDate, patientNumberInQueue, currentQueueState = null }) {
    try {
      const payload = {
        doctorId,
        appointmentDate: appointmentDate.toISOString(),
        patientNumberInQueue,
        currentQueueState
      };

      const result = await this.makeMLRequest('/api/predict-time', payload);
      
      return {
        predictedStartTime: new Date(result.predictedStartTime),
        predictedWaitMinutes: result.predictedWaitMinutes,
        estimatedDuration: result.estimatedDuration,
        confidence: result.confidence,
        lastUpdated: new Date(result.lastUpdated),
        queuePosition: result.queuePosition,
        patientsAhead: result.patientsAhead
      };
      
    } catch (error) {
      console.error('[ML Service] predictConsultationTime error:', error.message);
      
      // Fallback: simple calculation (5 min per patient)
      const patientsAhead = patientNumberInQueue - 1;
      const waitMinutes = patientsAhead * 5;
      const predictedStart = new Date(appointmentDate.getTime() + waitMinutes * 60000);
      
      return {
        predictedStartTime: predictedStart,
        predictedWaitMinutes: waitMinutes,
        estimatedDuration: 5,
        confidence: 0.5,
        lastUpdated: new Date(),
        queuePosition: patientNumberInQueue,
        patientsAhead,
        fallback: true
      };
    }
  }

  /**
   * Predict consultation time for future appointment
   * 
   * @param {Object} params
   * @param {string} params.doctorId - Doctor's ID
   * @param {Date} params.appointmentDate - Future date of appointment
   * @param {number} params.appointmentNumber - Position in that day's queue
   * @param {Array} params.historicalData - Optional historical records
   * @param {number} params.expectedPatientsCount - Optional total patients expected
   * 
   * @returns {Object} Prediction with startTime, endTime, duration, confidence
   */
  async predictFutureAppointment({ doctorId, appointmentDate, appointmentNumber, historicalData = [], expectedPatientsCount = null }) {
    try {
      const payload = {
        doctorId,
        appointmentDate: appointmentDate.toISOString(),
        appointmentNumber,
        historicalData: historicalData.map(h => ({
          ...h,
          date: h.date.toISOString(),
          scheduledTime: h.scheduledTime.toISOString(),
          actualStartTime: h.actualStartTime.toISOString(),
          actualEndTime: h.actualEndTime.toISOString()
        })),
        expectedPatientsCount
      };

      const result = await this.makeMLRequest('/api/predict-future-date', payload);
      
      return {
        predictedConsultationTime: new Date(result.predictedConsultationTime),
        predictedStartTime: new Date(result.predictedStartTime),
        predictedEndTime: new Date(result.predictedEndTime),
        estimatedWaitMinutes: result.estimatedWaitMinutes,
        estimatedDuration: result.estimatedDuration,
        confidence: result.confidence,
        basedOnHistoricalSamples: result.basedOnHistoricalSamples,
        doctorAverageDuration: result.doctorAverageDuration,
        dayOfWeekPattern: result.dayOfWeekPattern
      };
      
    } catch (error) {
      console.error('[ML Service] predictFutureAppointment error:', error.message);
      
      // Fallback: simple calculation
      const patientsAhead = appointmentNumber - 1;
      const waitMinutes = patientsAhead * 5;
      const predictedStart = new Date(appointmentDate.getTime() + waitMinutes * 60000);
      const predictedEnd = new Date(predictedStart.getTime() + 5 * 60000);
      
      return {
        predictedConsultationTime: predictedStart,
        predictedStartTime: predictedStart,
        predictedEndTime: predictedEnd,
        estimatedWaitMinutes: waitMinutes,
        estimatedDuration: 5,
        confidence: 0.5,
        basedOnHistoricalSamples: 0,
        doctorAverageDuration: 5.0,
        dayOfWeekPattern: null,
        fallback: true
      };
    }
  }

  /**
   * Log actual consultation data for ML model training
   * 
   * @param {Object} appointmentData - Completed appointment data
   */
  async logActualConsultationData(appointmentData) {
    try {
      const payload = {
        appointmentId: appointmentData.appointmentId.toString(),
        doctorId: appointmentData.doctorId.toString(),
        date: appointmentData.date.toISOString(),
        queuePosition: appointmentData.queuePosition,
        scheduledTime: appointmentData.scheduledTime.toISOString(),
        actualStartTime: appointmentData.actualStartTime.toISOString(),
        actualEndTime: appointmentData.actualEndTime.toISOString(),
        actualDuration: appointmentData.actualDuration,
        patientType: appointmentData.patientType || 'REGULAR',
        wasDelayed: appointmentData.wasDelayed || false,
        dayOfWeek: appointmentData.date.getDay()
      };

      await this.makeMLRequest('/api/update-actual-data', payload, 1); // No retry for logging
      
      console.log(`[ML Service] Logged actual data for appointment ${appointmentData.appointmentId}`);
      return true;
      
    } catch (error) {
      console.error('[ML Service] logActualConsultationData error:', error.message);
      // Don't throw - logging failures shouldn't break the main flow
      return false;
    }
  }

  /**
   * Recalculate entire queue when staff makes updates
   * 
   * @param {Object} params
   * @param {string} params.doctorId - Doctor's ID
   * @param {Date} params.date - Date of appointments
   * @param {Object} params.currentQueueState - Current state from staff
   * @param {Array} params.remainingAppointments - Pending appointments
   * 
   * @returns {Array} Updated predictions for all appointments
   */
  async recalculateQueue({ doctorId, date, currentQueueState, remainingAppointments }) {
    try {
      const payload = {
        doctorId,
        date: date.toISOString(),
        currentQueueState: {
          ...currentQueueState,
          currentTime: currentQueueState.currentTime.toISOString()
        },
        remainingAppointments
      };

      const result = await this.makeMLRequest('/api/recalculate-queue', payload);
      
      // Update all appointments with new predictions
      if (result.predictions && result.predictions.length > 0) {
        for (let i = 0; i < result.predictions.length; i++) {
          const pred = result.predictions[i];
          const appt = remainingAppointments[i];
          
          if (appt && appt.appointmentId) {
            await Appointment.findByIdAndUpdate(appt.appointmentId, {
              predictedStartTime: new Date(pred.predictedStartTime),
              predictedWaitMinutes: pred.predictedWaitMinutes,
              predictedDuration: pred.estimatedDuration,
              predictionConfidence: pred.confidence,
              predictionUpdatedAt: new Date()
            });
          }
        }
      }
      
      console.log(`[ML Service] Recalculated queue: ${result.updatedCount} appointments`);
      return result.predictions;
      
    } catch (error) {
      console.error('[ML Service] recalculateQueue error:', error.message);
      throw error;
    }
  }

  /**
   * Get doctor statistics from ML backend
   * 
   * @param {string} doctorId - Doctor's ID
   * @returns {Object} Doctor statistics
   */
  async getDoctorStatistics(doctorId) {
    try {
      const url = `${this.mlBaseUrl}/api/doctor-stats/${doctorId}`;
      const response = await axios.get(url, { timeout: this.timeout });
      
      return response.data;
      
    } catch (error) {
      console.error('[ML Service] getDoctorStatistics error:', error.message);
      
      // Return default stats
      return {
        doctorId,
        averageDuration: 5.0,
        averageDelay: 0,
        consultationCount: 0,
        dayPatterns: {}
      };
    }
  }

  /**
   * Update queue positions (legacy method)
   */
  async updateQueue(queue) {
    // queue is an array of { appointmentId, position }
    for (const item of queue) {
      await Appointment.findByIdAndUpdate(item.appointmentId, { position: item.position });
    }
  }

  /**
   * Legacy method - send data to ML backend
   */
  async sendDataToMLBackend() {
    const appointments = await Appointment.find({ status: { $in: ['SCHEDULED', 'CONFIRMED'] } })
      .populate('doctor patient');

    const doctors = await Doctor.find();

    const payload = {
      appointments: appointments.map(a => ({
        id: a._id,
        doctorId: a.doctor._id,
        patientId: a.patient._id,
        scheduledAt: a.scheduledAt,
        status: a.status
      })),
      doctors: doctors.map(d => ({
        id: d._id,
        availability: d.availability
      }))
    };

    console.log('Sending data to ML backend:', this.mlBaseUrl, payload);
    // Legacy endpoint - may not be used
  }
}

module.exports = new MLService();
