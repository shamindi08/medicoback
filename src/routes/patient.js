const express = require('express');
const router = express.Router();
const controller = require('../controllers/patientController');
const { authenticateUser } = require('../middlewares/auth');
const { authorizeRoles } = require('../middlewares/roles');

router.get('/search-doctors', controller.searchDoctors);
router.get('/doctor/:doctorId/availability', controller.getDoctorAvailability);

// Public endpoint for appointment prediction (can be called without auth for checking wait times)
router.get('/:doctorId/:appointmentDate/:queueNumber/prediction', controller.getAppointmentPrediction);

router.use(authenticateUser, authorizeRoles('PATIENT'));
router.get('/appointments', controller.listAppointments);
router.get('/appointments/:id/details', controller.getAppointmentDetails);
router.post('/appointments', controller.bookAppointment);
router.put('/appointments/:id', controller.rescheduleAppointment);
router.delete('/appointments/:id/cancel', controller.cancelAppointment);
router.delete('/appointments/:id', controller.deleteAppointment);
router.post('/appointments/:id/confirm', controller.confirmAttendance);
router.post('/appointments/:id/complete', controller.completeAppointment);

router.post('/lab-tests', controller.bookLabTest);
router.get('/lab-tests', controller.listLabTests);
router.delete('/lab-tests/:id', controller.cancelLabTest);

router.get('/medicine-search', controller.searchMedicines);
router.get('/pharmacies', controller.findPharmaciesNear);

module.exports = router;
