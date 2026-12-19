const mongoose = require("mongoose");

const drugSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Drug commercial name is required"],
      trim: true,
    },
    dci: {
      type: String,
      required: [true, "DCI (active substance) is required"],
      trim: true,
    },
    dosage: {
      type: String,
      required: [true, "Dosage is required"],
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

const Drug = mongoose.model("Drug", drugSchema);

module.exports = Drug;
