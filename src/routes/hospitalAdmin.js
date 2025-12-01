const express = require('express');
const router = express.Router();
const controller = require('../controllers/hospitalAdminController');
const { authenticateUser } = require('../middlewares/auth');
const { authorizeRoles, authorizeHospitalOwnership } = require('../middlewares/roles');

router.use(authenticateUser, authorizeRoles('HOSPITAL_ADMIN'));

router.post('/doctors', authorizeHospitalOwnership, controller.addDoctor);
router.get('/doctors', authorizeHospitalOwnership, controller.listDoctors);
router.put('/doctors/:id', authorizeHospitalOwnership, controller.updateDoctor);
router.delete('/doctors/:id', authorizeHospitalOwnership, controller.deleteDoctor);

router.post('/lab-tests', authorizeHospitalOwnership, controller.createLabTest);
router.get('/lab-tests', authorizeHospitalOwnership, controller.listLabTests);
router.put('/lab-tests/:id', authorizeHospitalOwnership, controller.updateLabTest);
router.delete('/lab-tests/:id', authorizeHospitalOwnership, controller.deleteLabTest);

router.post('/staff', authorizeHospitalOwnership, controller.addStaff);
router.get('/staff', authorizeHospitalOwnership, controller.listStaff);
router.delete('/staff/:id', authorizeHospitalOwnership, controller.deleteStaff);

router.get('/appointments', authorizeHospitalOwnership, controller.listAppointments);
router.put('/appointments/:id', authorizeHospitalOwnership, controller.updateAppointment);
router.delete('/appointments/:id', authorizeHospitalOwnership, controller.deleteAppointment);

router.get('/search-doctors', authorizeHospitalOwnership, controller.searchDoctors);
router.post('/invite-doctor', authorizeHospitalOwnership, controller.inviteDoctor);
router.put('/coordinator/:id/assign', authorizeHospitalOwnership, controller.assignCoordinator);
router.get('/invitations', authorizeHospitalOwnership, controller.listInvitations);
router.delete('/invitations/:id', authorizeHospitalOwnership, controller.cancelInvitation);

module.exports = router;
