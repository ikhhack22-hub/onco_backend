const mongoose = require("mongoose");
const Transfer = require("../models/transfersModel");
const Drug = require("../models/drugsModel");
const Hospital = require("../models/hospitalsModel");
const Lot = require("../models/lotsModel");
const Stock = require("../models/stocksModel");
const StockMovement = require("../models/stockMovementModel");
const {
  OWN_STOCK_ROLES,
  NATIONAL_READ_ROLES,
  getOwnHospitalId,
  missingOwnHospitalMessage,
  assertCanManage,
} = require("../utils/stockScope");

const isValidId = (id) => mongoose.isValidObjectId(id);

const isParticipant = (transfer, hospitalId) => {
  if (!hospitalId) return false;
  const from = (transfer.fromHospital._id || transfer.fromHospital).toString();
  const to = (transfer.toHospital._id || transfer.toHospital).toString();
  return from === hospitalId || to === hospitalId;
};

const resolveScope = (req) => {
  if (OWN_STOCK_ROLES.includes(req.user.role)) {
    const own = getOwnHospitalId(req);
    if (!own) return { error: { status: 403, message: missingOwnHospitalMessage(req.user.role) } };
    return { hospital: own, scoped: true };
  }
  if (req.user.role === "oncologue") {
    const own = getOwnHospitalId(req);
    if (own) return { hospital: own, scoped: true };
    return { hospital: null, scoped: false };
  }
  if (NATIONAL_READ_ROLES.includes(req.user.role)) {
    return { hospital: null, scoped: false };
  }
  return { error: { status: 403, message: "Access denied." } };
};

const populateTransfer = (query) =>
  query
    .populate("fromHospital")
    .populate("toHospital")
    .populate("drug")
    .populate("lot")
    .populate("requestedBy", "name email role")
    .populate("validatedBy", "name email role")
    .populate("dispatchedBy", "name email role")
    .populate("receivedBy", "name email role")
    .populate("cancelledBy", "name email role")
    .populate("destinationLot");



const getId = (val) => (val && val._id ? val._id.toString() : val ? val.toString() : null);

// @desc    Create transfer (request/proposal)
// @route   POST /api/transfers
// @access  Admin, Pharmacien (own hospital), PCH (central depot) - own stock must be participant
exports.createTransfer = async (req, res, next) => {
  try {
    const permErr = assertCanManage(req);
    if (permErr) return res.status(permErr.status).json({ status: "fail", message: permErr.message });

    const { fromHospital, toHospital, drug, lot, quantity, status, note } = req.body;

    if (!fromHospital || !toHospital || !drug || !lot || quantity === undefined) {
      return res.status(400).json({
        status: "fail",
        message: "fromHospital, toHospital, drug, lot, and quantity are required.",
      });
    }

    if (!isValidId(fromHospital) || !isValidId(toHospital) || !isValidId(drug) || !isValidId(lot)) {
      return res.status(400).json({ status: "fail", message: "Invalid fromHospital, toHospital, drug, or lot ID." });
    }

    if (fromHospital.toString() === toHospital.toString()) {
      return res.status(400).json({ status: "fail", message: "fromHospital and toHospital must be different." });
    }

    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ status: "fail", message: "Quantity must be a number greater than 0." });
    }

    const allowedInitialStatuses = ["PENDING", "PROPOSED"];
    const finalStatus = status ? String(status).toUpperCase() : "PENDING";
    if (!allowedInitialStatuses.includes(finalStatus)) {
      return res.status(400).json({ status: "fail", message: "Initial status must be PENDING or PROPOSED." });
    }

    // Own-stock roles must have their hospital / central depot involved
    if (OWN_STOCK_ROLES.includes(req.user.role)) {
      const own = getOwnHospitalId(req);
      if (!own) return res.status(403).json({ status: "fail", message: missingOwnHospitalMessage(req.user.role) });
      if (fromHospital.toString() !== own && toHospital.toString() !== own) {
        return res.status(403).json({
          status: "fail",
          message: "Access denied: you can only create transfers involving your own stock.",
        });
      }
    }

    const [fromExists, toExists, drugExists, lotDoc] = await Promise.all([
      Hospital.findById(fromHospital),
      Hospital.findById(toHospital),
      Drug.findById(drug),
      Lot.findById(lot),
    ]);

    if (!fromExists) return res.status(404).json({ status: "fail", message: "Source hospital not found." });
    if (!toExists) return res.status(404).json({ status: "fail", message: "Destination hospital not found." });
    if (!drugExists) return res.status(404).json({ status: "fail", message: "Drug not found." });
    if (!lotDoc) return res.status(404).json({ status: "fail", message: "Lot not found." });

    // Lot must belong to source hospital and match drug
    if (lotDoc.hospital.toString() !== fromHospital.toString()) {
      return res.status(400).json({ status: "fail", message: "Lot does not belong to the source hospital." });
    }
    if (lotDoc.drug.toString() !== drug.toString()) {
      return res.status(400).json({ status: "fail", message: "Lot does not match the specified drug." });
    }

    if (qty > lotDoc.quantity) {
      return res.status(400).json({
        status: "fail",
        message: `Requested quantity (${qty}) exceeds available lot quantity (${lotDoc.quantity}).`,
      });
    }

    const transfer = await Transfer.create({
      fromHospital,
      toHospital,
      drug,
      lot,
      quantity: qty,
      status: finalStatus,
      note: note ? String(note).trim() : null,
      requestedBy: req.user._id, // always from authenticated user
      validatedBy: null,
      receivedBy: null,
      dispatchedBy: null,
      cancelledBy: null,
    });

    const populated = await populateTransfer(Transfer.findById(transfer._id));
    res.status(201).json({ status: "success", data: populated });
  } catch (err) {
    next(err);
  }
};

