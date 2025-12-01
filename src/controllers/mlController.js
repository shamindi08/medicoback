const MLService = require('../services/mlService');
const { sendSuccess } = require('../utils/response');

exports.sendData = async (req, res) => {
  await MLService.sendDataToMLBackend();
  sendSuccess(res, 200, { message: 'Data sent to ML backend' });
};

exports.updateQueue = async (req, res) => {
  await MLService.updateQueue(req.body.queue);
  sendSuccess(res, 200, { message: 'Queue updated' });
};
