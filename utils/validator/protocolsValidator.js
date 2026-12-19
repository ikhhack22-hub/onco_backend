const { body } = require("express-validator");
const { validatorMiddleware } = require("./validatorMiddleware");

exports.createProtocolValidator = [
  body("name")
    .trim()
    .notEmpty()
    .withMessage("Protocol name is required.")
    .isLength({ max: 80 })
    .withMessage("Protocol name is too long."),
  validatorMiddleware,
];