// @desc    Get all transfers
// @route   GET /api/transfers
// @access  Admin (national), Pharmacien (own hospital), PCH (central depot), Oncologue (relevant), Administration (read)
exports.getTransfers = async (req, res, next) => {
  try {
    const scope = resolveScope(req);
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    const filter = {};
    if (scope.scoped && scope.hospital) {
      filter.$or = [{ fromHospital: scope.hospital }, { toHospital: scope.hospital }];
    }

    if (req.query.status) {
      const status = String(req.query.status).toUpperCase();
      if (!["PENDING", "PROPOSED", "VALIDATED", "IN_TRANSIT", "COMPLETED", "CANCELLED"].includes(status)) {
        return res.status(400).json({ status: "fail", message: "Invalid status filter." });
      }
      filter.status = status;
    }
    if (req.query.hospital) {
      if (!isValidId(req.query.hospital)) return res.status(400).json({ status: "fail", message: "Invalid hospital ID." });
      const requested = req.query.hospital.toString();
      if (scope.scoped && scope.hospital && requested !== scope.hospital) {
        return res.status(403).json({ status: "fail", message: "Access denied for this hospital filter." });
      }
      filter.$and = [...(filter.$and || []), { $or: [{ fromHospital: requested }, { toHospital: requested }] }];
    }
    if (req.query.drug) {
      if (!isValidId(req.query.drug)) return res.status(400).json({ status: "fail", message: "Invalid drug ID." });
      filter.drug = req.query.drug;
    }

    const transfers = await populateTransfer(Transfer.find(filter)).sort("-createdAt");
    res.status(200).json({ status: "success", results: transfers.length, data: transfers });
  } catch (err) {
    next(err);
  }
};

// @desc    Get one transfer
// @route   GET /api/transfers/:id
// @access  Admin (national), Pharmacien/PCH (own stock participant), Oncologue (relevant), Administration (read)
exports.getTransfer = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ status: "fail", message: "Invalid transfer ID." });
    }

    const transfer = await populateTransfer(Transfer.findById(req.params.id));
    if (!transfer) return res.status(404).json({ status: "fail", message: "Transfer not found." });

    const scope = resolveScope(req);
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });
    if (scope.scoped && scope.hospital && !isParticipant(transfer, scope.hospital)) {
      return res.status(403).json({ status: "fail", message: "Access denied for this transfer." });
    }

    res.status(200).json({ status: "success", data: transfer });
  } catch (err) {
    next(err);
  }
};

const ensureManageAccess = (req, transfer) => {
  const permErr = assertCanManage(req);
  if (permErr) return permErr;
  if (OWN_STOCK_ROLES.includes(req.user.role)) {
    const own = getOwnHospitalId(req);
    if (!own) return { status: 403, message: missingOwnHospitalMessage(req.user.role) };
    if (!isParticipant(transfer, own)) {
      return { status: 403, message: "Access denied for this transfer." };
    }
  }
  return null;
};

