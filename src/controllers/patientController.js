const PatientService = require('../services/patientService');
const { sendSuccess } = require('../utils/response');

exports.searchDoctors = async (req, res) => {
  const doctors = await PatientService.searchDoctors(req.query);
  sendSuccess(res, 200, { doctors });
};

exports.getDoctorAvailability = async (req, res) => {
  const doctor = await PatientService.getDoctorAvailability(req.params.doctorId);
  sendSuccess(res, 200, { doctor });
};

exports.listAppointments = async (req, res) => {
  const appointments = await PatientService.listAppointments(req.user._id);
  sendSuccess(res, 200, { appointments });
};

exports.bookAppointment = async (req, res) => {
  const appointment = await PatientService.bookAppointment(req.user._id, req.body);
  sendSuccess(res, 201, { appointment });
};

exports.rescheduleAppointment = async (req, res) => {
  const appointment = await PatientService.rescheduleAppointment(req.params.id, req.body);
  sendSuccess(res, 200, { appointment });
};

exports.cancelAppointment = async (req, res) => {
  await PatientService.cancelAppointment(req.params.id, req.user._id);
  sendSuccess(res, 200, { message: 'Appointment cancelled' });
};

exports.confirmAttendance = async (req, res) => {
  await PatientService.confirmAttendance(req.params.id, req.user._id);
  sendSuccess(res, 200, { message: 'Attendance confirmed' });
};

exports.bookLabTest = async (req, res) => {
  const labTest = await PatientService.bookLabTest(req.user._id, req.body);
  sendSuccess(res, 201, { labTest });
};

exports.listLabTests = async (req, res) => {
  const labTests = await PatientService.listLabTests(req.user._id);
  sendSuccess(res, 200, { labTests });
};

exports.cancelLabTest = async (req, res) => {
  await PatientService.cancelLabTest(req.params.id, req.user._id);
  sendSuccess(res, 200, { message: 'Lab test cancelled' });
};

exports.deleteAppointment = async (req, res) => {
  const result = await PatientService.deleteAppointment(req.user._id, req.params.id);
  sendSuccess(res, 200, result);
};

exports.searchMedicines = async (req, res) => {
  const medicines = await PatientService.searchMedicines(req.query);
  sendSuccess(res, 200, { medicines });
};

exports.findPharmaciesNear = async (req, res) => {
  const pharmacies = await PatientService.findPharmaciesNear(req.query);
  sendSuccess(res, 200, { pharmacies });
};

exports.getAppointmentPrediction = async (req, res) => {
  const prediction = await PatientService.getAppointmentPrediction(req.params);
  sendSuccess(res, 200, prediction);
};

exports.getAppointmentDetails = async (req, res) => {
  const details = await PatientService.getAppointmentDetails(req.params.id);
  sendSuccess(res, 200, { appointment: details });
};

exports.completeAppointment = async (req, res) => {
  const appointment = await PatientService.completeAppointment(req.params.id, req.body.actualEndTime);
  sendSuccess(res, 200, { appointment });
};
