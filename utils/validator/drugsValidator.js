const { body, param, query } = require("express-validator");
const { validatorMiddleware } = require("./validatorMiddleware");

exports.createDrugValidator = [
  body("name").trim().notEmpty().withMessage("Drug name is required"),
  body("dci").trim().notEmpty().withMessage("DCI is required"),
  body("dosage").trim().notEmpty().withMessage("Dosage is required"),
  validatorMiddleware,
];

exports.updateDrugValidator = [
  param("id").isMongoId().withMessage("Invalid drug ID."),
  body("name").optional().trim().notEmpty().withMessage("Drug name cannot be empty"),
  body("dci").optional().trim().notEmpty().withMessage("DCI cannot be empty"),
  body("dosage").optional().trim().notEmpty().withMessage("Dosage cannot be empty"),
  validatorMiddleware,
];

exports.getDrugsValidator = [
  query("search").optional().isString().trim().isLength({ min: 1 })
    .withMessage("Search term cannot be empty"),
  validatorMiddleware,
];

exports.drugIdValidator = [
  param("id").isMongoId().withMessage("Invalid drug ID."),
  validatorMiddleware,
];
