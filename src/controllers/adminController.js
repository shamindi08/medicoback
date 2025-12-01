const Hospital = require('../models/Hospital');
const User = require('../models/User');
const bcrypt = require('bcryptjs');
const { sendSuccess } = require('../utils/response');
const EmailService = require('../services/emailService');

exports.createHospital = async (req, res) => {
  const hospital = await Hospital.create(req.body);
  await EmailService.sendEmail(req.user.email, 'Hospital Created', 'admin_hospital_created.html', { hospital });
  sendSuccess(res, 201, { hospital });
};

exports.listHospitals = async (req, res) => {
  const hospitals = await Hospital.find();
  sendSuccess(res, 200, { hospitals });
};

exports.createHospitalAdmin = async (req, res) => {
  const { name, email, password, hospital } = req.body;
  if (!hospital) throw new Error('Hospital ID is required');
  
  const hashedPassword = await bcrypt.hash(password, 10);
  const user = await User.create({ 
    name, 
    email, 
    password: hashedPassword, 
    role: 'HOSPITAL_ADMIN',
    hospital 
  });
  await EmailService.sendEmail(email, 'Hospital Admin Account Created', 'admin_hospital_created.html', { user });
  sendSuccess(res, 201, { user });
};

exports.listHospitalAdmins = async (req, res) => {
  const admins = await User.find({ role: 'HOSPITAL_ADMIN' }).populate('hospital');
  sendSuccess(res, 200, { admins });
};

exports.createPharmacyOwner = async (req, res) => {
  const { name, email, password } = req.body;
  const hashedPassword = await bcrypt.hash(password, 10);
  const user = await User.create({ name, email, password: hashedPassword, role: 'PHARMACY_OWNER' });
  await EmailService.sendEmail(email, 'Pharmacy Owner Account Created', 'admin_pharmacy_owner_created.html', { user });
  sendSuccess(res, 201, { user });
};

exports.listPharmacyOwners = async (req, res) => {
  const owners = await User.find({ role: 'PHARMACY_OWNER' });
  sendSuccess(res, 200, { owners });
};
