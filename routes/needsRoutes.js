const express = require("express");
const {
  createNeed,
  getNeeds,
  getNeed,
  transmitNeed,
  planNeed,
} = require("../controller/needsController");
const {
  createNeedValidator,
  getNeedsValidator,
  needIdValidator,
  planNeedValidator,
} = require("../utils/validator/needsValidator");
const { protect, restrictTo } = require("../middleware/auth");

const router = express.Router();

router.use(protect);

router
  .route("/")
  .get(restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"), getNeedsValidator, getNeeds)
  .post(restrictTo("admin", "oncologue"), createNeedValidator, createNeed);

router
  .route("/:id")
  .get(restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"), needIdValidator, getNeed);

router.patch(
  "/:id/transmit",
  restrictTo("admin", "pharmacien"),
  needIdValidator,
  transmitNeed
);

router.patch(
  "/:id/plan",
  restrictTo("admin", "pch"),
  planNeedValidator,
  planNeed
);

module.exports = router;
