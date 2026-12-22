const { body, param, query } = require("express-validator");
const { validatorMiddleware } = require("./validatorMiddleware");

const STATUSES = ["Déclaré", "Transmis à la PCH", "Planifié", "Livré"];

exports.createNeedValidator = [
  body("hospital").optional().isMongoId().withMessage("Hospital must be a valid ID."),
  body("dci").trim().notEmpty().withMessage("Medicine/DCI is required.").isLength({ max: 120 })
    .withMessage("Medicine/DCI is too long."),
  body("dosage").trim().notEmpty().withMessage("Dosage/presentation is required.").isLength({ max: 120 })
    .withMessage("Dosage/presentation is too long."),
  body("quantity").notEmpty().withMessage("Quantity is required.").isInt({ min: 1, max: 1000000 })
    .withMessage("Quantity must be an integer >= 1."),
  body("dueDate").notEmpty().withMessage("dueDate is required.").isISO8601()
    .withMessage("dueDate must be a valid date."),
  body("localization").optional({ nullable: true }).isString().isLength({ max: 120 })
    .withMessage("Localization is too long."),
  body("protocol").optional({ nullable: true }).isString().isLength({ max: 120 })
    .withMessage("Protocol is too long."),
  body("cycles").optional({ nullable: true }).isInt({ min: 1, max: 1000000 })
    .withMessage("Cycles must be an integer >= 1."),
  body("status").not().exists().withMessage("status cannot be set by client."),
  body("createdBy").not().exists().withMessage("createdBy cannot be set by client."),
  body("transmittedBy").not().exists().withMessage("transmittedBy cannot be set by client."),
  body("plannedBy").not().exists().withMessage("plannedBy cannot be set by client."),
  body("plannedDate").not().exists().withMessage("plannedDate cannot be set by client."),
  validatorMiddleware,
];

exports.getNeedsValidator = [
  query("hospital").optional().isMongoId().withMessage("Invalid hospital ID."),
  query("status").optional().isIn(STATUSES).withMessage("Invalid need status."),
  validatorMiddleware,
];

exports.needIdValidator = [
  param("id").isMongoId().withMessage("Invalid need ID."),
  validatorMiddleware,
];

exports.planNeedValidator = [
  param("id").isMongoId().withMessage("Invalid need ID."),
  body("plannedDate").notEmpty().withMessage("plannedDate is required.").isISO8601()
    .withMessage("plannedDate must be a valid date."),
  validatorMiddleware,
];

exports.fulfillNeedValidator = [
  param("id").isMongoId().withMessage("Invalid need ID."),
  body("lot").optional().isMongoId().withMessage("Lot must be a valid ID."),
  body("quantity").optional().isInt({ min: 1 }).withMessage("Quantity must be an integer >= 1."),
  validatorMiddleware,
];
