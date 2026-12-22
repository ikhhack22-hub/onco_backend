const express = require("express");
const {
  createTransfer,
  getTransfers,
  getTransfer,
  validateTransfer,
  dispatchTransfer,
  receiveTransfer,
  cancelTransfer,
} = require("../controller/transfersController");
const {
  createTransferValidator,
  getTransfersValidator,
  transferIdValidator,
  transferActionValidator,
} = require("../utils/validator/transfersValidator");
const { protect, restrictTo } = require("../middleware/auth");

const router = express.Router();

router.use(protect);

router
  .route("/")
  .get(restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"), getTransfersValidator, getTransfers)
  .post(restrictTo("admin", "pharmacien", "pch"), createTransferValidator, createTransfer);

router
  .route("/:id")
  .get(restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"), transferIdValidator, getTransfer);

// Explicit lifecycle actions (no arbitrary status PATCH, no DELETE)
router.patch("/:id/validate", restrictTo("admin", "pharmacien", "pch"), transferActionValidator, validateTransfer);
router.patch("/:id/dispatch", restrictTo("admin", "pharmacien", "pch"), transferActionValidator, dispatchTransfer);
router.patch("/:id/receive", restrictTo("admin", "pharmacien", "pch"), transferActionValidator, receiveTransfer);
router.patch("/:id/cancel", restrictTo("admin", "pharmacien", "pch"), transferActionValidator, cancelTransfer);

module.exports = router;
