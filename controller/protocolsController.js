const Protocol = require("../models/protocolsModel");

// Same normalization used by the UI suggestions: case/accent/space insensitive.
const normalizeProtocol = (value) =>
  String(value || "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();

// @desc    List every registered protocol
// @route   GET /api/protocols
// @access  Private
exports.getProtocols = async (req, res, next) => {
  try {
    const protocols = await Protocol.find().sort({ name: 1 }).lean();
    res.status(200).json({
      status: "success",
      results: protocols.length,
      data: protocols,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Register a new protocol so it can be reused later
// @route   POST /api/protocols
// @access  Private/admin/oncologue/pch/administration
exports.createProtocol = async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim();
    const normalizedName = normalizeProtocol(name);
    const existing = await Protocol.findOne({ normalizedName });

    if (existing) {
      return res.status(409).json({
        status: "fail",
        message: "Ce protocole existe déjà.",
        data: existing,
      });
    }

    const protocol = await Protocol.create({
      name,
      normalizedName,
      createdBy: req.user && req.user._id ? req.user._id : null,
    });

    res.status(201).json({ status: "success", data: protocol });
  } catch (err) {
    if (err && err.code === 11000) {
      return res.status(409).json({
        status: "fail",
        message: "Ce protocole existe déjà.",
      });
    }
    next(err);
  }
};
