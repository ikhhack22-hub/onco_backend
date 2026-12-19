const mongoose = require("mongoose");

const stockSchema = new mongoose.Schema(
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
    monthlyConsumption: {
      type: Number,
      required: [true, "Monthly consumption is required"],
      min: [0, "Monthly consumption cannot be negative"],
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// One stock record per drug per hospital
stockSchema.index({ drug: 1, hospital: 1 }, { unique: true });

const Stock = mongoose.model("Stock", stockSchema);

module.exports = Stock;
