const express = require("express");
const {
  createLot,
  getLots,
  getLot,
  updateLot,
  deleteLot,
} = require("../controller/lotsController");
const {
  createLotValidator,
  updateLotValidator,
  getLotsValidator,
  lotIdValidator,
} = require("../utils/validator/lotsValidator");
const { protect, restrictTo } = require("../middleware/auth");

const router = express.Router();

router.use(protect);

router
  .route("/")
  .get(restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"), getLotsValidator, getLots)
  .post(restrictTo("admin", "pharmacien", "pch"), createLotValidator, createLot);

router
  .route("/:id")
  .get(restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"), lotIdValidator, getLot)
  .patch(restrictTo("admin", "pharmacien", "pch"), updateLotValidator, updateLot)
  .delete(restrictTo("admin", "pharmacien", "pch"), lotIdValidator, deleteLot);

module.exports = router;
