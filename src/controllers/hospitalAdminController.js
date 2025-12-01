const HospitalAdminService = require('../services/hospitalAdminService');
const { sendSuccess } = require('../utils/response');

exports.addDoctor = async (req, res) => {
  const doctor = await HospitalAdminService.addDoctor(req.user, req.body);
  sendSuccess(res, 201, { doctor });
};

exports.listDoctors = async (req, res) => {
  const doctors = await HospitalAdminService.listDoctors(req.user.hospital);
  sendSuccess(res, 200, { doctors });
};

exports.createLabTest = async (req, res) => {
  const labTest = await HospitalAdminService.createLabTest(req.user.hospital, req.body);
  sendSuccess(res, 201, { labTest });
};

exports.listLabTests = async (req, res) => {
  const labTests = await HospitalAdminService.listLabTests(req.user.hospital);
  sendSuccess(res, 200, { labTests });
};

exports.addStaff = async (req, res) => {
  const staff = await HospitalAdminService.addStaff(req.user.hospital, req.body);
  sendSuccess(res, 201, { staff });
};

exports.listStaff = async (req, res) => {
  const staff = await HospitalAdminService.listStaff(req.user.hospital);
  sendSuccess(res, 200, { staff });
};

exports.listAppointments = async (req, res) => {
  const appointments = await HospitalAdminService.listAppointments(req.user.hospital);
  sendSuccess(res, 200, { appointments });
};

exports.updateAppointment = async (req, res) => {
  const appointment = await HospitalAdminService.updateAppointment(req.params.id, req.body);
  sendSuccess(res, 200, { appointment });
};

exports.deleteAppointment = async (req, res) => {
  await HospitalAdminService.deleteAppointment(req.params.id);
  sendSuccess(res, 200, { message: 'Appointment deleted' });
};

exports.updateDoctor = async (req, res) => {
  const doctor = await HospitalAdminService.updateDoctor(req.params.id, req.body);
  sendSuccess(res, 200, { doctor });
};

exports.deleteDoctor = async (req, res) => {
  await HospitalAdminService.deleteDoctor(req.params.id);
  sendSuccess(res, 200, { message: 'Doctor deleted' });
};

exports.updateLabTest = async (req, res) => {
  const labTest = await HospitalAdminService.updateLabTest(req.params.id, req.body);
  sendSuccess(res, 200, { labTest });
};

exports.deleteLabTest = async (req, res) => {
  await HospitalAdminService.deleteLabTest(req.params.id);
  sendSuccess(res, 200, { message: 'Lab test deleted' });
};

exports.deleteStaff = async (req, res) => {
  await HospitalAdminService.deleteStaff(req.params.id);
  sendSuccess(res, 200, { message: 'Staff deleted' });
};

exports.inviteDoctor = async (req, res) => {
  const invitation = await HospitalAdminService.inviteDoctor(req.user.hospital, req.user._id, req.body);
  sendSuccess(res, 201, { invitation, message: 'Doctor invited successfully' });
};

exports.listInvitations = async (req, res) => {
  const invitations = await HospitalAdminService.listInvitations(req.user.hospital);
  sendSuccess(res, 200, { invitations });
};

exports.cancelInvitation = async (req, res) => {
  const result = await HospitalAdminService.cancelInvitation(req.params.id, req.user.hospital);
  sendSuccess(res, 200, result);
};

exports.searchDoctors = async (req, res) => {
  const doctors = await HospitalAdminService.searchDoctors(req.query);
  sendSuccess(res, 200, { doctors });
};

exports.assignCoordinator = async (req, res) => {
  const staff = await HospitalAdminService.assignCoordinator(req.params.id, req.user.hospital, req.body);
  sendSuccess(res, 200, { staff, message: 'Coordinator assigned successfully' });
};