// @desc    Validate transfer (PENDING/PROPOSED -> VALIDATED)
// @route   PATCH /api/transfers/:id/validate
// @access  Admin, Pharmacien (participant), PCH (own depot participant)
exports.validateTransfer = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ status: "fail", message: "Invalid transfer ID." });
    const transfer = await Transfer.findById(req.params.id);
    if (!transfer) return res.status(404).json({ status: "fail", message: "Transfer not found." });

    const accessErr = ensureManageAccess(req, transfer);
    if (accessErr) return res.status(accessErr.status).json({ status: "fail", message: accessErr.message });

    if (["COMPLETED", "CANCELLED"].includes(transfer.status)) {
      return res.status(400).json({ status: "fail", message: `Cannot validate transfer with status ${transfer.status}.` });
    }
    if (!["PENDING", "PROPOSED"].includes(transfer.status)) {
      return res.status(400).json({ status: "fail", message: `Cannot validate transfer with status ${transfer.status}.` });
    }

    transfer.status = "VALIDATED";
    transfer.validatedBy = req.user._id;
    transfer.validatedAt = new Date();
    if (req.body && req.body.note !== undefined) transfer.note = req.body.note === null ? null : String(req.body.note).trim();
    await transfer.save();

    const populated = await populateTransfer(Transfer.findById(transfer._id));
    res.status(200).json({ status: "success", data: populated });
  } catch (err) {
    next(err);
  }
};

// @desc    Dispatch transfer (VALIDATED -> IN_TRANSIT) and deduct source inventory
// @route   PATCH /api/transfers/:id/dispatch
// @access  Admin, Pharmacien (source hospital only), PCH (central depot as source only)
exports.dispatchTransfer = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ status: "fail", message: "Invalid transfer ID." });

    // Pre-check for access/role (no mutation yet)
    const existing = await Transfer.findById(req.params.id);
    if (!existing) return res.status(404).json({ status: "fail", message: "Transfer not found." });

    const accessErr = ensureManageAccess(req, existing);
    if (accessErr) return res.status(accessErr.status).json({ status: "fail", message: accessErr.message });

    // Only the source hospital / central depot owner (or admin) can dispatch
    if (OWN_STOCK_ROLES.includes(req.user.role)) {
      const own = getOwnHospitalId(req);
      if (!own) return res.status(403).json({ status: "fail", message: missingOwnHospitalMessage(req.user.role) });
      if (getId(existing.fromHospital) !== own) {
        return res.status(403).json({ status: "fail", message: "Only the source stock owner can dispatch this transfer." });
      }
    }

    if (existing.status === "IN_TRANSIT") {
      return res.status(409).json({ status: "fail", message: "Transfer is already in transit (already dispatched)." });
    }
    if (["COMPLETED", "CANCELLED"].includes(existing.status)) {
      return res.status(400).json({ status: "fail", message: `Cannot dispatch transfer with status ${existing.status}.` });
    }
    if (existing.status !== "VALIDATED") {
      return res.status(400).json({ status: "fail", message: `Cannot dispatch transfer with status ${existing.status}. Transfer must be VALIDATED first.` });
    }

    try {
      // Re-read transfer and lock status transition
      const transfer = await Transfer.findOne({ _id: req.params.id, status: "VALIDATED" });
      if (!transfer) {
        const fresh = await Transfer.findById(req.params.id).select("status");
        if (fresh && fresh.status === "IN_TRANSIT") {
          return res.status(409).json({ status: "fail", message: "Transfer is already in transit (already dispatched)." });
        }
        return res.status(409).json({ status: "fail", message: "Transfer cannot be dispatched in its current state." });
      }

      // Re-validate source lot
      const sourceLot = await Lot.findOne({ _id: transfer.lot });
      if (!sourceLot) {
        return res.status(404).json({ status: "fail", message: "Source lot not found." });
      }
      if (getId(sourceLot.hospital) !== getId(transfer.fromHospital)) {
        return res.status(400).json({ status: "fail", message: "Source lot does not belong to the source hospital." });
      }
      if (getId(sourceLot.drug) !== getId(transfer.drug)) {
        return res.status(400).json({ status: "fail", message: "Source lot does not match the transfer drug." });
      }

      // Atomically deduct from source lot (prevents negative/concurrent overdraw)
      const deducted = await Lot.findOneAndUpdate(
        { _id: transfer.lot, hospital: transfer.fromHospital, drug: transfer.drug, quantity: { $gte: transfer.quantity } },
        { $inc: { quantity: -transfer.quantity } },
        { returnDocument: "after", runValidators: true }
      );
      if (!deducted) {
        const current = await Lot.findOne({ _id: transfer.lot }).select("quantity");
        return res.status(409).json({
          status: "fail",
          message: `Insufficient source lot quantity. Available: ${current ? current.quantity : 0}, requested: ${transfer.quantity}.`,
        });
      }

      // Ensure source Stock record exists
      await Stock.updateOne(
        { drug: transfer.drug, hospital: transfer.fromHospital },
        { $setOnInsert: { drug: transfer.drug, hospital: transfer.fromHospital, monthlyConsumption: 0 } },
        { upsert: true }
      );

      // Create OUT movement (source hospital) - same transaction
      const now = new Date();
      await StockMovement.create([
        {
          drug: transfer.drug,
          hospital: transfer.fromHospital,
          lot: sourceLot._id,
          type: "OUT",
          quantity: transfer.quantity,
          previousQuantity: null,
          actualQuantity: null,
          difference: null,
          reason: `Transfer ${transfer._id.toString()} dispatch (${sourceLot.batchNumber}) - OUT to destination hospital`,
          performedBy: req.user._id,
          movementDate: now,
        },
      ], { ordered: true });

      // Update transfer to IN_TRANSIT only after deduction + movement succeed
      transfer.status = "IN_TRANSIT";
      transfer.dispatchedBy = req.user._id;
      transfer.dispatchedAt = now;
      if (req.body && req.body.note !== undefined) transfer.note = req.body.note === null ? null : String(req.body.note).trim();
      await transfer.save();


      const populated = await populateTransfer(Transfer.findById(transfer._id));
      return res.status(200).json({ status: "success", data: populated });
    } catch (err) {
      throw err;
    }
  } catch (err) {
    next(err);
  }
};

