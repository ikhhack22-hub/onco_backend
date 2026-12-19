const mongoose = require("mongoose");
const Stock = require("../models/stocksModel");
const Lot = require("../models/lotsModel");
const Drug = require("../models/drugsModel");
const Hospital = require("../models/hospitalsModel");

const isValidId = (id) => mongoose.isValidObjectId(id);

const getOwnHospitalId = (req) => {
  const h = req.user && req.user.hospital;
  if (!h) return null;
  return h._id ? h._id.toString() : h.toString();
};

// Roles that can read across all hospitals (national scope)
const NATIONAL_READ_ROLES = ["admin", "administration", "pch"];

const resolveHospitalScope = (req, requestedHospital) => {
  // Pharmacien is strictly scoped to assigned hospital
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

  // Oncologue: scoped to assigned hospital when available (relevant stock info)
  if (req.user.role === "oncologue") {
    const own = getOwnHospitalId(req);
    if (own) {
      if (requestedHospital && requestedHospital.toString() !== own) {
        return { error: { status: 403, message: "Access denied: you can only access your assigned hospital." } };
      }
      return { hospital: own };
    }
    // no assigned hospital -> read-only but no scope restriction
    return { hospital: requestedHospital || null };
  }

  // Admin / administration / pch: national scope (can filter by hospital if provided)
  if (NATIONAL_READ_ROLES.includes(req.user.role)) {
    return { hospital: requestedHospital || null };
  }

  return { error: { status: 403, message: "Access denied." } };
};

const assertCanManage = (req) => {
  if (["admin", "pharmacien"].includes(req.user.role)) return null;
  return { status: 403, message: "You do not have permission to perform this action." };
};

const computeTotalQuantity = async (drugId, hospitalId) => {
  const result = await Lot.aggregate([
    {
      $match: {
        drug: new mongoose.Types.ObjectId(drugId),
        hospital: new mongoose.Types.ObjectId(hospitalId),
      },
    },
    { $group: { _id: null, total: { $sum: "$quantity" } } },
  ]);
  return result.length > 0 ? result[0].total : 0;
};


const withTotalQuantity = async (stock) => {
  const did = refId(stock.drug);
  const hid = refId(stock.hospital);
  let totalQty = 0;
  if (did && hid) {
    const total = await Lot.aggregate([
      { $match: { drug: new mongoose.Types.ObjectId(did), hospital: new mongoose.Types.ObjectId(hid) } },
      { $group: { _id: null, total: { $sum: "$quantity" } } },
    ]);
    totalQty = total[0] ? total[0].total : 0;
  }
  const obj = stock.toObject ? stock.toObject() : { ...stock };
  obj.totalQuantity = totalQty;
  return obj;
};

const refId = (v) => {
  if (!v) return null;
  if (v._id) return v._id.toString();
  return v.toString();
};

const withTotalQuantityMany = async (stocks) => {
  if (!stocks.length) return [];
  const valid = stocks.filter((s) => refId(s.drug) && refId(s.hospital));
  const pairs = valid.map((s) => ({
    drug: new mongoose.Types.ObjectId(refId(s.drug)),
    hospital: new mongoose.Types.ObjectId(refId(s.hospital)),
  }));

  let map = new Map();
  if (pairs.length) {
    const totals = await Lot.aggregate([
      { $match: { $or: pairs } },
      { $group: { _id: { drug: "$drug", hospital: "$hospital" }, total: { $sum: "$quantity" } } },
    ]);
    map = new Map(totals.map((t) => [`${t._id.drug}:${t._id.hospital}`, t.total]));
  }

  return stocks.map((s) => {
    const obj = s.toObject ? s.toObject() : { ...s };
    const did = refId(obj.drug);
    const hid = refId(obj.hospital);
    obj.totalQuantity = did && hid ? (map.get(`${did}:${hid}`) || 0) : 0;
    return obj;
  });
};

