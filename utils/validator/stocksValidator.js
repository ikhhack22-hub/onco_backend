const { body, param, query } = require("express-validator");
const {
  validatorMiddleware,
  hospitalForCreate,
  forbidBodyFields,
} = require("./validatorMiddleware");

exports.createStockValidator = [
  body("drug").notEmpty().withMessage("Drug is required").isMongoId()
    .withMessage("Drug must be a valid ID."),
  hospitalForCreate("hospital"),
  body("monthlyConsumption").optional({ nullable: true }).isFloat({ min: 0 })
    .withMessage("Monthly consumption must be a number >= 0."),
  validatorMiddleware,
];

exports.updateStockValidator = [
  param("id").isMongoId().withMessage("Invalid stock ID."),
  ...forbidBodyFields(["drug", "hospital"], (field) =>
    `${field.charAt(0).toUpperCase() + field.slice(1)} and hospital references cannot be changed on a stock record.`
  ),
  body("monthlyConsumption").optional().isFloat({ min: 0 })
    .withMessage("Monthly consumption must be a number >= 0."),
  validatorMiddleware,
];

exports.getStocksValidator = [
  query("hospital").optional().isMongoId().withMessage("Hospital must be a valid ID."),
  query("drug").optional().isMongoId().withMessage("Drug must be a valid ID."),
  validatorMiddleware,
];

exports.stockIdValidator = [
  param("id").isMongoId().withMessage("Invalid stock ID."),
  validatorMiddleware,
];
