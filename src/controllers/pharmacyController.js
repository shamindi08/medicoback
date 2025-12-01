const PharmacyService = require('../services/pharmacyService');
const { sendSuccess } = require('../utils/response');

exports.getProfile = async (req, res) => {
  const pharmacy = await PharmacyService.getPharmacy(req.user._id);
  sendSuccess(res, 200, { pharmacy });
};

exports.createProfile = async (req, res) => {
  const pharmacy = await PharmacyService.createPharmacy(req.user._id, req.body);
  sendSuccess(res, 201, { pharmacy });
};

exports.updateProfile = async (req, res) => {
  const pharmacy = await PharmacyService.updatePharmacy(req.user._id, req.body);
  sendSuccess(res, 200, { pharmacy });
};

exports.addMedicine = async (req, res) => {
  const medicine = await PharmacyService.addMedicine(req.body);
  sendSuccess(res, 201, { medicine });
};

exports.updateMedicine = async (req, res) => {
  const medicine = await PharmacyService.updateMedicine(req.params.id, req.body);
  sendSuccess(res, 200, { medicine });
};

exports.deleteMedicine = async (req, res) => {
  await PharmacyService.deleteMedicine(req.params.id);
  sendSuccess(res, 200, { message: 'Medicine deleted' });
};

exports.getInventory = async (req, res) => {
  const inventory = await PharmacyService.getInventory(req.user.pharmacy);
  sendSuccess(res, 200, { inventory });
};

exports.addStock = async (req, res) => {
  const stock = await PharmacyService.addStock(req.user.pharmacy, req.body);
  sendSuccess(res, 201, { stock });
};

exports.updateStock = async (req, res) => {
  const stock = await PharmacyService.updateStock(req.params.id, req.body);
  sendSuccess(res, 200, { stock });
};

exports.deleteStock = async (req, res) => {
  await PharmacyService.deleteStock(req.params.id);
  sendSuccess(res, 200, { message: 'Stock deleted' });
};
