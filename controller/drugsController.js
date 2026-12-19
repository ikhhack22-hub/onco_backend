const mongoose = require("mongoose");
const Drug = require("../models/drugsModel");
const factory = require("../utils/factoryHandler");

// @desc    Create drug
// @route   POST /api/drugs
// @access  Private/Admin
exports.createDrug = async (req, res, next) => {
  try {
    const { name, dci, dosage } = req.body;

    if (!name || !dci || !dosage) {
      return res.status(400).json({
        status: "fail",
        message: "name, dci, and dosage are required.",
      });
    }

    const existing = await Drug.findOne({
      name: name.trim(),
      dci: dci.trim(),
      dosage: dosage.trim(),
    });
    if (existing) {
      return res.status(409).json({
        status: "fail",
        message: "This drug already exists.",
      });
    }

    const drug = await Drug.create({
      name: name.trim(),
      dci: dci.trim(),
      dosage: dosage.trim(),
    });

    res.status(201).json({
      status: "success",
      data: drug,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get all drugs (searchable)
// @route   GET /api/drugs
// @access  Private
exports.getDrugs = factory.getAll(Drug, {
  sort: "name",
  filter: (req) => {
    const filter = {};
    if (req.query.search) {
      const q = req.query.search.trim();
      filter.$or = [
        { name: { $regex: q, $options: "i" } },
        { dci: { $regex: q, $options: "i" } },
        { dosage: { $regex: q, $options: "i" } },
      ];
    }
    return filter;
  },
});

// @desc    Get one drug
// @route   GET /api/drugs/:id
// @access  Private
exports.getDrug = factory.getOne(Drug, {
  notFoundMessage: "Drug not found.",
});

// @desc    Update drug
// @route   PATCH /api/drugs/:id
// @access  Private/Admin
exports.updateDrug = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ status: "fail", message: "Invalid drug ID." });
    }

    const updates = {};
    if (req.body.name !== undefined) updates.name = String(req.body.name).trim();
    if (req.body.dci !== undefined) updates.dci = String(req.body.dci).trim();
    if (req.body.dosage !== undefined) updates.dosage = String(req.body.dosage).trim();

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ status: "fail", message: "No valid fields to update." });
    }

    if ((updates.name !== undefined && !updates.name) ||
        (updates.dci !== undefined && !updates.dci) ||
        (updates.dosage !== undefined && !updates.dosage)) {
      return res.status(400).json({ status: "fail", message: "name, dci, and dosage cannot be empty." });
    }

    const drug = await Drug.findByIdAndUpdate(req.params.id, updates, {
      returnDocument: "after",
      runValidators: true,
    });

    if (!drug) {
      return res.status(404).json({ status: "fail", message: "Drug not found." });
    }

    res.status(200).json({
      status: "success",
      data: drug,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Delete drug
// @route   DELETE /api/drugs/:id
// @access  Private/Admin
exports.deleteDrug = factory.deleteOne(Drug, {
  notFoundMessage: "Drug not found.",
});
