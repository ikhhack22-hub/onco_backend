const Hospital = require("../models/hospitalsModel");

const PCH_DEPOT_NAME = "Dépôt central PCH";

// Ensures exactly one central PCH depot exists. All PCH users are assigned to it
// so their lots/stocks/movements/transfers can be scoped from the JWT like a
// pharmacist's hospital, without introducing a separate ownership model.
const ensurePchDepot = async () => {
  const existing = await Hospital.findOne({ isPchDepot: true });
  if (existing) return existing;

  try {
    return await Hospital.create({
      name: PCH_DEPOT_NAME,
      city: "Alger",
      region: "Centre",
      kind: "Autres",
      wilaya: "Alger",
      services: "Pharmacie centrale des hôpitaux",
      address: null,
      active: true,
      isPchDepot: true,
    });
  } catch (err) {
    // Handle a concurrent bootstrap creating the depot at the same time.
    if (err.code === 11000) return Hospital.findOne({ isPchDepot: true });
    throw err;
  }
};

module.exports = { ensurePchDepot, PCH_DEPOT_NAME };
