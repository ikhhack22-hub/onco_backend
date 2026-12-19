const mongoose = require("mongoose");

const stockMovementSchema = new mongoose.Schema(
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
    lot: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Lot",
      default: null,
    },
    type: {
      type: String,
      required: [true, "Movement type is required"],
      enum: ["IN", "OUT", "ADJUSTMENT"],
    },
    quantity: {
      type: Number,
      required: [true, "Quantity is required"],
      min: [0.01, "Quantity must be greater than zero"],
    },
    previousQuantity: {
      type: Number,
      min: [0, "previousQuantity cannot be negative"],
      default: null,
    },
    actualQuantity: {
      type: Number,
      min: [0, "actualQuantity cannot be negative"],
      default: null,
    },
    difference: {
      type: Number,
      default: null,
    },
    reason: {
      type: String,
      trim: true,
      default: null,
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "performedBy is required"],
    },
    movementDate: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// Improves queries by hospital/drug and recent movement date
stockMovementSchema.index({
  hospital: 1,
  drug: 1,
  movementDate: -1,
});

const StockMovement = mongoose.model("StockMovement", stockMovementSchema);

module.exports = StockMovement;
