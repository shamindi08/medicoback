const Pharmacy = require('../models/Pharmacy');
const Medicine = require('../models/Medicine');
const PharmacyStock = require('../models/PharmacyStock');
const User = require('../models/User');
const EmailService = require('./emailService');

class PharmacyService {
  async getPharmacy(ownerId) {
    const pharmacy = await Pharmacy.findOne({ owner: ownerId }).populate('owner');
    return pharmacy;
  }

  async createPharmacy(ownerId, { name, contact, openingHours, location }) {
    const existing = await Pharmacy.findOne({ owner: ownerId });
    if (existing) throw new Error('Pharmacy profile already exists. Use update instead.');

    const pharmacy = await Pharmacy.create({
      owner: ownerId,
      name,
      contact,
      openingHours,
      location: { type: 'Point', coordinates: [location.lng, location.lat] }
    });

    const user = await User.findById(ownerId);
    await EmailService.sendEmail(user.email, 'Pharmacy Created', 'pharmacy_owner_pharmacy_created.html', { pharmacy });
    
    // update user's pharmacy reference
    await User.findByIdAndUpdate(ownerId, { pharmacy: pharmacy._id });
    return pharmacy;
  }

  async updatePharmacy(ownerId, { name, contact, openingHours, location }) {
    const pharmacy = await Pharmacy.findOne({ owner: ownerId });
    if (!pharmacy) throw new Error('Pharmacy profile not found. Create one first.');

    if (name) pharmacy.name = name;
    if (contact) pharmacy.contact = contact;
    if (openingHours) pharmacy.openingHours = openingHours;
    if (location) pharmacy.location = { type: 'Point', coordinates: [location.lng, location.lat] };
    
    await pharmacy.save();
    return pharmacy;
  }

  async addMedicine({ name, description, manufacturer, sku }) {
    const medicine = await Medicine.create({ name, description, manufacturer, sku });
    return medicine;
  }

  async updateMedicine(medicineId, updates) {
    const medicine = await Medicine.findByIdAndUpdate(medicineId, updates, { new: true });
    return medicine;
  }

  async deleteMedicine(medicineId) {
    // Delete all pharmacy stock entries for this medicine
    await PharmacyStock.deleteMany({ medicine: medicineId });
    // Delete the medicine itself
    await Medicine.findByIdAndDelete(medicineId);
  }

  async addStock(pharmacyId, { medicine, quantity, expiry, price }) {
    const stock = await PharmacyStock.create({ pharmacy: pharmacyId, medicine, quantity, expiry, price });
    return stock;
  }

  async updateStock(stockId, updates) {
    const stock = await PharmacyStock.findByIdAndUpdate(stockId, updates, { new: true });
    return stock;
  }

  async getInventory(pharmacyId) {
    const inventory = await PharmacyStock.find({ pharmacy: pharmacyId })
      .populate('medicine')
      .sort({ createdAt: -1 });
    
    // Filter out entries where medicine is null (deleted medicines)
    return inventory
      .filter(item => item.medicine !== null)
      .map(item => ({
        _id: item._id,
        medicine: item.medicine,
        quantity: item.quantity,
        expiry: item.expiry,
        price: item.price,
        status: item.quantity <= 5 ? 'Low Stock' : 'In Stock',
        createdAt: item.createdAt,
        updatedAt: item.updatedAt
      }));
  }

  async deleteStock(stockId) {
    await PharmacyStock.findByIdAndDelete(stockId);
  }
}

module.exports = new PharmacyService();
