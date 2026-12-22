const { body, validationResult } = require("express-validator");
const mongoose = require("mongoose");

const validatorMiddleware = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      status: "fail",
      errors: errors.array(),
    });
  }
  next();
};

const isMongoIdValue = (value) => mongoose.isValidObjectId(value);

// Own-stock roles (pharmacien, pch) get their hospital/depot from req.user in
// the controllers, so hospital may be omitted for them. Admin must always
// provide a valid hospital ID.
const OWN_STOCK_ROLES = ["pharmacien", "pch"];
const hospitalForCreate = (field = "hospital") =>
  body(field).custom((value, { req }) => {
    const missing = value === undefined || value === null || value === "";
    if (missing) {
      if (req.user && OWN_STOCK_ROLES.includes(req.user.role)) return true;
      throw new Error("Hospital is required.");
    }
    if (!isMongoIdValue(value)) {
      throw new Error("Hospital must be a valid ID.");
    }
    return true;
  });

const forbidBodyFields = (fields, messageFor) =>
  fields.map((field) =>
    body(field).not().exists().withMessage(messageFor(field))
  );

module.exports = {
  validatorMiddleware,
  isMongoIdValue,
  hospitalForCreate,
  forbidBodyFields,
};
