const { body, param, query } = require("express-validator");
const { validatorMiddleware, hospitalForCreate } = require("./validatorMiddleware");

const MOVEMENT_TYPES = ["IN", "OUT", "ADJUSTMENT"];

const validOptionalDate = (value) => {
  if (value === undefined || value === null || value === "") return true;
  if (Number.isNaN(new Date(value).getTime())) {
    throw new Error("Movement date must be a valid date.");
  }
  return true;
};

exports.createStockMovementValidator = [
  body("drug").notEmpty().withMessage("Drug is required").isMongoId()
    .withMessage("Drug must be a valid ID."),
  hospitalForCreate("hospital"),
  body("lot").notEmpty().withMessage("Lot is required").isMongoId()
    .withMessage("Lot must be a valid ID."),
  body("type").notEmpty().withMessage("Movement type is required").isIn(MOVEMENT_TYPES)
    .withMessage("Type must be IN, OUT, or ADJUSTMENT."),

  body("quantity").custom((value, { req }) => {
    const type = req.body && req.body.type;
    if (type === "IN" || type === "OUT") {
      const number = Number(value);
      if (!Number.isFinite(number) || number <= 0) {
        throw new Error(`For ${type}, quantity must be a number greater than 0.`);
      }
    }
    return true;
  }),

  body("actualQuantity").custom((value, { req }) => {
    if (!req.body || req.body.type !== "ADJUSTMENT") return true;
    const raw = value !== undefined && value !== null && value !== ""
      ? value
      : req.body.quantity;
    const number = Number(raw);
    if (raw === undefined || raw === null || raw === "" ||
        !Number.isFinite(number) || number < 0) {
      throw new Error("For ADJUSTMENT, actualQuantity must be a number >= 0.");
    }
    return true;
  }),

  body("movementDate").optional({ nullable: true })
    .custom(validOptionalDate)
    .withMessage("Movement date must be a valid date."),
  body("reason").optional({ nullable: true }).isString()
    .withMessage("Reason must be a string."),
  body("performedBy").not().exists()
    .withMessage("PerformedBy is derived from the authenticated user and cannot be supplied."),
  validatorMiddleware,
];

exports.getStockMovementsValidator = [
  query("hospital").optional().isMongoId().withMessage("Hospital must be a valid ID."),
  query("drug").optional().isMongoId().withMessage("Drug must be a valid ID."),
  query("lot").optional().isMongoId().withMessage("Lot must be a valid ID."),
  query("type").optional().isIn(MOVEMENT_TYPES)
    .withMessage("Type must be IN, OUT, or ADJUSTMENT."),
  validatorMiddleware,
];

exports.stockMovementIdValidator = [
  param("id").isMongoId().withMessage("Invalid stock movement ID."),
  validatorMiddleware,
];