// @desc    Create stock record
// @route   POST /api/stocks
// @access  Admin, Pharmacien (own hospital)
exports.createStock = async (req, res, next) => {
  try {
    const permErr = assertCanManage(req);
    if (permErr) return res.status(permErr.status).json({ status: "fail", message: permErr.message });

    let { drug, hospital, monthlyConsumption } = req.body;

    // Force pharmacist to their assigned hospital
    if (req.user.role === "pharmacien") {
      hospital = getOwnHospitalId(req);
    }

    if (!drug || !hospital) {
      return res.status(400).json({ status: "fail", message: "Drug and hospital are required." });
    }
    if (!isValidId(drug) || !isValidId(hospital)) {
      return res.status(400).json({ status: "fail", message: "Invalid drug or hospital ID." });
    }

    const scope = resolveHospitalScope(req, hospital);
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    const [drugExists, hospitalExists] = await Promise.all([
      Drug.findById(drug),
      Hospital.findById(hospital),
    ]);
    if (!drugExists) return res.status(404).json({ status: "fail", message: "Drug not found." });
    if (!hospitalExists) return res.status(404).json({ status: "fail", message: "Hospital not found." });

    const existing = await Stock.findOne({ drug, hospital });
    if (existing) {
      return res.status(409).json({ status: "fail", message: "Stock record already exists for this drug and hospital." });
    }

    const stock = await Stock.create({
      drug,
      hospital,
      monthlyConsumption: monthlyConsumption !== undefined ? monthlyConsumption : 0,
    });

    const populated = await Stock.findById(stock._id).populate("drug").populate("hospital");
    const data = await withTotalQuantity(populated);

    res.status(201).json({ status: "success", data });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ status: "fail", message: "Stock record already exists for this drug and hospital." });
    }
    next(err);
  }
};

// @desc    Get all stock records
// @route   GET /api/stocks
// @access  Admin, Pharmacien (own hospital), Oncologue (relevant), PCH, Administration
exports.getStocks = async (req, res, next) => {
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

    const stocks = await Stock.find(filter).populate("drug").populate("hospital").sort("-createdAt");
    const data = await withTotalQuantityMany(stocks);

    res.status(200).json({ status: "success", results: data.length, data });
  } catch (err) {
    next(err);
  }
};

// @desc    Get one stock record
// @route   GET /api/stocks/:id
// @access  Admin, Pharmacien (own hospital), Oncologue (relevant), PCH, Administration
exports.getStock = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ status: "fail", message: "Invalid stock ID." });
    }

    const stock = await Stock.findById(req.params.id).populate("drug").populate("hospital");
    if (!stock) return res.status(404).json({ status: "fail", message: "Stock record not found." });

    const scope = resolveHospitalScope(req, (stock.hospital._id || stock.hospital).toString());
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    const data = await withTotalQuantity(stock);
    res.status(200).json({ status: "success", data });
  } catch (err) {
    next(err);
  }
};

// @desc    Update stock record (monthly consumption)
// @route   PATCH /api/stocks/:id
// @access  Admin, Pharmacien (own hospital)
exports.updateStock = async (req, res, next) => {
  try {
    const permErr = assertCanManage(req);
    if (permErr) return res.status(permErr.status).json({ status: "fail", message: permErr.message });

    if (!isValidId(req.params.id)) {
      return res.status(400).json({ status: "fail", message: "Invalid stock ID." });
    }

    const stock = await Stock.findById(req.params.id);
    if (!stock) return res.status(404).json({ status: "fail", message: "Stock record not found." });

    const scope = resolveHospitalScope(req, stock.hospital.toString());
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    // Only allow safe fields to be updated; prevent changing drug/hospital references
    if (req.body.drug !== undefined || req.body.hospital !== undefined) {
      return res.status(400).json({
        status: "fail",
        message: "Drug and hospital references cannot be changed on a stock record.",
      });
    }

    const updates = {};
    if (req.body.monthlyConsumption !== undefined) {
      const mc = Number(req.body.monthlyConsumption);
      if (Number.isNaN(mc) || mc < 0) {
        return res.status(400).json({ status: "fail", message: "monthlyConsumption must be a number >= 0." });
      }
      updates.monthlyConsumption = mc;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ status: "fail", message: "No valid fields to update." });
    }

    const updated = await Stock.findByIdAndUpdate(req.params.id, updates, {
      returnDocument: 'after',
      runValidators: true,
    }).populate("drug").populate("hospital");

    const data = await withTotalQuantity(updated);
    res.status(200).json({ status: "success", data });
  } catch (err) {
    next(err);
  }
};

// @desc    Delete stock record
// @route   DELETE /api/stocks/:id
// @access  Admin, Pharmacien (own hospital)
exports.deleteStock = async (req, res, next) => {
  try {
    const permErr = assertCanManage(req);
    if (permErr) return res.status(permErr.status).json({ status: "fail", message: permErr.message });

    if (!isValidId(req.params.id)) {
      return res.status(400).json({ status: "fail", message: "Invalid stock ID." });
    }

    const stock = await Stock.findById(req.params.id);
    if (!stock) return res.status(404).json({ status: "fail", message: "Stock record not found." });

    const scope = resolveHospitalScope(req, stock.hospital.toString());
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    await Stock.findByIdAndDelete(req.params.id);
    res.status(204).json({ status: "success", data: null });
  } catch (err) {
    next(err);
  }
};
