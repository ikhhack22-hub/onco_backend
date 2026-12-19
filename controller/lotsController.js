const mongoose = require("mongoose");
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

const parseExpiryDate = (value) => {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return null;
  return date;
};

// @desc    Create lot
// @route   POST /api/lots
// @access  Admin, Pharmacien (own hospital)
exports.createLot = async (req, res, next) => {
  try {
    const permErr = assertCanManage(req);
    if (permErr) return res.status(permErr.status).json({ status: "fail", message: permErr.message });

    let { drug, hospital, batchNumber, quantity, expiryDate, minQuantity } = req.body;

    // Force pharmacist to their assigned hospital
    if (req.user.role === "pharmacien") {
      hospital = getOwnHospitalId(req);
    }

    if (!drug || !hospital || !batchNumber || quantity === undefined || !expiryDate) {
      return res.status(400).json({
        status: "fail",
        message: "drug, hospital, batchNumber, quantity, and expiryDate are required.",
      });
    }

    if (!isValidId(drug) || !isValidId(hospital)) {
      return res.status(400).json({ status: "fail", message: "Invalid drug or hospital ID." });
    }

    const scope = resolveHospitalScope(req, hospital);
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty < 0) {
      return res.status(400).json({ status: "fail", message: "Quantity must be a number >= 0." });
    }

    const minimum = minQuantity === undefined || minQuantity === null || minQuantity === ""
      ? 10
      : Number(minQuantity);
    if (!Number.isFinite(minimum) || minimum < 0) {
      return res.status(400).json({ status: "fail", message: "Minimum quantity must be a number >= 0." });
    }

    const parsedExpiry = parseExpiryDate(expiryDate);
    if (!parsedExpiry) {
      return res.status(400).json({ status: "fail", message: "expiryDate must be a valid date." });
    }

    const [drugExists, hospitalExists] = await Promise.all([
      Drug.findById(drug),
      Hospital.findById(hospital),
    ]);
    if (!drugExists) return res.status(404).json({ status: "fail", message: "Drug not found." });
    if (!hospitalExists) return res.status(404).json({ status: "fail", message: "Hospital not found." });

    const existing = await Lot.findOne({ drug, hospital, batchNumber: batchNumber.trim() });
    if (existing) {
      return res.status(409).json({
        status: "fail",
        message: "A lot with this batch number already exists for this drug and hospital.",
      });
    }

    const lot = await Lot.create({
      drug,
      hospital,
      batchNumber: batchNumber.trim(),
      quantity: qty,
      minQuantity: minimum,
      expiryDate: parsedExpiry,
    });

    const populated = await Lot.findById(lot._id).populate("drug").populate("hospital");
    res.status(201).json({ status: "success", data: populated });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        status: "fail",
        message: "A lot with this batch number already exists for this drug and hospital.",
      });
    }
    next(err);
  }
};

// @desc    Get all lots
// @route   GET /api/lots
// @access  Admin, Pharmacien (own hospital), Oncologue (relevant), PCH, Administration
exports.getLots = async (req, res, next) => {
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
      if (!isValidId(req.query.drug)) {
        return res.status(400).json({ status: "fail", message: "Invalid drug ID." });
      }
      filter.drug = req.query.drug;
    }

    const lots = await Lot.find(filter).populate("drug").populate("hospital").sort("-createdAt");
    res.status(200).json({ status: "success", results: lots.length, data: lots });
  } catch (err) {
    next(err);
  }
};

// @desc    Get one lot
// @route   GET /api/lots/:id
// @access  Admin, Pharmacien (own hospital), Oncologue (relevant), PCH, Administration
exports.getLot = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ status: "fail", message: "Invalid lot ID." });
    }

    const lot = await Lot.findById(req.params.id).populate("drug").populate("hospital");
    if (!lot) return res.status(404).json({ status: "fail", message: "Lot not found." });

    const scope = resolveHospitalScope(req, (lot.hospital._id || lot.hospital).toString());
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    res.status(200).json({ status: "success", data: lot });
  } catch (err) {
    next(err);
  }
};