// @desc    Cancel transfer
// @route   PATCH /api/transfers/:id/cancel
// @access  Admin, Pharmacien/PCH (own stock participant)
exports.cancelTransfer = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ status: "fail", message: "Invalid transfer ID." });
    const transfer = await Transfer.findById(req.params.id);
    if (!transfer) return res.status(404).json({ status: "fail", message: "Transfer not found." });

    const accessErr = ensureManageAccess(req, transfer);
    if (accessErr) return res.status(accessErr.status).json({ status: "fail", message: accessErr.message });

    if (["COMPLETED", "CANCELLED"].includes(transfer.status)) {
      return res.status(400).json({ status: "fail", message: `Cannot cancel transfer with status ${transfer.status}.` });
    }

    // IN_TRANSIT transfers were already dispatched (source inventory deducted).
    // Do not silently restore inventory or delete movement records.
    if (transfer.status === "IN_TRANSIT") {
      return res.status(409).json({
        status: "fail",
        message: "Cannot cancel an IN_TRANSIT transfer using this endpoint because source inventory was already deducted at dispatch. A separate safe return workflow is required.",
      });
    }

    if (!["PENDING", "PROPOSED", "VALIDATED"].includes(transfer.status)) {
      return res.status(400).json({ status: "fail", message: `Cannot cancel transfer with status ${transfer.status}.` });
    }

    transfer.status = "CANCELLED";
    transfer.cancelledBy = req.user._id;
    transfer.cancelledAt = new Date();
    if (req.body && req.body.note !== undefined) transfer.note = req.body.note === null ? null : String(req.body.note).trim();
    await transfer.save();

    const populated = await populateTransfer(Transfer.findById(transfer._id));
    res.status(200).json({ status: "success", data: populated });
  } catch (err) {
    next(err);
  }
};

