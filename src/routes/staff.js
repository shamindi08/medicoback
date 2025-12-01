const express = require('express');
const router = express.Router();
const controller = require('../controllers/staffController');
const { authenticateUser } = require('../middlewares/auth');
const { authorizeRoles } = require('../middlewares/roles');

/**
 * Staff Routes
 * 
 * These routes handle:
 * - Staff authentication
 * - Real-time queue management
 * - Doctor assignments
 * - Appointment completion logging
 */

// Public route - Staff login
router.post('/login', controller.login);

// Protected routes - require authentication and STAFF role
router.use(authenticateUser, authorizeRoles('STAFF'));

// Get doctors assigned to staff's hospital
router.get('/doctors', controller.getDoctors);

// Set doctor arrival time and calculate max appointments
router.post('/doctor/:doctorId/arrival', controller.setDoctorArrival);

// Get current queue for a doctor
router.get('/doctor/:doctorId/queue', controller.getDoctorQueue);

// Update doctor's queue in real-time
router.patch('/doctor/:doctorId/queue', controller.updateDoctorQueue);

// Complete an appointment and log to ML
router.post('/appointment/:appointmentId/complete', controller.completeAppointment);

// Doctor Coordinator specific routes
router.post('/queue/start', controller.startQueue);
router.get('/queue/:doctorId', controller.getQueue);
router.put('/appointment/:appointmentId/status', controller.updatePatientStatus);
router.post('/appointment/:appointmentId/delay', controller.addDelay);
router.post('/queue/delay', controller.addQueueDelay);
router.post('/announcements', controller.createAnnouncement);
router.get('/announcements', controller.listAnnouncements);
router.get('/my-doctors', controller.getMyDoctors);

module.exports = router;
