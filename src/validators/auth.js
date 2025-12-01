const Joi = require('joi');

const registerSchema = Joi.object({
  name: Joi.string().required(),
  email: Joi.string().email().required(),
  password: Joi.string().min(6).required(),
  role: Joi.string().valid('ADMIN', 'HOSPITAL_ADMIN', 'STAFF', 'DOCTOR', 'PHARMACY_OWNER', 'PATIENT').default('PATIENT')
});

const loginSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().required()
});

const forgotSchema = Joi.object({
  email: Joi.string().email().required()
});

const registerDoctorSchema = Joi.object({
  name: Joi.string().required(),
  email: Joi.string().email().required(),
  password: Joi.string().min(6).required(),
  specialty: Joi.string().required(),
  bio: Joi.string().allow('').optional(),
  availability: Joi.array().items(
    Joi.object({
      day: Joi.string().valid('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday').required(),
      from: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).required(),
      to: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).required()
    })
  ).optional()
});

exports.validateRegister = async (data) => {
  return await registerSchema.validateAsync(data);
};

exports.validateLogin = async (data) => {
  return await loginSchema.validateAsync(data);
};

exports.validateForgot = async (data) => {
  return await forgotSchema.validateAsync(data);
};

exports.validateRegisterDoctor = async (data) => {
  return await registerDoctorSchema.validateAsync(data);
};
