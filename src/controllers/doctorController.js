const DoctorService = require('../services/doctorService');
const { sendSuccess } = require('../utils/response');

exports.getProfile = async (req, res) => {
  const doctor = await DoctorService.getProfile(req.user._id);
  sendSuccess(res, 200, { doctor });
};

exports.updateProfile = async (req, res) => {
  const doctor = await DoctorService.updateProfile(req.user._id, req.body);
  sendSuccess(res, 200, { doctor });
};

exports.updateAvailability = async (req, res) => {
  const doctor = await DoctorService.updateAvailability(req.user._id, req.body.availability);
  sendSuccess(res, 200, { doctor });
};

exports.updateSchedule = async (req, res) => {
  const doctor = await DoctorService.updateSchedule(req.user._id, req.body);
  sendSuccess(res, 200, { message: 'Schedule updated', data: req.body });
};

exports.listAppointments = async (req, res) => {
  const appointments = await DoctorService.listAppointments(req.user._id);
  sendSuccess(res, 200, { appointments });
};

exports.getAppointment = async (req, res) => {
  const appointment = await DoctorService.getAppointment(req.params.id);
  sendSuccess(res, 200, { appointment });
};

exports.listLabTests = async (req, res) => {
  const labTests = await DoctorService.listLabTests(req.user._id);
  sendSuccess(res, 200, { labTests });
};

exports.getLabTest = async (req, res) => {
  const labTest = await DoctorService.getLabTest(req.params.id);
  sendSuccess(res, 200, { labTest });
};

exports.listInvitations = async (req, res) => {
  const invitations = await DoctorService.listInvitations(req.user._id);
  sendSuccess(res, 200, { invitations });
};

exports.acceptInvitation = async (req, res) => {
  const invitation = await DoctorService.acceptInvitation(req.user._id, req.params.id);
  sendSuccess(res, 200, { invitation, message: 'Invitation accepted successfully' });
};

exports.rejectInvitation = async (req, res) => {
  const invitation = await DoctorService.rejectInvitation(req.user._id, req.params.id, req.body.rejectionReason);
  sendSuccess(res, 200, { invitation, message: 'Invitation rejected' });
};

exports.getMyHospitals = async (req, res) => {
  const hospitals = await DoctorService.getMyHospitals(req.user._id);
  sendSuccess(res, 200, { hospitals });
};

exports.cancelAppointment = async (req, res) => {
  const appointment = await DoctorService.cancelAppointment(req.user._id, req.params.id, req.body.reason);
  sendSuccess(res, 200, { appointment, message: 'Appointment cancelled successfully' });
};

exports.rescheduleAppointment = async (req, res) => {
  const appointment = await DoctorService.rescheduleAppointment(req.user._id, req.params.id, req.body.newScheduledAt, req.body.reason);
  sendSuccess(res, 200, { appointment, message: 'Appointment rescheduled successfully' });
};

exports.makeAnnouncement = async (req, res) => {
  const announcement = await DoctorService.makeAnnouncement(req.user._id, req.body);
  sendSuccess(res, 201, { announcement, message: 'Announcement created successfully' });
};
