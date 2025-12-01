const AuthService = require('../services/authService');
const { validateRegister, validateLogin, validateForgot, validateRegisterDoctor } = require('../validators/auth');
const { sendSuccess } = require('../utils/response');

exports.register = async (req, res) => {
  await validateRegister(req.body);
  const result = await AuthService.register(req.body);
  sendSuccess(res, 201, result);
};

exports.registerAdmin = async (req, res) => {
  const adminData = { ...req.body, role: 'ADMIN' };
  await validateRegister(adminData);
  const result = await AuthService.register(adminData);
  sendSuccess(res, 201, result);
};

exports.registerDoctor = async (req, res) => {
  await validateRegisterDoctor(req.body);
  const result = await AuthService.registerDoctor(req.body);
  sendSuccess(res, 201, result);
};

exports.login = async (req, res) => {
  await validateLogin(req.body);
  const result = await AuthService.login(req.body);
  sendSuccess(res, 200, result);
};

exports.forgotPassword = async (req, res) => {
  await validateForgot(req.body);
  await AuthService.forgotPassword(req.body.email);
  sendSuccess(res, 200, { message: 'Password reset email sent if user exists' });
};

exports.resetPassword = async (req, res) => {
  const { token, password } = req.body;
  await AuthService.resetPassword(token, password);
  sendSuccess(res, 200, { message: 'Password updated' });
};
