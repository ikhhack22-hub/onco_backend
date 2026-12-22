const mongoose = require("mongoose");
const Need = require("../models/needsModel");
const Hospital = require("../models/hospitalsModel");
const Drug = require("../models/drugsModel");
const Lot = require("../models/lotsModel");
const Stock = require("../models/stocksModel");
const StockMovement = require("../models/stockMovementModel");

const isValidId = (id) => mongoose.isValidObjectId(id);

const escapeRegex = (value) =>
  String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const populateNeed = (query) =>
  query
    .populate("hospital")
    .populate("createdBy", "name email role")
    .populate("transmittedBy", "name email role")
    .populate("plannedBy", "name email role")
    .populate("fulfilledBy", "name email role");

const { getOwnHospitalId } = require("../utils/stockScope");

const normalizeRequestedHospital = (requestedHospital) => {
  if (requestedHospital === undefined || requestedHospital === null) return null;
  const v = String(requestedHospital).trim();
  if (!v || v === "all") return null;
  return v;
};

const resolveHospitalScope = (req, requestedHospital) => {
  const requested = normalizeRequestedHospital(requestedHospital);
  if (req.user.role === "pharmacien") {
    const own = getOwnHospitalId(req);
    if (!own) {
      return { error: { status: 403, message: "User has no assigned hospital." } };
    }
    if (requested && requested.toString() !== own) {
      return { error: { status: 403, message: "Access denied: you can only access your assigned hospital." } };
    }
    return { hospital: own };
  }

  if (req.user.role === "oncologue") {
    const own = getOwnHospitalId(req);
    if (own) {
      if (requested && requested.toString() !== own) {
        return { error: { status: 403, message: "Access denied: you can only access your assigned hospital." } };
      }
      return { hospital: own };
    }
    // No assigned hospital: allow reading with an optional explicit filter.
    return { hospital: requested };
  }

  // PCH/admin/administration: national visibility (PCH is depot owner, not a care hospital).
  if (["admin", "pch", "administration"].includes(req.user.role)) {
    return { hospital: requested };
  }

  return { error: { status: 403, message: "Access denied." } };
};

// @desc    Create need/request
// @route   POST /api/needs
// @access  Admin, Oncologue (own hospital)
exports.createNeed = async (req, res, next) => {
  try {
    if (!["admin", "oncologue"].includes(req.user.role)) {
      return res.status(403).json({ status: "fail", message: "You do not have permission to create needs." });
    }

    let { hospital, dci, dosage, quantity, dueDate, localization, protocol, cycles } = req.body;

    if (req.user.role === "oncologue") {
      hospital = getOwnHospitalId(req);
    }

    if (!hospital || !isValidId(hospital)) {
      return res.status(400).json({ status: "fail", message: "Valid hospital is required." });
    }

    const scope = resolveHospitalScope(req, hospital);
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    const hospitalExists = await Hospital.findById(hospital);
    if (!hospitalExists) return res.status(404).json({ status: "fail", message: "Hospital not found." });

    const need = await Need.create({
      hospital,
      dci: String(dci).trim(),
      dosage: String(dosage).trim(),
      quantity: Number(quantity),
      dueDate: new Date(dueDate),
      localization: localization ? String(localization).trim() : null,
      protocol: protocol ? String(protocol).trim() : null,
      cycles: cycles === undefined || cycles === null || cycles === "" ? null : Number(cycles),
      status: "Déclaré",
      createdBy: req.user._id,
    });

    const populated = await populateNeed(Need.findById(need._id));

    res.status(201).json({ status: "success", data: populated });
  } catch (err) {
    next(err);
  }
};

// @desc    Get needs
// @route   GET /api/needs
// @access  Admin, Pharmacien (own hospital), Oncologue (own hospital), PCH, Administration
exports.getNeeds = async (req, res, next) => {
  try {
    const requestedHospital = req.query.hospital;
    if (requestedHospital && !isValidId(requestedHospital)) {
      return res.status(400).json({ status: "fail", message: "Invalid hospital ID." });
    }

    const scope = resolveHospitalScope(req, requestedHospital);
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    const filter = {};
    if (scope.hospital) filter.hospital = scope.hospital;
    if (req.query.status) filter.status = req.query.status;

    const needs = await populateNeed(Need.find(filter)).sort("-createdAt");

    res.status(200).json({ status: "success", results: needs.length, data: needs });
  } catch (err) {
    next(err);
  }
};

// @desc    Get one need
// @route   GET /api/needs/:id
// @access  Authenticated scoped roles
exports.getNeed = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ status: "fail", message: "Invalid need ID." });
    }

    const need = await populateNeed(Need.findById(req.params.id));

    if (!need) return res.status(404).json({ status: "fail", message: "Need not found." });

    const scope = resolveHospitalScope(req, (need.hospital._id || need.hospital).toString());
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    res.status(200).json({ status: "success", data: need });
  } catch (err) {
    next(err);
  }
};

// @desc    Transmit need to PCH (Déclaré -> Transmis à la PCH)
// @route   PATCH /api/needs/:id/transmit
// @access  Admin, Pharmacien (own hospital)
exports.transmitNeed = async (req, res, next) => {
  try {
    if (!["admin", "pharmacien"].includes(req.user.role)) {
      return res.status(403).json({ status: "fail", message: "You do not have permission to transmit needs." });
    }
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ status: "fail", message: "Invalid need ID." });
    }

    const need = await Need.findById(req.params.id);
    if (!need) return res.status(404).json({ status: "fail", message: "Need not found." });

    const scope = resolveHospitalScope(req, need.hospital.toString());
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    if (need.status !== "Déclaré") {
      return res.status(400).json({ status: "fail", message: `Only Déclaré needs can be transmitted (current: ${need.status}).` });
    }

    need.status = "Transmis à la PCH";
    need.transmittedBy = req.user._id;
    need.transmittedAt = new Date();
    await need.save();

    const populated = await populateNeed(Need.findById(need._id));

    res.status(200).json({ status: "success", data: populated });
  } catch (err) {
    next(err);
  }
};

