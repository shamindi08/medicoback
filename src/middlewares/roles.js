exports.authorizeRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }
    next();
  };
};

exports.authorizeHospitalOwnership = async (req, res, next) => {
  if (!req.user.hospital) {
    return res.status(403).json({ success: false, message: 'No hospital assigned' });
  }
  next();
};

exports.authorizePharmacyOwnership = async (req, res, next) => {
  if (!req.user.pharmacy) {
    return res.status(403).json({ success: false, message: 'No pharmacy assigned' });
  }
  next();
};
