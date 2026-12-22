const Hospital = require("../models/hospitalsModel");
const factory = require("../utils/factoryHandler");
const { ensurePchDepot } = require("../utils/pchDepot");

// The central PCH depot is a stock owner, not a care facility. Keep it out of
// normal hospital listings unless explicitly requested (?includePchDepot=true).
exports.getHospitals = factory.getAll(Hospital, {
  sort: "name",
  filter: (req) =>
    req.query.includePchDepot === "true" ? {} : { isPchDepot: { $ne: true } },
});

exports.getHospital = factory.getOne(Hospital, {
  notFoundMessage: "Hospital not found",
});

exports.getPchDepot = async (req, res, next) => {
  try {
    const depot = await ensurePchDepot();
    res.status(200).json({ status: "success", data: depot });
  } catch (err) {
    next(err);
  }
};

exports.createHospital = [
  (req, res, next) => {
    if (req.body && Object.prototype.hasOwnProperty.call(req.body, "isPchDepot")) {
      return res.status(400).json({
        status: "fail",
        message: "isPchDepot cannot be set when creating a hospital.",
      });
    }
    next();
  },
  factory.createOne(Hospital),
];

const protectDepot = async (req, res, next) => {
  try {
    const depot = await Hospital.findById(req.params.id);
    if (!depot) {
      return res.status(404).json({ status: "fail", message: "Hospital not found" });
    }
    if (depot.isPchDepot) {
      return res.status(409).json({
        status: "fail",
        message: "The central PCH depot cannot be modified or deleted here.",
      });
    }
    next();
  } catch (err) {
    next(err);
  }
};

exports.updateHospital = [
  (req, res, next) => {
    if (req.body && Object.prototype.hasOwnProperty.call(req.body, "isPchDepot")) {
      return res.status(400).json({
        status: "fail",
        message: "isPchDepot cannot be changed on a hospital.",
      });
    }
    next();
  },
  protectDepot,
  factory.updateOne(Hospital, { notFoundMessage: "Hospital not found" }),
];

exports.deleteHospital = [
  protectDepot,
  factory.deleteOne(Hospital, { notFoundMessage: "Hospital not found" }),
];
