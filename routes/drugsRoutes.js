const express = require("express");
const {
  createDrug,
  getDrugs,
  getDrug,
  updateDrug,
  deleteDrug,
} = require("../controller/drugsController");
const {
  createDrugValidator,
  updateDrugValidator,
  getDrugsValidator,
  drugIdValidator,
} = require("../utils/validator/drugsValidator");
const { protect, restrictTo } = require("../middleware/auth");

const router = express.Router();

router.use(protect);

router
  .route("/")
  .get(getDrugsValidator, getDrugs)
  .post(restrictTo("admin"), createDrugValidator, createDrug);

router
  .route("/:id")
  .get(drugIdValidator, getDrug)
  .patch(restrictTo("admin"), updateDrugValidator, updateDrug)
  .delete(restrictTo("admin"), drugIdValidator, deleteDrug);

module.exports = router;
