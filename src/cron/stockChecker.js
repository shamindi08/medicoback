const PharmacyStock = require('../models/PharmacyStock');
const Pharmacy = require('../models/Pharmacy');
const User = require('../models/User');
const Medicine = require('../models/Medicine');
const EmailService = require('../services/emailService');
const { LOW_STOCK_THRESHOLD } = require('../config');

async function checkLowStock() {
  console.log('Running low stock check...');

  const lowStocks = await PharmacyStock.find({ quantity: { $lte: LOW_STOCK_THRESHOLD } })
    .populate('pharmacy medicine');

  const groupedByPharmacy = {};
  for (const stock of lowStocks) {
    const pharmacyId = stock.pharmacy._id.toString();
    if (!groupedByPharmacy[pharmacyId]) {
      groupedByPharmacy[pharmacyId] = {
        pharmacy: stock.pharmacy,
        items: []
      };
    }
    groupedByPharmacy[pharmacyId].items.push({
      medicineName: stock.medicine.name,
      quantity: stock.quantity
    });
  }

  for (const pharmacyId in groupedByPharmacy) {
    const { pharmacy, items } = groupedByPharmacy[pharmacyId];
    const owner = await User.findById(pharmacy.owner);

    if (owner) {
      for (const item of items) {
        await EmailService.sendEmail(
          owner.email,
          'Low Stock Warning',
          'pharmacy_owner_low_stock.html',
          item
        );
      }
    }
  }

  console.log('Low stock check completed.');
}

module.exports = checkLowStock;
