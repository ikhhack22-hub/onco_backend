const express = require("express");
const {
  getHospitals,
  getHospital,
  getPchDepot,
  createHospital,
  updateHospital,
  deleteHospital,
} = require("../controller/hospitalsController");
const {
  createHospitalValidator,
  updateHospitalValidator,
  hospitalIdValidator,
} = require("../utils/validator/hospitalsValidator");
const { protect, restrictTo } = require("../middleware/auth");

const router = express.Router();

// All hospital routes require authentication
router.use(protect);

router
  .route("/")
  .get(restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"), getHospitals)
  .post(restrictTo("admin"), createHospitalValidator, createHospital);
router.get("/pch-depot", restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"), getPchDepot);
router
  .route("/:id")
  .get(restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"), hospitalIdValidator, getHospital)
  .patch(restrictTo("admin"), updateHospitalValidator, updateHospital)
  .delete(restrictTo("admin"), hospitalIdValidator, deleteHospital);

module.exports = router;
