const express = require('express');
const router = express.Router();
const mlController = require('../controllers/mlController');
const { authenticateUser } = require('../middlewares/auth');

router.post('/send-data', authenticateUser, mlController.sendData);
router.post('/update-queue', authenticateUser, mlController.updateQueue);

module.exports = router;
