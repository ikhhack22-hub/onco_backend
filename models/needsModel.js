const mongoose = require("mongoose");

const needSchema = new mongoose.Schema(
  {
    hospital: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Hospital",
      required: [true, "Need must belong to a hospital."],
    },
    dci: {
      type: String,
      required: [true, "Medicine/DCI is required."],
      trim: true,
    },
    dosage: {
      type: String,
      required: [true, "Dosage/presentation is required."],
      trim: true,
    },
    quantity: {
      type: Number,
      required: [true, "Quantity is required."],
      min: [1, "Quantity must be at least 1."],
    },
    dueDate: {
      type: Date,
      required: [true, "Desired date is required."],
    },
    localization: {
      type: String,
      trim: true,
      default: null,
    },
    protocol: {
      type: String,
      trim: true,
      default: null,
    },
    cycles: {
      type: Number,
      min: [1, "Cycles must be at least 1."],
      default: null,
    },
    status: {
      type: String,
      enum: ["Déclaré", "Transmis à la PCH", "Planifié", "Livré"],
      default: "Déclaré",
    },
    plannedDate: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "createdBy is required."],
    },
    transmittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    transmittedAt: {
      type: Date,
      default: null,
    },
    plannedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    plannedAt: {
      type: Date,
      default: null,
    },
    fulfilledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    fulfilledAt: {
      type: Date,
      default: null,
    },
    fulfilledQuantity: {
      type: Number,
      default: null,
    },
    fulfilledLot: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Lot",
      default: null,
    },
  },
  { timestamps: true }
);

const Need = mongoose.model("Need", needSchema);

module.exports = Need;
