const mongoose = require("mongoose");
const StockMovement = require("../models/stockMovementModel");
const Lot = require("../models/lotsModel");
const Drug = require("../models/drugsModel");
const Hospital = require("../models/hospitalsModel");

const isValidId = (id) => mongoose.isValidObjectId(id);

const getOwnHospitalId = (req) => {
  const h = req.user && req.user.hospital;
  if (!h) return null;
  return h._id ? h._id.toString() : h.toString();
};

const NATIONAL_READ_ROLES = ["admin", "administration", "pch"];

const resolveHospitalScope = (req, requestedHospital) => {
  if (req.user.role === "pharmacien") {
    const own = getOwnHospitalId(req);
    if (!own) {
      return { error: { status: 403, message: "Pharmacist has no assigned hospital." } };
    }
    if (requestedHospital && requestedHospital.toString() !== own) {
      return { error: { status: 403, message: "Access denied: you can only access your assigned hospital." } };
    }
    return { hospital: own };
  }

  if (req.user.role === "oncologue") {
    const own = getOwnHospitalId(req);
    if (own) {
      if (requestedHospital && requestedHospital.toString() !== own) {
        return { error: { status: 403, message: "Access denied: you can only access your assigned hospital." } };
      }
      return { hospital: own };
    }
    return { hospital: requestedHospital || null };
  }

  if (NATIONAL_READ_ROLES.includes(req.user.role)) {
    return { hospital: requestedHospital || null };
  }

  return { error: { status: 403, message: "Access denied." } };
};

const assertCanManage = (req) => {
  if (["admin", "pharmacien"].includes(req.user.role)) return null;
  return { status: 403, message: "You do not have permission to perform this action." };
};

const parseDate = (value) => {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return null;
  return d;
};

// @desc    Create stock movement (applies to lot quantity)
// @route   POST /api/stock-movements
// @access  Admin, Pharmacien (own hospital)
exports.createStockMovement = async (req, res, next) => {
  try {
    const permErr = assertCanManage(req);
    if (permErr) return res.status(permErr.status).json({ status: "fail", message: permErr.message });

    let { drug, hospital, lot, type, quantity, actualQuantity, reason, movementDate } = req.body;

    // Pharmacist hospital is forced from authenticated user (never trusted from body)
    if (req.user.role === "pharmacien") {
      hospital = getOwnHospitalId(req);
    }

    if (!drug || !hospital || !lot || !type) {
      return res.status(400).json({
        status: "fail",
        message: "drug, hospital, lot, and type are required.",
      });
    }

    if (!["IN", "OUT", "ADJUSTMENT"].includes(type)) {
      return res.status(400).json({ status: "fail", message: "type must be IN, OUT, or ADJUSTMENT." });
    }

    if (!isValidId(drug) || !isValidId(hospital) || !isValidId(lot)) {
      return res.status(400).json({ status: "fail", message: "Invalid drug, hospital, or lot ID." });
    }

    const scope = resolveHospitalScope(req, hospital);
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    let parsedMovementDate = new Date();
    if (movementDate !== undefined) {
      parsedMovementDate = parseDate(movementDate);
      if (!parsedMovementDate) {
        return res.status(400).json({ status: "fail", message: "movementDate must be a valid date." });
      }
    }

    const [drugExists, hospitalExists] = await Promise.all([
      Drug.findById(drug),
      Hospital.findById(hospital),
    ]);
    if (!drugExists) return res.status(404).json({ status: "fail", message: "Drug not found." });
    if (!hospitalExists) return res.status(404).json({ status: "fail", message: "Hospital not found." });

    let inOutQty;
    let requestedActualQty;
    if (type === "IN" || type === "OUT") {
      inOutQty = Number(quantity);
      if (!Number.isFinite(inOutQty) || inOutQty <= 0) {
        return res.status(400).json({
          status: "fail",
          message: `For ${type}, quantity must be a number greater than 0.`,
        });
      }
    } else {
      const rawActual = actualQuantity !== undefined ? actualQuantity : quantity;
      requestedActualQty = Number(rawActual);
      if (!Number.isFinite(requestedActualQty) || requestedActualQty < 0) {
        return res.status(400).json({
          status: "fail",
          message: "For ADJUSTMENT, actualQuantity must be a number >= 0.",
        });
      }
    }

    const lotDoc = await Lot.findOne({ _id: lot });
    if (!lotDoc) {
      return res.status(404).json({ status: "fail", message: "Lot not found." });
    }

    if (lotDoc.drug.toString() !== drug.toString() || lotDoc.hospital.toString() !== hospital.toString()) {
      return res.status(400).json({
        status: "fail",
        message: "Lot does not belong to the specified drug and hospital.",
      });
    }

    if (req.user.role === "pharmacien") {
      const own = getOwnHospitalId(req);
      if (!own || lotDoc.hospital.toString() !== own) {
        return res.status(403).json({
          status: "fail",
          message: "Access denied: you can only manage lots belonging to your assigned hospital.",
        });
      }
    }

    let movementPayload;

    if (type === "IN") {
      const updatedLot = await Lot.findOneAndUpdate(
        { _id: lot, drug, hospital },
        { $inc: { quantity: inOutQty } },
        { returnDocument: 'after', runValidators: true }
      );
      if (!updatedLot) {
        return res.status(409).json({ status: "fail", message: "Lot could not be updated (concurrent modification). Please retry." });
      }

      movementPayload = {
        drug,
        hospital,
        lot,
        type,
        quantity: inOutQty,
        previousQuantity: null,
        actualQuantity: null,
        difference: null,
        reason: reason ? String(reason).trim() : null,
        performedBy: req.user._id,
        movementDate: parsedMovementDate,
      };
    } else if (type === "OUT") {
      const updatedLot = await Lot.findOneAndUpdate(
        { _id: lot, drug, hospital, quantity: { $gte: inOutQty } },
        { $inc: { quantity: -inOutQty } },
        { returnDocument: 'after', runValidators: true }
      );
      if (!updatedLot) {
        const current = await Lot.findOne({ _id: lot }).select("quantity");
        if (!current) {
          return res.status(404).json({ status: "fail", message: "Lot not found." });
        }
        return res.status(409).json({
          status: "fail",
          message: `Insufficient stock: available ${current.quantity}, requested ${inOutQty}.`,
        });
      }

      movementPayload = {
        drug,
        hospital,
        lot,
        type,
        quantity: inOutQty,
        previousQuantity: null,
        actualQuantity: null,
        difference: null,
        reason: reason ? String(reason).trim() : null,
        performedBy: req.user._id,
        movementDate: parsedMovementDate,
      };
    } else {
      const previousQty = lotDoc.quantity;
      const diff = requestedActualQty - previousQty;

      if (diff === 0) {
        return res.status(400).json({
          status: "fail",
          message: "ADJUSTMENT rejected: actualQuantity equals current lot quantity.",
        });
      }

      const updatedLot = await Lot.findOneAndUpdate(
        { _id: lot, drug, hospital, quantity: previousQty },
        { $set: { quantity: requestedActualQty } },
        { returnDocument: 'after', runValidators: true }
      );
      if (!updatedLot) {
        return res.status(409).json({
          status: "fail",
          message: "Lot was modified concurrently. Please retry the adjustment.",
        });
      }

      movementPayload = {
        drug,
        hospital,
        lot,
        type,
        quantity: Math.abs(diff),
        previousQuantity: previousQty,
        actualQuantity: requestedActualQty,
        difference: diff,
        reason: reason ? String(reason).trim() : null,
        performedBy: req.user._id,
        movementDate: parsedMovementDate,
      };
    }

    const created = await StockMovement.create(movementPayload);

    const populated = await StockMovement.findById(created._id)
      .populate("drug")
      .populate("hospital")
      .populate("lot")
      .populate("performedBy", "name email role");

    return res.status(201).json({ status: "success", data: populated });
  } catch (err) {
    next(err);
  }
};

