const Hospital = require("../models/hospitalsModel");
const { setPchDepotId } = require("./stockScope");

const PCH_DEPOT_NAME = "Dépôt central PCH";

// Ensures exactly one central PCH depot exists. PCH users own this depot for
// stock scoping, but they do NOT belong to a care hospital.
const ensurePchDepot = async () => {
  let existing = await Hospital.findOne({ isPchDepot: true });
  if (!existing) {
    try {
      existing = await Hospital.create({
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
      if (err.code === 11000) existing = await Hospital.findOne({ isPchDepot: true });
      else throw err;
    }
  }
  if (existing) setPchDepotId(existing._id);
  return existing;
};

module.exports = { ensurePchDepot, PCH_DEPOT_NAME };
