const express = require("express");
const {
  getInventoryMetrics,
  getAlerts,
  getConsumptionStats,
  getConsumptionHistory,
  getForecastStats,
  getTransferStats,
  getHospitalSupervision,
} = require("../controller/statsController");
const { protect, restrictTo } = require("../middleware/auth");

const router = express.Router();

router.use(protect);

router.get(
  "/inventory-metrics",
  restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"),
  getInventoryMetrics
);

router.get(
  "/alerts",
  restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"),
  getAlerts
);

router.get(
  "/consumption",
  restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"),
  getConsumptionStats
);

router.get(
  "/consumption-history",
  restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"),
  getConsumptionHistory
);

router.get(
  "/forecasts",
  restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"),
  getForecastStats
);

router.get(
  "/transfers",
  restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"),
  getTransferStats
);

router.get(
  "/hospital-supervision",
  restrictTo("admin", "pharmacien", "oncologue", "pch", "administration"),
  getHospitalSupervision
);

module.exports = router;
