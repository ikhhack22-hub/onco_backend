const express = require("express");
const {
  getProtocols,
  createProtocol,
} = require("../controller/protocolsController");
const { createProtocolValidator } = require("../utils/validator/protocolsValidator");
const { protect, restrictTo } = require("../middleware/auth");

const router = express.Router();

router.use(protect);

router
  .route("/")
  .get(getProtocols)
  .post(
    restrictTo("admin", "oncologue", "pch", "administration"),
    createProtocolValidator,
    createProtocol
  );

module.exports = router;
