const { body, param } = require("express-validator");
const {
  validatorMiddleware,
  isMongoIdValue,
} = require("./validatorMiddleware");

const ROLES = ["admin", "pharmacien", "oncologue", "pch", "administration"];

const optionalHospital = () =>
  body("hospital").custom((value) => {
    if (value === undefined || value === null || value === "") return true;
    if (!isMongoIdValue(value)) {
      throw new Error("Hospital must be a valid ID.");
    }
    return true;
  });

exports.createUserValidator = [
  body("name")
    .trim()
    .notEmpty()
    .withMessage("Name is required")
    .isLength({ min: 2 })
    .withMessage("Name must be at least 2 characters"),

  body("email")
    .notEmpty()
    .withMessage("Email is required")
    .isEmail()
    .withMessage("Invalid email address")
    .normalizeEmail(),

  body("password")
    .notEmpty()
    .withMessage("Password is required")
    .isLength({ min: 6 })
    .withMessage("Password must be at least 6 characters"),

  body("role")
    .optional()
    .isIn(ROLES)
    .withMessage(`Role must be one of: ${ROLES.join(", ")}`),

  optionalHospital(),

  validatorMiddleware,
];

exports.updateUserValidator = [
  param("id").isMongoId().withMessage("Invalid user ID."),

  body("name")
    .optional()
    .trim()
    .notEmpty()
    .withMessage("Name cannot be empty")
    .isLength({ min: 2 })
    .withMessage("Name must be at least 2 characters"),

  body("email")
    .optional()
    .notEmpty()
    .withMessage("Email cannot be empty")
    .isEmail()
    .withMessage("Invalid email address")
    .normalizeEmail(),

  body("password")
    .optional()
    .notEmpty()
    .withMessage("Password cannot be empty")
    .isLength({ min: 6 })
    .withMessage("Password must be at least 6 characters"),

  body("role")
    .optional()
    .isIn(ROLES)
    .withMessage(`Role must be one of: ${ROLES.join(", ")}`),

  optionalHospital(),

  validatorMiddleware,
];

exports.loginValidator = [
  body("email")
    .notEmpty()
    .withMessage("Email is required")
    .isEmail()
    .withMessage("Invalid email address")
    .normalizeEmail(),

  body("password")
    .notEmpty()
    .withMessage("Password is required"),

  validatorMiddleware,
];

exports.userIdValidator = [
  param("id").isMongoId().withMessage("Invalid user ID."),
  validatorMiddleware,
];
