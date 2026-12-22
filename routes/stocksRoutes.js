const express = require("express");
const {
  createStock,
  getStocks,
  getStock,
  updateStock,
  deleteStock,
} = require("../controller/stocksController");
const {
  createStockValidator,
  updateStockValidator,
  getStocksValidator,
  stockIdValidator,
} = require("../utils/validator/stocksValidator");
const { protect, restrictTo } = require("../middleware/auth");

const router = express.Router();

router.use(protect);

router
  .route("/")
  .get(restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"), getStocksValidator, getStocks)
  .post(restrictTo("admin", "pharmacien", "pch"), createStockValidator, createStock);

router
  .route("/:id")
  .get(restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"), stockIdValidator, getStock)
  .patch(restrictTo("admin", "pharmacien", "pch"), updateStockValidator, updateStock)
  .delete(restrictTo("admin", "pharmacien", "pch"), stockIdValidator, deleteStock);

module.exports = router;
