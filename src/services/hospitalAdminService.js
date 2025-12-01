const User = require('../models/User');
const Doctor = require('../models/Doctor');
const LabTest = require('../models/LabTest');
const Staff = require('../models/Staff');
const Appointment = require('../models/Appointment');
const bcrypt = require('bcryptjs');
const EmailService = require('./emailService');

class HospitalAdminService {
  async addDoctor(admin, { name, email, password, specialty, bio, availability }) {
    // Legacy method - now doctors register themselves and request to join
    // This creates doctor account and auto-approves for the hospital
    const hashedPassword = await bcrypt.hash(password, 10);
    const userDoc = await User.create({
      name,
      email,
      password: hashedPassword,
      role: 'DOCTOR',
      hospital: admin.hospital
    });

    const doctor = await Doctor.create({
      user: userDoc._id,
      hospitals: [{
        hospital: admin.hospital,
        status: 'APPROVED',
        joinedAt: new Date()
      }],
      specialty,
      bio,
      availability
    });

    await EmailService.sendEmail(admin.email, 'Doctor Added', 'hospital_admin_doctor_added.html', { doctor, userDoc });
    return doctor;
  }

  async listDoctors(hospitalId) {
    // Return doctors who are approved for this hospital
    const doctors = await Doctor.find({
      'hospitals.hospital': hospitalId,
      'hospitals.status': 'APPROVED'
    }).populate('user');
    return doctors;
  }

  async createLabTest(hospitalId, { patient, doctor, tests, scheduledAt }) {
    const labTest = await LabTest.create({
      patient,
      doctor,
      hospital: hospitalId,
      tests,
      scheduledAt,
      status: 'REQUESTED'
    });

    const patientUser = await User.findById(patient);
    const doctorDoc = await Doctor.findById(doctor).populate('user');

    await EmailService.sendEmail(patientUser.email, 'Lab Test Requested', 'patient_lab_test_booked.html', { labTest });
    if (doctorDoc && doctorDoc.user) {
      await EmailService.sendEmail(doctorDoc.user.email, 'Lab Test Requested', 'doctor_lab_test_requested.html', { labTest });
    }

    return labTest;
  }

  async listLabTests(hospitalId) {
    return await LabTest.find({ hospital: hospitalId })
      .populate('patient')
      .populate({
        path: 'doctor',
        populate: { path: 'user', select: 'name email' }
      });
  }

