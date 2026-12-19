const { body, param, query } = require("express-validator");
const {
  validatorMiddleware,
  hospitalForCreate,
  forbidBodyFields,
} = require("./validatorMiddleware");

const validExpiryDate = (required) => (field) => {
  const chain = body(field);
  if (!required) chain.optional();
  return chain.custom((value) => {
    const missing = value === undefined || value === null || value === "";
    if (missing) {
      if (required) throw new Error("Expiry date is required.");
      return true;
    }
    if (Number.isNaN(new Date(value).getTime())) {
      throw new Error("Expiry date must be a valid date.");
    }
    return true;
  });
};

const validQuantity = (required) => (field) => {
  const chain = body(field);
  if (!required) chain.optional();
  return chain.custom((value) => {
    const missing = value === undefined || value === null || value === "";
    if (missing) {
      if (required) throw new Error("Quantity is required.");
      return true;
    }
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) {
      throw new Error("Quantity must be a number >= 0.");
    }
    return true;
  });
};

const validMinQuantity = (field) => body(field)
  .optional()
  .custom((value) => {
    if (value === null || value === "") return true;
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) {
      throw new Error("Minimum quantity must be a number >= 0.");
    }
    return true;
  });

exports.createLotValidator = [
  body("drug").notEmpty().withMessage("Drug is required").isMongoId()
    .withMessage("Drug must be a valid ID."),
  hospitalForCreate("hospital"),
  body("batchNumber").trim().notEmpty().withMessage("Batch number is required"),
  validQuantity(true)("quantity"),
  validMinQuantity("minQuantity"),
  validExpiryDate(true)("expiryDate"),
  validatorMiddleware,
];

exports.updateLotValidator = [
  param("id").isMongoId().withMessage("Invalid lot ID."),
  ...forbidBodyFields(["drug", "hospital"], (field) =>
    `${field.charAt(0).toUpperCase() + field.slice(1)} cannot be changed on a lot. Create a new lot instead.`
  ),
  body("batchNumber").optional().trim().notEmpty().withMessage("Batch number cannot be empty"),
  validQuantity(false)("quantity"),
  validMinQuantity("minQuantity"),
  validExpiryDate(false)("expiryDate"),
  validatorMiddleware,
];

exports.getLotsValidator = [
  query("hospital").optional().isMongoId().withMessage("Hospital must be a valid ID."),
  query("drug").optional().isMongoId().withMessage("Drug must be a valid ID."),
  validatorMiddleware,
];

exports.lotIdValidator = [
  param("id").isMongoId().withMessage("Invalid lot ID."),
  validatorMiddleware,
];
