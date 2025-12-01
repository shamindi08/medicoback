const express = require('express');
const router = express.Router();
const controller = require('../controllers/pharmacyController');
const { authenticateUser } = require('../middlewares/auth');
const { authorizeRoles, authorizePharmacyOwnership } = require('../middlewares/roles');

router.use(authenticateUser, authorizeRoles('PHARMACY_OWNER'));

router.get('/profile', controller.getProfile);
router.post('/profile', controller.createProfile);
router.put('/profile', controller.updateProfile);

router.post('/medicines', authorizePharmacyOwnership, controller.addMedicine);
router.put('/medicines/:id', authorizePharmacyOwnership, controller.updateMedicine);
router.delete('/medicines/:id', authorizePharmacyOwnership, controller.deleteMedicine);

router.get('/inventory', authorizePharmacyOwnership, controller.getInventory);
router.post('/stock', authorizePharmacyOwnership, controller.addStock);
router.put('/stock/:id', authorizePharmacyOwnership, controller.updateStock);
router.delete('/stock/:id', authorizePharmacyOwnership, controller.deleteStock);

module.exports = router;