// @desc    Update lot
// @route   PATCH /api/lots/:id
// @access  Admin, Pharmacien (own hospital)
exports.updateLot = async (req, res, next) => {
  try {
    const permErr = assertCanManage(req);
    if (permErr) return res.status(permErr.status).json({ status: "fail", message: permErr.message });

    if (!isValidId(req.params.id)) {
      return res.status(400).json({ status: "fail", message: "Invalid lot ID." });
    }

    const lot = await Lot.findById(req.params.id);
    if (!lot) return res.status(404).json({ status: "fail", message: "Lot not found." });

    const scope = resolveHospitalScope(req, lot.hospital.toString());
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    // Disallow changing drug/hospital references to avoid inconsistent stock records
    if (req.body.drug !== undefined || req.body.hospital !== undefined) {
      return res.status(400).json({
        status: "fail",
        message: "Drug and hospital references cannot be changed on a lot. Create a new lot instead.",
      });
    }

    const updates = {};

    if (req.body.batchNumber !== undefined) {
      const bn = String(req.body.batchNumber).trim();
      if (!bn) return res.status(400).json({ status: "fail", message: "batchNumber cannot be empty." });

      // prevent duplicate batch for same drug+hospital
      const duplicate = await Lot.findOne({
        _id: { $ne: lot._id },
        drug: lot.drug,
        hospital: lot.hospital,
        batchNumber: bn,
      });
      if (duplicate) {
        return res.status(409).json({
          status: "fail",
          message: "A lot with this batch number already exists for this drug and hospital.",
        });
      }
      updates.batchNumber = bn;
    }

    if (req.body.quantity !== undefined) {
      const qty = Number(req.body.quantity);
      if (!Number.isFinite(qty) || qty < 0) {
        return res.status(400).json({ status: "fail", message: "Quantity must be a number >= 0." });
      }
      updates.quantity = qty;
    }

    if (req.body.minQuantity !== undefined) {
      const minimum = req.body.minQuantity === null || req.body.minQuantity === ""
        ? 10
        : Number(req.body.minQuantity);
      if (!Number.isFinite(minimum) || minimum < 0) {
        return res.status(400).json({ status: "fail", message: "Minimum quantity must be a number >= 0." });
      }
      updates.minQuantity = minimum;
    }

    if (req.body.expiryDate !== undefined) {
      const parsedExpiry = parseExpiryDate(req.body.expiryDate);
      if (!parsedExpiry) {
        return res.status(400).json({ status: "fail", message: "expiryDate must be a valid date." });
      }
      updates.expiryDate = parsedExpiry;
    }



    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ status: "fail", message: "No valid fields to update." });
    }

    const updated = await Lot.findByIdAndUpdate(req.params.id, updates, {
      returnDocument: 'after',
      runValidators: true,
    }).populate("drug").populate("hospital");

    res.status(200).json({ status: "success", data: updated });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        status: "fail",
        message: "A lot with this batch number already exists for this drug and hospital.",
      });
    }
    next(err);
  }
};

// @desc    Delete lot
// @route   DELETE /api/lots/:id
// @access  Admin, Pharmacien (own hospital)
exports.deleteLot = async (req, res, next) => {
  try {
    const permErr = assertCanManage(req);
    if (permErr) return res.status(permErr.status).json({ status: "fail", message: permErr.message });

    if (!isValidId(req.params.id)) {
      return res.status(400).json({ status: "fail", message: "Invalid lot ID." });
    }

    const lot = await Lot.findById(req.params.id);
    if (!lot) return res.status(404).json({ status: "fail", message: "Lot not found." });

    const scope = resolveHospitalScope(req, lot.hospital.toString());
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    await Lot.findByIdAndDelete(req.params.id);
    res.status(204).json({ status: "success", data: null });
  } catch (err) {
    next(err);
  }
};
