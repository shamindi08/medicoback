const express = require('express');
const router = express.Router();

router.use('/auth', require('./auth'));
router.use('/admin', require('./admin'));
router.use('/hospital-admin', require('./hospitalAdmin'));
router.use('/staff', require('./staff'));
router.use('/doctor', require('./doctor'));
router.use('/pharmacy', require('./pharmacy'));
router.use('/patient', require('./patient'));
router.use('/ml', require('./ml'));

module.exports = router;