// @desc    Confirm receipt and complete transfer (add destination inventory)
// @route   PATCH /api/transfers/:id/receive
// @access  Admin, Pharmacien (destination hospital only), PCH (central depot as destination only)
exports.receiveTransfer = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ status: "fail", message: "Invalid transfer ID." });

    // Pre-check for access (no mutation yet)
    const existing = await Transfer.findById(req.params.id);
    if (!existing) return res.status(404).json({ status: "fail", message: "Transfer not found." });

    const accessErr = ensureManageAccess(req, existing);
    if (accessErr) return res.status(accessErr.status).json({ status: "fail", message: accessErr.message });

    // Only the destination stock owner (or admin) can confirm receipt
    if (OWN_STOCK_ROLES.includes(req.user.role)) {
      const own = getOwnHospitalId(req);
      if (!own) return res.status(403).json({ status: "fail", message: missingOwnHospitalMessage(req.user.role) });
      if (getId(existing.toHospital) !== own) {
        return res.status(403).json({ status: "fail", message: "Only the destination stock owner can confirm receipt." });
      }
    }

    if (existing.status === "COMPLETED") {
      return res.status(409).json({ status: "fail", message: "Transfer is already completed." });
    }
    if (existing.status === "CANCELLED") {
      return res.status(400).json({ status: "fail", message: "Cannot complete a cancelled transfer." });
    }
    if (existing.status !== "IN_TRANSIT") {
      return res.status(400).json({ status: "fail", message: `Transfer must be IN_TRANSIT before receipt confirmation (current: ${existing.status}).` });
    }
    if (!existing.dispatchedAt || !existing.dispatchedBy) {
      return res.status(409).json({ status: "fail", message: "Transfer cannot be received because dispatch was not recorded." });
    }

    try {
      // Re-read transfer and lock status transition
      const transfer = await Transfer.findOne({ _id: req.params.id, status: "IN_TRANSIT" });
      if (!transfer) {
        const fresh = await Transfer.findById(req.params.id).select("status");
        if (fresh && fresh.status === "COMPLETED") {
          return res.status(409).json({ status: "fail", message: "Transfer is already completed." });
        }
        return res.status(409).json({ status: "fail", message: "Transfer cannot be completed in its current state." });
      }
      if (!transfer.dispatchedAt || !transfer.dispatchedBy) {
        return res.status(409).json({ status: "fail", message: "Transfer cannot be received because dispatch was not recorded." });
      }

      // Re-validate source lot reference (for batch/expiry info; do NOT deduct again)
      const sourceLot = await Lot.findOne({ _id: transfer.lot });
      if (!sourceLot) {
        return res.status(404).json({ status: "fail", message: "Source lot not found." });
      }
      if (getId(sourceLot.drug) !== getId(transfer.drug)) {
        return res.status(400).json({ status: "fail", message: "Source lot does not match the transfer drug." });
      }

      // Find destination lot by drug + toHospital + original batchNumber
      let destLot = await Lot.findOne({
        drug: transfer.drug,
        hospital: transfer.toHospital,
        batchNumber: sourceLot.batchNumber,
      });

      if (destLot) {
        // Verify expiryDate matches source batch
        if (new Date(destLot.expiryDate).getTime() !== new Date(sourceLot.expiryDate).getTime()) {
          return res.status(409).json({
            status: "fail",
            message: "Destination lot exists with same batch number but a different expiry date. Manual reconciliation required.",
          });
        }
        destLot = await Lot.findOneAndUpdate(
          { _id: destLot._id },
          { $inc: { quantity: transfer.quantity } },
          { returnDocument: "after", runValidators: true }
        );
      } else {
        // Create new destination lot with original batchNumber/expiryDate
        const createdLots = await Lot.create([
          {
            drug: transfer.drug,
            hospital: transfer.toHospital,
            batchNumber: sourceLot.batchNumber,
            quantity: transfer.quantity,
            expiryDate: sourceLot.expiryDate,
          },
        ]);
        destLot = createdLots[0];
      }

      // Ensure destination Stock record exists
      await Stock.updateOne(
        { drug: transfer.drug, hospital: transfer.toHospital },
        { $setOnInsert: { drug: transfer.drug, hospital: transfer.toHospital, monthlyConsumption: 0 } },
        { upsert: true }
      );

      // Create IN movement (destination hospital) - same transaction
      const now = new Date();
      await StockMovement.create([
        {
          drug: transfer.drug,
          hospital: transfer.toHospital,
          lot: destLot._id,
          type: "IN",
          quantity: transfer.quantity,
          previousQuantity: null,
          actualQuantity: null,
          difference: null,
          reason: `Transfer ${transfer._id.toString()} receipt (${sourceLot.batchNumber}) - IN from source hospital`,
          performedBy: req.user._id,
          movementDate: now,
        },
      ], { ordered: true });

      // Complete transfer only after destination inventory + movement succeed
      transfer.status = "COMPLETED";
      transfer.receivedBy = req.user._id;
      transfer.receivedAt = now;
      transfer.completedAt = now;
      transfer.destinationLot = destLot._id;
      if (req.body && req.body.note !== undefined) transfer.note = req.body.note === null ? null : String(req.body.note).trim();
      await transfer.save();


      const populated = await populateTransfer(Transfer.findById(transfer._id));
      return res.status(200).json({ status: "success", data: populated });
    } catch (err) {
      throw err;
    }
  } catch (err) {
    next(err);
  }
};
