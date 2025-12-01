const express = require('express');
const router = express.Router();
const doctorController = require('../controllers/doctorController');
const { authenticateUser } = require('../middlewares/auth');
const { authorizeRoles } = require('../middlewares/roles');

router.use(authenticateUser, authorizeRoles('DOCTOR'));

router.get('/profile', doctorController.getProfile);
router.put('/profile', doctorController.updateProfile);
router.put('/availability', doctorController.updateAvailability);
router.put('/schedule', doctorController.updateSchedule);

router.get('/appointments', doctorController.listAppointments);
router.get('/appointments/:id', doctorController.getAppointment);

router.get('/lab-tests', doctorController.listLabTests);
router.get('/lab-tests/:id', doctorController.getLabTest);

router.get('/invitations', doctorController.listInvitations);
router.put('/invitations/:id/accept', doctorController.acceptInvitation);
router.put('/invitations/:id/reject', doctorController.rejectInvitation);
router.get('/my-hospitals', doctorController.getMyHospitals);

router.delete('/appointments/:id/cancel', doctorController.cancelAppointment);
router.put('/appointments/:id/reschedule', doctorController.rescheduleAppointment);
router.post('/announcements', doctorController.makeAnnouncement);

module.exports = router;
