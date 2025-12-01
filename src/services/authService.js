const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');
const EmailService = require('./emailService');
const { JWT_SECRET, JWT_EXPIRES_IN } = require('../config');

class AuthService {
  async register({ name, email, password, role = 'PATIENT' }) {
    const existing = await User.findOne({ email });
    if (existing) throw new Error('User already exists');

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, password: hashedPassword, role });
    
    // Auto-login after registration
    const token = jwt.sign({ userId: user._id, role: user.role }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
    const userWithoutPassword = user.toObject();
    delete userWithoutPassword.password;
    
    return { token, user: userWithoutPassword };
  }

  async registerDoctor({ name, email, password, specialty, bio, availability }) {
    const Doctor = require('../models/Doctor');
    
    const existing = await User.findOne({ email });
    if (existing) throw new Error('User already exists');

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, password: hashedPassword, role: 'DOCTOR' });
    
    // Create doctor profile
    const doctor = await Doctor.create({
      user: user._id,
      specialty,
      bio,
      availability: availability || []
    });
    
    // Auto-login after registration
    const token = jwt.sign({ userId: user._id, role: user.role }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
    const userWithoutPassword = user.toObject();
    delete userWithoutPassword.password;
    
    return { token, user: userWithoutPassword, doctor };
  }

  async login({ email, password }) {
    const user = await User.findOne({ email }).select('-password');
    if (!user) throw new Error('Invalid credentials');

    const userWithPassword = await User.findOne({ email });
    const isValid = await bcrypt.compare(password, userWithPassword.password);
    if (!isValid) throw new Error('Invalid credentials');

    const token = jwt.sign({ userId: user._id, role: user.role }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
    return { token, user };
  }

  async forgotPassword(email) {
    const user = await User.findOne({ email });
    if (!user) return; // silent fail

    const resetToken = crypto.randomBytes(32).toString('hex');
    user.resetPasswordToken = resetToken;
    user.resetPasswordExpires = Date.now() + 3600000; // 1 hour
    await user.save();

    await EmailService.sendEmail(email, 'Password Reset', 'password_reset.html', { resetToken });
  }

  async resetPassword(token, newPassword) {
    const user = await User.findOne({
      resetPasswordToken: token,
      resetPasswordExpires: { $gt: Date.now() }
    });
    if (!user) throw new Error('Invalid or expired token');

    user.password = await bcrypt.hash(newPassword, 10);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();
  }
}

module.exports = new AuthService();
