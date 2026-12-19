const { body, param, query } = require("express-validator");
const { validatorMiddleware, forbidBodyFields } = require("./validatorMiddleware");

const STATUSES = ["PENDING", "PROPOSED", "VALIDATED", "IN_TRANSIT", "COMPLETED", "CANCELLED"];
const INITIAL_STATUSES = ["PENDING", "PROPOSED"];

const IMMUTABLE_FIELDS = [
  "fromHospital",
  "toHospital",
  "drug",
  "lot",
  "quantity",
  "status",
  "requestedBy",
  "validatedBy",
  "validatedAt",
  "dispatchedBy",
  "dispatchedAt",
  "receivedBy",
  "receivedAt",
  "completedAt",
  "cancelledBy",
  "cancelledAt",
  "destinationLot",
  "createdAt",
  "updatedAt",
];

const CREATE_FORBIDDEN_FIELDS = IMMUTABLE_FIELDS.filter(
  (field) => !["fromHospital", "toHospital", "drug", "lot", "quantity", "status"].includes(field)
);

const immutableMessage = (field) =>
  `${field} cannot be changed on a transfer.`;

exports.createTransferValidator = [
  body("fromHospital").notEmpty().withMessage("Source hospital is required").isMongoId()
    .withMessage("Source hospital must be a valid ID."),
  body("toHospital").notEmpty().withMessage("Destination hospital is required").isMongoId()
    .withMessage("Destination hospital must be a valid ID.")
    .custom((value, { req }) => {
      if (req.body.fromHospital && String(value) === String(req.body.fromHospital)) {
        throw new Error("Source and destination hospitals must be different.");
      }
      return true;
    }),
  body("drug").notEmpty().withMessage("Drug is required").isMongoId()
    .withMessage("Drug must be a valid ID."),
  body("lot").notEmpty().withMessage("Lot is required").isMongoId()
    .withMessage("Lot must be a valid ID."),
  body("quantity").custom((value) => {
    const number = Number(value);
    if (value === undefined || value === null || value === "" ||
        !Number.isFinite(number) || number <= 0) {
      throw new Error("Quantity must be a number greater than 0.");
    }
    return true;
  }),
  body("status").optional().isIn(INITIAL_STATUSES)
    .withMessage("Initial status must be PENDING or PROPOSED."),
  body("note").optional({ nullable: true }).isString()
    .withMessage("Note must be a string."),
  ...forbidBodyFields(CREATE_FORBIDDEN_FIELDS, immutableMessage),
  validatorMiddleware,
];

exports.getTransfersValidator = [
  query("status").optional().custom((value) => {
    if (!STATUSES.includes(String(value).toUpperCase())) {
      throw new Error("Invalid status filter.");
    }
    return true;
  }),
  query("hospital").optional().isMongoId().withMessage("Hospital must be a valid ID."),
  query("drug").optional().isMongoId().withMessage("Drug must be a valid ID."),
  validatorMiddleware,
];

exports.transferIdValidator = [
  param("id").isMongoId().withMessage("Invalid transfer ID."),
  validatorMiddleware,
];

// Shared by validate/dispatch/receive/cancel actions. Only a note may be sent.
exports.transferActionValidator = [
  param("id").isMongoId().withMessage("Invalid transfer ID."),
  ...forbidBodyFields(IMMUTABLE_FIELDS, immutableMessage),
  body("note").optional({ nullable: true }).isString()
    .withMessage("Note must be a string."),
  validatorMiddleware,
];