// @desc    Get all stock movements
// @route   GET /api/stock-movements
// @access  Admin, Pharmacien (own hospital), Oncologue (relevant), PCH, Administration
exports.getStockMovements = async (req, res, next) => {
  try {
    const requestedHospital = req.query.hospital;
    if (requestedHospital && !isValidId(requestedHospital)) {
      return res.status(400).json({ status: "fail", message: "Invalid hospital ID." });
    }

    const scope = resolveHospitalScope(req, requestedHospital);
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    const filter = {};
    if (scope.hospital) filter.hospital = scope.hospital;
    if (req.query.drug) {
      if (!isValidId(req.query.drug)) return res.status(400).json({ status: "fail", message: "Invalid drug ID." });
      filter.drug = req.query.drug;
    }
    if (req.query.lot) {
      if (!isValidId(req.query.lot)) return res.status(400).json({ status: "fail", message: "Invalid lot ID." });
      filter.lot = req.query.lot;
    }
    if (req.query.type) {
      if (!["IN", "OUT", "ADJUSTMENT"].includes(req.query.type)) {
        return res.status(400).json({ status: "fail", message: "Invalid movement type." });
      }
      filter.type = req.query.type;
    }

    const movements = await StockMovement.find(filter)
      .populate("drug")
      .populate("hospital")
      .populate("lot")
      .populate("performedBy", "name email role")
      .sort("-movementDate");

    res.status(200).json({ status: "success", results: movements.length, data: movements });
  } catch (err) {
    next(err);
  }
};

// @desc    Get one stock movement
// @route   GET /api/stock-movements/:id
// @access  Admin, Pharmacien (own hospital), Oncologue (relevant), PCH, Administration
exports.getStockMovement = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ status: "fail", message: "Invalid stock movement ID." });
    }

    const movement = await StockMovement.findById(req.params.id)
      .populate("drug")
      .populate("hospital")
      .populate("lot")
      .populate("performedBy", "name email role");

    if (!movement) return res.status(404).json({ status: "fail", message: "Stock movement not found." });

    const scope = resolveHospitalScope(req, (movement.hospital._id || movement.hospital).toString());
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    res.status(200).json({ status: "success", data: movement });
  } catch (err) {
    next(err);
  }
};
