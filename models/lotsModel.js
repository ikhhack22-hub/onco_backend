const mongoose = require("mongoose");

const lotSchema = new mongoose.Schema(
  {
    drug: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Drug",
      required: [true, "Drug is required"],
    },
    hospital: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Hospital",
      required: [true, "Hospital is required"],
    },
    batchNumber: {
      type: String,
      required: [true, "Batch/lot number is required"],
      trim: true,
    },
    quantity: {
      type: Number,
      required: [true, "Quantity is required"],
      min: [0, "Quantity cannot be negative"],
    },
    // User-defined level at which an "almost out" alert is raised.
    minQuantity: {
      type: Number,
      min: [0, "Minimum quantity cannot be negative"],
      default: 10,
    },
    expiryDate: {
      type: Date,
      required: [true, "Expiry date is required"],
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate batch numbers for the same drug and hospital
lotSchema.index({ drug: 1, hospital: 1, batchNumber: 1 }, { unique: true });

const Lot = mongoose.model("Lot", lotSchema);

module.exports = Lot;
