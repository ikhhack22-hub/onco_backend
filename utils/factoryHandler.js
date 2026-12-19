// Factory handlers for common CRUD operations
const mongoose = require("mongoose");

const applyQueryOptions = (query, options = {}) => {
  if (options.sort) query.sort(options.sort);

  if (options.populate) {
    const populates = Array.isArray(options.populate)
      ? options.populate
      : [options.populate];

    for (const populate of populates) {
      query.populate(populate);
    }
  }

  return query;
};

const invalidId = (res, options) =>
  res.status(400).json({
    status: "fail",
    message: options.invalidIdMessage || "Invalid ID.",
  });

const notFound = (res, options) =>
  res.status(404).json({
    status: "fail",
    message: options.notFoundMessage || "No document found with that ID",
  });

const hasValidId = (req, res, options = {}) => {
  if (options.validateId === false) return true;
  if (mongoose.isValidObjectId(req.params.id)) return true;
  invalidId(res, options);
  return false;
};

exports.getAll = (Model, options = {}) => async (req, res, next) => {
  try {
    const filter =
      typeof options.filter === "function"
        ? options.filter(req)
        : options.filter || {};

    const query = applyQueryOptions(Model.find(filter), options);
    const docs = await query;

    res.status(200).json({
      status: "success",
      results: docs.length,
      data: docs,
    });
  } catch (err) {
    next(err);
  }
};

exports.getOne = (Model, options = {}) => async (req, res, next) => {
  try {
    if (!hasValidId(req, res, options)) return;

    const query = applyQueryOptions(Model.findById(req.params.id), options);
    const doc = await query;

    if (!doc) return notFound(res, options);

    res.status(200).json({
      status: "success",
      data: doc,
    });
  } catch (err) {
    next(err);
  }
};

exports.createOne = (Model) => async (req, res, next) => {
  try {
    const doc = await Model.create(req.body);

    res.status(201).json({
      status: "success",
      data: doc,
    });
  } catch (err) {
    next(err);
  }
};

exports.updateOne = (Model, options = {}) => async (req, res, next) => {
  try {
    if (!hasValidId(req, res, options)) return;

    const doc = await Model.findByIdAndUpdate(req.params.id, req.body, {
      returnDocument: "after",
      runValidators: true,
    });

    if (!doc) return notFound(res, options);

    res.status(200).json({
      status: "success",
      data: doc,
    });
  } catch (err) {
    next(err);
  }
};

exports.deleteOne = (Model, options = {}) => async (req, res, next) => {
  try {
    if (!hasValidId(req, res, options)) return;

    const doc = await Model.findByIdAndDelete(req.params.id);

    if (!doc) return notFound(res, options);

    res.status(204).json({
      status: "success",
      data: null,
    });
  } catch (err) {
    next(err);
  }
};
