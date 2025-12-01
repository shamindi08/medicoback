const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { authenticateUser } = require('../middlewares/auth');
const { authorizeRoles } = require('../middlewares/roles');

router.use(authenticateUser, authorizeRoles('ADMIN'));

router.post('/hospitals', adminController.createHospital);
router.get('/hospitals', adminController.listHospitals);

router.post('/hospital-admins', adminController.createHospitalAdmin);
router.get('/hospital-admins', adminController.listHospitalAdmins);

router.post('/pharmacy-owners', adminController.createPharmacyOwner);
router.get('/pharmacy-owners', adminController.listPharmacyOwners);

module.exports = router;