  async addStaff(hospitalId, { name, email, password, role }) {
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      role: 'STAFF',
      hospital: hospitalId
    });

    const staff = await Staff.create({
      user: user._id,
      hospital: hospitalId,
      role
    });

    await EmailService.sendEmail(email, 'Staff Account Created', 'staff_account_created.html', { user, password });
    return staff;
  }

  async listStaff(hospitalId) {
    return await Staff.find({ hospital: hospitalId }).populate('user');
  }

  async listAppointments(hospitalId) {
    return await Appointment.find({ hospital: hospitalId })
      .populate('patient')
      .populate({
        path: 'doctor',
        populate: { path: 'user', select: 'name email' }
      });
  }

  async updateAppointment(appointmentId, updates) {
    const appointment = await Appointment.findByIdAndUpdate(appointmentId, updates, { new: true });
    return appointment;
  }

  async deleteAppointment(appointmentId) {
    await Appointment.findByIdAndDelete(appointmentId);
  }

  async updateDoctor(doctorId, updates) {
    const doctor = await Doctor.findByIdAndUpdate(doctorId, updates, { new: true });
    return doctor;
  }

  async deleteDoctor(doctorId) {
    const doctor = await Doctor.findById(doctorId);
    if (doctor) {
      await User.findByIdAndDelete(doctor.user);
      await Doctor.findByIdAndDelete(doctorId);
    }
  }

  async updateLabTest(labTestId, updates) {
    const labTest = await LabTest.findByIdAndUpdate(labTestId, updates, { new: true });
    return labTest;
  }

  async deleteLabTest(labTestId) {
    await LabTest.findByIdAndDelete(labTestId);
  }

  async deleteStaff(staffId) {
    const staff = await Staff.findById(staffId);
    if (staff) {
      await User.findByIdAndDelete(staff.user);
      await Staff.findByIdAndDelete(staffId);
    }
  }

  async assignCoordinator(staffId, hospitalId, { doctorAssignments }) {
    if (!doctorAssignments || !Array.isArray(doctorAssignments) || doctorAssignments.length === 0) {
      throw new Error('doctorAssignments array is required');
    }

    const staff = await Staff.findById(staffId);
    if (!staff) throw new Error('Staff not found');
    if (staff.hospital.toString() !== hospitalId.toString()) throw new Error('Unauthorized');
    if (staff.role !== 'DOCTOR_COORDINATOR') throw new Error('Staff must be a doctor coordinator');

    // Extract doctor IDs from assignments
    const doctorIds = doctorAssignments.map(assignment => assignment.doctorId);

    // Validate doctors exist and belong to this hospital
    const allDoctors = await Doctor.find({ _id: { $in: doctorIds } });
    
    if (allDoctors.length !== doctorIds.length) {
      throw new Error('Some doctors do not exist');
    }

    // Check each doctor's hospital affiliation
    for (const doctor of allDoctors) {
      const hospitalAffiliation = doctor.hospitals.find(
        h => h.hospital.toString() === hospitalId.toString()
      );
      
      if (!hospitalAffiliation) {
        throw new Error(`Doctor ${doctor._id} is not affiliated with this hospital`);
      }
      
      if (hospitalAffiliation.status !== 'APPROVED') {
        throw new Error(`Doctor ${doctor._id} affiliation is ${hospitalAffiliation.status}, not APPROVED`);
      }
    }

    // Check for schedule conflicts with other coordinators
    const otherCoordinators = await Staff.find({
      hospital: hospitalId,
      role: 'DOCTOR_COORDINATOR',
      _id: { $ne: staffId },
      'assignedDoctors.doctor': { $in: doctorIds }
    });

    for (const assignment of doctorAssignments) {
      for (const coordinator of otherCoordinators) {
        for (const existingAssignment of coordinator.assignedDoctors) {
          if (existingAssignment.doctor.toString() === assignment.doctorId) {
            // Check for schedule overlap on the same day
            for (const existingSchedule of existingAssignment.schedule) {
              for (const newSchedule of assignment.schedule) {
                if (existingSchedule.day === newSchedule.day) {
                  throw new Error(`Schedule conflict: Doctor already has a coordinator for ${newSchedule.day}`);
                }
              }
            }
          }
        }
      }
    }

    // Assign doctors with their individual schedules
    staff.assignedDoctors = doctorAssignments.map(assignment => ({
      doctor: assignment.doctorId,
      schedule: assignment.schedule
    }));

    await staff.save();
    return await staff.populate('assignedDoctors.doctor');
  }

  async inviteDoctor(hospitalId, adminUserId, { doctorId, message }) {
    const HospitalRequest = require('../models/HospitalRequest');
    
    const doctor = await Doctor.findById(doctorId).populate('user', 'name email');
    if (!doctor) {
      throw new Error(`Doctor not found with ID: ${doctorId}. Make sure you're using the Doctor document ID (not User ID). Use /hospital-admin/search-doctors to find the correct Doctor ID.`);
    }

    // Check for existing pending invitation
    const existingRequest = await HospitalRequest.findOne({
      doctor: doctorId,
      hospital: hospitalId,
      status: 'PENDING'
    });
    if (existingRequest) throw new Error('Doctor already has a pending invitation from this hospital');

    // Check if already accepted
    const alreadyAccepted = doctor.hospitals.find(
      h => h.hospital.toString() === hospitalId.toString() && h.status === 'APPROVED'
    );
    if (alreadyAccepted) throw new Error('Doctor is already affiliated with this hospital');

    const request = await HospitalRequest.create({
      doctor: doctorId,
      hospital: hospitalId,
      message,
      invitedBy: adminUserId,
      status: 'PENDING'
    });

    return await request.populate([
      { path: 'doctor', populate: { path: 'user', select: 'name email' } },
      { path: 'hospital', select: 'name contact' }
    ]);
  }

  async listInvitations(hospitalId) {
    const HospitalRequest = require('../models/HospitalRequest');
    
    const requests = await HospitalRequest.find({ 
      hospital: hospitalId
    })
      .populate({
        path: 'doctor',
        populate: { path: 'user', select: 'name email' }
      })
      .sort({ createdAt: -1 });

    return requests;
  }

  async cancelInvitation(requestId, hospitalId) {
    const HospitalRequest = require('../models/HospitalRequest');
    
    const request = await HospitalRequest.findById(requestId);
    if (!request) throw new Error('Invitation not found');
    if (request.hospital.toString() !== hospitalId.toString()) throw new Error('Unauthorized');
    if (request.status !== 'PENDING') throw new Error('Invitation already responded to');

    await HospitalRequest.findByIdAndDelete(requestId);
    return { message: 'Invitation cancelled' };
  }

  async searchDoctors({ specialty, name }) {
    const query = {};
    if (specialty) query.specialty = new RegExp(specialty, 'i');
    
    if (name) {
      const users = await User.find({ name: new RegExp(name, 'i'), role: 'DOCTOR' });
      const userIds = users.map(u => u._id);
      query.user = { $in: userIds };
    }
    
    const doctors = await Doctor.find(query)
      .populate('user', 'name email')
      .populate('hospitals.hospital', 'name');
    
    return doctors;
  }
}

module.exports = new HospitalAdminService();
