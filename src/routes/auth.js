const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { authenticateUser } = require('../middlewares/auth');
const { authorizeRoles } = require('../middlewares/roles');

router.post('/register', authController.register);
router.post('/register-admin', authController.registerAdmin);
router.post('/register-doctor', authController.registerDoctor);
router.post('/login', authController.login);
router.post('/forgot-password', authController.forgotPassword);
router.post('/reset-password', authController.resetPassword);

module.exports = router;
