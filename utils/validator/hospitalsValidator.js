const { body, param } = require("express-validator");
const { validatorMiddleware } = require("./validatorMiddleware");

const REGIONS = ["Centre", "Ouest", "Est", "Sud"];
const KINDS = ["CHU", "EPH", "EHS", "CAC", "Autres"];

exports.createHospitalValidator = [
  body("name").trim().notEmpty().withMessage("Hospital name is required"),
  body("city").trim().notEmpty().withMessage("City is required"),
  body("region").notEmpty().withMessage("Region is required").isIn(REGIONS)
    .withMessage("Region must be one of: Centre, Ouest, Est, Sud"),
  body("kind").notEmpty().withMessage("Facility type is required").isIn(KINDS)
    .withMessage("Facility type must be one of: CHU, EPH, EHS, CAC, Autres"),
  body("wilaya").trim().notEmpty().withMessage("Wilaya is required"),
  body("services").optional({ nullable: true }).isString()
    .withMessage("Services must be a string"),
  body("address").optional({ nullable: true }).isString()
    .withMessage("Address must be a string"),
  body("demoSlot").optional({ nullable: true }).isInt({ min: 0 })
    .withMessage("Demo slot must be a non-negative integer"),
  validatorMiddleware,
];

exports.updateHospitalValidator = [
  param("id").isMongoId().withMessage("Invalid hospital ID."),
  body("name").optional().trim().notEmpty().withMessage("Hospital name cannot be empty"),
  body("city").optional().trim().notEmpty().withMessage("City cannot be empty"),
  body("region").optional().isIn(REGIONS)
    .withMessage("Region must be one of: Centre, Ouest, Est, Sud"),
  body("kind").optional().isIn(KINDS)
    .withMessage("Facility type must be one of: CHU, EPH, EHS, CAC, Autres"),
  body("wilaya").optional().trim().notEmpty().withMessage("Wilaya cannot be empty"),
  body("services").optional({ nullable: true }).isString()
    .withMessage("Services must be a string"),
  body("address").optional({ nullable: true }).isString()
    .withMessage("Address must be a string"),
  body("active").optional().isBoolean().withMessage("Active must be a boolean"),
  body("demoSlot").optional({ nullable: true }).isInt({ min: 0 })
    .withMessage("Demo slot must be a non-negative integer"),
  validatorMiddleware,
];

exports.hospitalIdValidator = [
  param("id").isMongoId().withMessage("Invalid hospital ID."),
  validatorMiddleware,
];
