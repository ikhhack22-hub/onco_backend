const mongoose = require("mongoose");

const hospitalSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Hospital name is required"],
      trim: true,
    },
    city: {
      type: String,
      required: [true, "City is required"],
      trim: true,
    },
    region: {
      type: String,
      required: [true, "Region is required"],
      enum: ["Centre", "Ouest", "Est", "Sud"],
    },
    kind: {
      type: String,
      required: [true, "Facility type is required"],
      enum: ["CHU", "EPH", "EHS", "CAC", "Autres"],
    },
    wilaya: {
      type: String,
      required: [true, "Wilaya is required"],
      trim: true,
    },
    services: {
      type: String,
      default: null,
      trim: true,
    },
    address: {
      type: String,
      default: null,
      trim: true,
    },
    active: {
      type: Boolean,
      default: true,
    },
    demoSlot: {
      type: Number,
      default: null,
    },
    // Marks the dedicated central depot owned by the PCH (not a care facility).
    isPchDepot: {
      type: Boolean,
      default: false,
      index: {
        unique: true,
        partialFilterExpression: { isPchDepot: true },
      },
    },
  },
  { timestamps: true }
);

const Hospital = mongoose.model("Hospital", hospitalSchema);

module.exports = Hospital;
