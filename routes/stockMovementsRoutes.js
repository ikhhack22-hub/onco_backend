const express = require("express");
const {
  createStockMovement,
  getStockMovements,
  getStockMovement,
} = require("../controller/stockMovementsController");
const {
  createStockMovementValidator,
  getStockMovementsValidator,
  stockMovementIdValidator,
} = require("../utils/validator/stockMovementsValidator");
const { protect, restrictTo } = require("../middleware/auth");

const router = express.Router();

router.use(protect);

router
  .route("/")
  .get(restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"), getStockMovementsValidator, getStockMovements)
  .post(restrictTo("admin", "pharmacien", "pch"), createStockMovementValidator, createStockMovement);

router
  .route("/:id")
  .get(restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"), stockMovementIdValidator, getStockMovement);

module.exports = router;
