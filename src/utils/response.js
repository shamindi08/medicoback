exports.sendSuccess = (res, statusCode, data) => {
  res.status(statusCode).json({
    success: true,
    ...data
  });
};

exports.sendError = (res, statusCode, message) => {
  res.status(statusCode).json({
    success: false,
    message
  });
};
