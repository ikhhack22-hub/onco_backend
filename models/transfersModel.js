const mongoose = require("mongoose");

/**
 * Transfer model (inter-hospital exchange)
 *
 * Lifecycle:
 * PENDING -> PROPOSED | VALIDATED | CANCELLED
 * PROPOSED -> VALIDATED | CANCELLED
 * VALIDATED -> IN_TRANSIT | CANCELLED
 * IN_TRANSIT -> COMPLETED (no normal cancel after dispatch; inventory already deducted)
 * COMPLETED / CANCELLED -> terminal (no further changes)
 *
 * Business rules (enforced in controller):
 * - fromHospital is the supplier hospital; toHospital is the destination/requesting hospital.
 * - The referenced lot must belong to fromHospital and match the drug.
 * - Quantity must be > 0 and <= available source lot quantity at creation.
 * - No arbitrary status changes; only explicit action endpoints.
 * - DISPATCH (VALIDATED -> IN_TRANSIT): atomically deducts source lot quantity and creates OUT movement in ONE transaction.
 * - RECEIVE (IN_TRANSIT -> COMPLETED): atomically adds destination lot quantity (or creates destination lot) and creates IN movement in ONE transaction. Does NOT deduct source again.
 * - COMPLETED is only reached through destination-hospital receipt confirmation.
 * - IN_TRANSIT cannot be cancelled via normal cancel endpoint (source already deducted). A separate safe return workflow would be required.
 * - Transfers are never physically deleted (audit/history).
 */
const transferSchema = new mongoose.Schema(
  {
    fromHospital: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Hospital",
      required: [true, "Source hospital (fromHospital) is required"],
    },
    toHospital: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Hospital",
      required: [true, "Destination hospital (toHospital) is required"],
    },
    drug: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Drug",
      required: [true, "Drug is required"],
    },
    lot: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Lot",
      required: [true, "Lot is required"],
    },
    quantity: {
      type: Number,
      required: [true, "Quantity is required"],
      min: [0.01, "Quantity must be greater than zero"],
    },
    status: {
      type: String,
      enum: ["PENDING", "PROPOSED", "VALIDATED", "IN_TRANSIT", "COMPLETED", "CANCELLED"],
      default: "PENDING",
    },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    validatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    validatedAt: {
      type: Date,
      default: null,
    },
    dispatchedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    dispatchedAt: {
      type: Date,
      default: null,
    },
    receivedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    receivedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    destinationLot: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Lot",
      default: null,
    },
    note: {
      type: String,
      trim: true,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

transferSchema.index({ fromHospital: 1, toHospital: 1, createdAt: -1 });
transferSchema.index({ status: 1, createdAt: -1 });

const Transfer = mongoose.model("Transfer", transferSchema);

module.exports = Transfer;
