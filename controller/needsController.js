const mongoose = require("mongoose");
const Need = require("../models/needsModel");
const Hospital = require("../models/hospitalsModel");

const isValidId = (id) => mongoose.isValidObjectId(id);

const getOwnHospitalId = (req) => {
  const h = req.user && req.user.hospital;
  if (!h) return null;
  return h._id ? h._id.toString() : h.toString();
};

const resolveHospitalScope = (req, requestedHospital) => {
  if (req.user.role === "pharmacien") {
    const own = getOwnHospitalId(req);
    if (!own) {
      return { error: { status: 403, message: "User has no assigned hospital." } };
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
    // No assigned hospital: allow reading with an optional explicit filter (same as lots/stocks/transfers/stats).
    return { hospital: requestedHospital || null };
  }

  if (["admin", "pch", "administration"].includes(req.user.role)) {
    return { hospital: requestedHospital || null };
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

    const populated = await Need.findById(need._id)
      .populate("hospital")
      .populate("createdBy", "name email role")
      .populate("transmittedBy", "name email role")
      .populate("plannedBy", "name email role");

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

    // Pharmacien/PCH business view: PCH sees transmitted/planned by default? No - keep explicit via query.
    const needs = await Need.find(filter)
      .populate("hospital")
      .populate("createdBy", "name email role")
      .populate("transmittedBy", "name email role")
      .populate("plannedBy", "name email role")
      .sort("-createdAt");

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

    const need = await Need.findById(req.params.id)
      .populate("hospital")
      .populate("createdBy", "name email role")
      .populate("transmittedBy", "name email role")
      .populate("plannedBy", "name email role");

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

    const populated = await Need.findById(need._id)
      .populate("hospital")
      .populate("createdBy", "name email role")
      .populate("transmittedBy", "name email role")
      .populate("plannedBy", "name email role");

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

    const populated = await Need.findById(need._id)
      .populate("hospital")
      .populate("createdBy", "name email role")
      .populate("transmittedBy", "name email role")
      .populate("plannedBy", "name email role");

    res.status(200).json({ status: "success", data: populated });
  } catch (err) {
    next(err);
  }
};