// @desc    Plan need (Transmis à la PCH -> Planifié)
// @route   PATCH /api/needs/:id/plan
// @access  Admin, PCH
exports.planNeed = async (req, res, next) => {
  try {
    if (!["admin", "pch"].includes(req.user.role)) {
      return res.status(403).json({ status: "fail", message: "You do not have permission to plan needs." });
    }
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ status: "fail", message: "Invalid need ID." });
    }

    const need = await Need.findById(req.params.id);
    if (!need) return res.status(404).json({ status: "fail", message: "Need not found." });

    if (need.status !== "Transmis à la PCH") {
      return res.status(400).json({ status: "fail", message: `Only needs transmitted to PCH can be planned (current: ${need.status}).` });
    }

    const plannedDate = new Date(req.body.plannedDate);
    if (Number.isNaN(plannedDate.getTime())) {
      return res.status(400).json({ status: "fail", message: "plannedDate must be a valid date." });
    }

    need.status = "Planifié";
    need.plannedDate = plannedDate;
    need.plannedBy = req.user._id;
    need.plannedAt = new Date();
    await need.save();

    const populated = await populateNeed(Need.findById(need._id));

    res.status(200).json({ status: "success", data: populated });
  } catch (err) {
    next(err);
  }
};

// @desc    Fulfill (dispense) a need from the pharmacist's own hospital stock
// @route   PATCH /api/needs/:id/fulfill
// @access  Admin, Pharmacien (own hospital)
exports.fulfillNeed = async (req, res, next) => {
  try {
    if (!["admin", "pharmacien"].includes(req.user.role)) {
      return res.status(403).json({ status: "fail", message: "You do not have permission to fulfill needs." });
    }
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ status: "fail", message: "Invalid need ID." });
    }

    const need = await Need.findById(req.params.id);
    if (!need) return res.status(404).json({ status: "fail", message: "Need not found." });

    const needHospital = need.hospital._id ? need.hospital._id.toString() : need.hospital.toString();
    const scope = resolveHospitalScope(req, needHospital);
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    if (need.status !== "Déclaré") {
      return res.status(400).json({
        status: "fail",
        message: `Only Déclaré needs can be fulfilled (current: ${need.status}).`,
      });
    }

    const qty = req.body && req.body.quantity !== undefined ? Number(req.body.quantity) : Number(need.quantity);
    if (!Number.isFinite(qty) || qty <= 0 || qty > Number(need.quantity)) {
      return res.status(400).json({ status: "fail", message: "Quantity must be between 1 and the requested need quantity." });
    }

    const drug = await Drug.findOne({
      dci: new RegExp(`^${escapeRegex(need.dci)}$`, "i"),
      dosage: new RegExp(`^${escapeRegex(need.dosage)}$`, "i"),
    });
    if (!drug) {
      return res.status(404).json({
        status: "fail",
        message: "No drug in the catalog matches this need's DCI and dosage.",
      });
    }

    let lot;
    if (req.body && req.body.lot) {
      if (!isValidId(req.body.lot)) {
        return res.status(400).json({ status: "fail", message: "Invalid lot ID." });
      }
      lot = await Lot.findOne({ _id: req.body.lot, hospital: needHospital, drug: drug._id });
      if (!lot) {
        return res.status(404).json({ status: "fail", message: "Lot not found in your hospital stock for this drug." });
      }
    } else {
      // Earliest expiry first (FEFO) among lots with enough quantity.
      const lots = await Lot.find({ hospital: needHospital, drug: drug._id, quantity: { $gte: qty } })
        .sort({ expiryDate: 1 });
      lot = lots[0];
    }
    if (!lot) {
      return res.status(409).json({
        status: "fail",
        message: "Insufficient stock in your hospital to fulfill this need. Transmit it to the PCH instead.",
      });
    }

    // Atomically deduct without a MongoDB transaction (consistent with stock movements/transfers).
    const updatedLot = await Lot.findOneAndUpdate(
      { _id: lot._id, hospital: needHospital, drug: drug._id, quantity: { $gte: qty } },
      { $inc: { quantity: -qty } },
      { returnDocument: "after", runValidators: true }
    );
    if (!updatedLot) {
      return res.status(409).json({ status: "fail", message: "Insufficient stock (concurrent modification). Please retry." });
    }

    await Stock.updateOne(
      { drug: drug._id, hospital: needHospital },
      { $setOnInsert: { drug: drug._id, hospital: needHospital, monthlyConsumption: 0 } },
      { upsert: true }
    );
    await StockMovement.create({
      drug: drug._id,
      hospital: needHospital,
      lot: lot._id,
      type: "OUT",
      quantity: qty,
      reason: `Need ${need._id.toString()} dispensed to oncology`,
      performedBy: req.user._id,
      movementDate: new Date(),
    });

    need.status = "Livré";
    need.fulfilledBy = req.user._id;
    need.fulfilledAt = new Date();
    need.fulfilledQuantity = qty;
    need.fulfilledLot = lot._id;
    await need.save();

    const populated = await populateNeed(Need.findById(need._id));

    res.status(200).json({ status: "success", data: populated });
  } catch (err) {
    next(err);
  }
};
