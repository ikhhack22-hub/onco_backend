const mongoose = require("mongoose");
const Lot = require("../models/lotsModel");
const Stock = require("../models/stocksModel");
const StockMovement = require("../models/stockMovementModel");
const {
  getLotStates,
  coverageDays,
  usableQuantity,
  surplusQuantity,
  resolveMinimum,
} = require("../utils/stats/stockStatus");

const isValidId = (id) => mongoose.isValidObjectId(id);

const getOwnHospitalId = (req) => {
  const h = req.user && req.user.hospital;
  if (!h) return null;
  return h._id ? h._id.toString() : h.toString();
};

const NATIONAL_READ_ROLES = ["admin", "administration", "pch"];

const resolveHospitalScope = (req, requestedHospital) => {
  if (req.user.role === "pharmacien") {
    const own = getOwnHospitalId(req);
    if (!own) {
      return { error: { status: 403, message: "Pharmacist has no assigned hospital." } };
    }
    if (requestedHospital && requestedHospital.toString() !== own) {
      return { error: { status: 403, message: "Access denied: you can only access your assigned hospital." } };
    }
    return { hospital: own };
  }

  if (req.user.role === "oncologue") {
    const own = getOwnHospitalId(req);
    if (own) {
      if (requestedHospital && requestedHospital.toString() !== own) {
        return { error: { status: 403, message: "Access denied: you can only access your assigned hospital." } };
      }
      return { hospital: own };
    }
    return { hospital: requestedHospital || null };
  }

  if (NATIONAL_READ_ROLES.includes(req.user.role)) {
    return { hospital: requestedHospital || null };
  }

  return { error: { status: 403, message: "Access denied." } };
};

const loadLotsWithMonthlyConsumption = async (filter = {}) => {
  const lots = await Lot.find(filter)
    .populate("drug")
    .populate("hospital")
    .lean();

  if (lots.length === 0) return [];

  const pairs = lots.map((lot) => ({
    drug: lot.drug && lot.drug._id ? lot.drug._id : lot.drug,
    hospital: lot.hospital && lot.hospital._id ? lot.hospital._id : lot.hospital,
  }));

  const stocks = await Stock.find({ $or: pairs }).select("drug hospital monthlyConsumption").lean();
  const consumptionMap = new Map();
  for (const stock of stocks) {
    consumptionMap.set(`${stock.drug.toString()}-${stock.hospital.toString()}`, stock.monthlyConsumption);
  }

  return lots.map((lot) => {
    const drugId = (lot.drug && lot.drug._id ? lot.drug._id : lot.drug).toString();
    const hospitalId = (lot.hospital && lot.hospital._id ? lot.hospital._id : lot.hospital).toString();
    const monthlyConsumption = consumptionMap.get(`${drugId}-${hospitalId}`) ?? 0;
    const states = getLotStates({
      quantity: lot.quantity,
      expiryDate: lot.expiryDate,
      monthlyConsumption,
      minQuantity: lot.minQuantity,
    });

    return {
      ...lot,
      monthlyConsumption,
      usableQuantity: usableQuantity(lot.quantity, lot.expiryDate),
      coverageDays: coverageDays(lot.quantity, lot.expiryDate, monthlyConsumption),
      surplusQuantity: surplusQuantity({ quantity: lot.quantity, expiryDate: lot.expiryDate, monthlyConsumption, minQuantity: lot.minQuantity }),
      states,
    };
  });
};

const ALERT_TYPES = ["Rupture imminente", "Stock faible", "Péremption proche"];

const buildAlertDetail = (lot) => {
  const states = lot.states || [];
  if (states.includes("Péremption proche")) {
    const daysLeft = Math.floor((new Date(lot.expiryDate).setHours(0,0,0,0) - new Date().setHours(0,0,0,0)) / (24*60*60*1000));
    return daysLeft < 0 ? `Échu le ${new Date(lot.expiryDate).toISOString().slice(0, 10)}` : `Péremption le ${new Date(lot.expiryDate).toISOString().slice(0, 10)}`;
  }
  if (lot.usableQuantity === 0) return "Aucune unité utilisable";
  const minimum = resolveMinimum(lot.minQuantity);
  if (lot.usableQuantity <= minimum) {
    return `${lot.usableQuantity} ${lot.usableQuantity === 1 ? "unité" : "unités"} sur ${minimum} — seuil d’alerte atteint`;
  }
  if (lot.coverageDays === null) return "Aucune unité utilisable";
  return `${lot.coverageDays} j de couverture`;
};

// @desc    Dashboard inventory metrics (cards)
// @route   GET /api/stats/inventory-metrics
// @access  Admin, Pharmacien (own hospital), Oncologue (relevant), PCH, Administration
exports.getInventoryMetrics = async (req, res, next) => {
  try {
    const requestedHospital = req.query.hospital;
    if (requestedHospital && !isValidId(requestedHospital)) {
      return res.status(400).json({ status: "fail", message: "Invalid hospital ID." });
    }

    const scope = resolveHospitalScope(req, requestedHospital);
    if (scope.error) {
      return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });
    }

    const filter = {};
    if (scope.hospital) filter.hospital = scope.hospital;

    const lots = await loadLotsWithMonthlyConsumption(filter);

    const hospitalsTracked = new Set(
      lots.map((lot) => {
        const hospital = lot.hospital && lot.hospital._id ? lot.hospital._id : lot.hospital;
        return hospital.toString();
      })
    ).size;

    const riskOfRupture = lots.filter((lot) =>
      lot.states.includes("Rupture imminente") || lot.states.includes("Stock faible")
    ).length;

    const expiringSoon = lots.filter((lot) => lot.states.includes("Péremption proche")).length;
    const surplusLots = lots.filter((lot) => lot.states.includes("Excédentaire")).length;
    const normalLots = lots.filter((lot) => lot.states.includes("Stock normal")).length;

    res.status(200).json({
      status: "success",
      data: {
        scope: {
          hospital: scope.hospital || null,
        },
        totalLots: lots.length,
        hospitalsTracked,
        riskOfRupture,
        expiringSoon,
        surplusLots,
        normalLots,
        // Useful aliases matching frontend labels
        labels: {
          totalLots: "Lots en inventaire",
          riskOfRupture: "Risque de rupture",
          expiringSoon: "Péremption proche",
          surplusLots: "Lots excédentaires",
        },
      },
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Alerts list + summary
// @route   GET /api/stats/alerts
// @access  Admin, Pharmacien (own hospital), Oncologue (relevant), PCH, Administration
exports.getAlerts = async (req, res, next) => {
  try {
    const requestedHospital = req.query.hospital;
    if (requestedHospital && !isValidId(requestedHospital)) {
      return res.status(400).json({ status: "fail", message: "Invalid hospital ID." });
    }

    const scope = resolveHospitalScope(req, requestedHospital);
    if (scope.error) {
      return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });
    }

    const requestedType = req.query.type ? String(req.query.type) : null;
    if (requestedType && !ALERT_TYPES.includes(requestedType)) {
      return res.status(400).json({
        status: "fail",
        message: `Invalid alert type. Allowed: ${ALERT_TYPES.join(", ")}`,
      });
    }

    const filter = {};
    if (scope.hospital) filter.hospital = scope.hospital;

    const lots = await loadLotsWithMonthlyConsumption(filter);

    const alerts = lots.flatMap((lot) => {
      const matchingStates = (lot.states || []).filter(
        (state) => ALERT_TYPES.includes(state) && (!requestedType || state === requestedType)
      );

      return matchingStates.map((state) => ({
        type: state,
        lot: {
          id: lot._id,
          batchNumber: lot.batchNumber,
          quantity: lot.quantity,
          usableQuantity: lot.usableQuantity,
          expiryDate: lot.expiryDate,
          coverageDays: lot.coverageDays,
          monthlyConsumption: lot.monthlyConsumption,
        },
        drug: lot.drug ? {
          id: lot.drug._id || lot.drug,
          name: lot.drug.name,
          dci: lot.drug.dci,
          dosage: lot.drug.dosage,
        } : null,
        hospital: lot.hospital ? {
          id: lot.hospital._id || lot.hospital,
          name: lot.hospital.name,
          city: lot.hospital.city,
          region: lot.hospital.region,
        } : null,
        detail: buildAlertDetail(lot),
      }));
    });

    const summary = {
      ruptureImminente: alerts.filter((a) => a.type === "Rupture imminente").length,
      stockFaible: alerts.filter((a) => a.type === "Stock faible").length,
      peremptionProche: alerts.filter((a) => a.type === "Péremption proche").length,
      total: alerts.length,
    };

    res.status(200).json({
      status: "success",
      data: {
        scope: { hospital: scope.hospital || null },
        filter: { type: requestedType || null },
        summary,
        alerts,
      },
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Consumption statistics grouped by drug / hospital / region
// @route   GET /api/stats/consumption
// @access  Admin, Pharmacien (own hospital), Oncologue (relevant), PCH, Administration
exports.getConsumptionStats = async (req, res, next) => {
  try {
    const requestedHospital = req.query.hospital;
    if (requestedHospital && !isValidId(requestedHospital)) {
      return res.status(400).json({ status: "fail", message: "Invalid hospital ID." });
    }

    const scope = resolveHospitalScope(req, requestedHospital);
    if (scope.error) {
      return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });
    }

    const match = {};
    if (scope.hospital) match.hospital = new mongoose.Types.ObjectId(scope.hospital);

    const rows = await Stock.aggregate([
      { $match: match },
      {
        $lookup: {
          from: "drugs",
          localField: "drug",
          foreignField: "_id",
          as: "drug",
        },
      },
      { $unwind: "$drug" },
      {
        $lookup: {
          from: "hospitals",
          localField: "hospital",
          foreignField: "_id",
          as: "hospital",
        },
      },
      { $unwind: "$hospital" },
      {
        $project: {
          monthlyConsumption: 1,
          drugId: "$drug._id",
          drugName: "$drug.name",
          dci: "$drug.dci",
          dosage: "$drug.dosage",
          hospitalId: "$hospital._id",
          hospitalName: "$hospital.name",
          region: "$hospital.region",
          city: "$hospital.city",
        },
      },
      { $sort: { monthlyConsumption: -1 } },
    ]);

    const totalMonthlyConsumption = rows.reduce((sum, row) => sum + (Number(row.monthlyConsumption) || 0), 0);

    const groupSum = (keyFn, labelFn) => {
      const map = new Map();
      for (const row of rows) {
        const key = keyFn(row);
        const prev = map.get(key) || { key, label: labelFn(row), monthlyConsumption: 0, annualConsumption: 0 };
        prev.monthlyConsumption += Number(row.monthlyConsumption) || 0;
        prev.annualConsumption = prev.monthlyConsumption * 12;
        // keep useful metadata
        if (!prev.meta) prev.meta = labelFn.meta ? labelFn.meta(row) : undefined;
        map.set(key, prev);
      }
      return Array.from(map.values()).sort((a, b) => b.monthlyConsumption - a.monthlyConsumption);
    };

    const byDrug = groupSum(
      (r) => r.drugId.toString(),
      Object.assign((r) => r.dci || r.drugName, { meta: (r) => ({ drugId: r.drugId, name: r.drugName, dci: r.dci, dosage: r.dosage }) })
    ).map(({ key, label, monthlyConsumption, annualConsumption }) => {
      const row = rows.find((r) => r.drugId.toString() === key);
      return {
        drugId: key,
        name: row?.drugName || null,
        dci: row?.dci || label,
        dosage: row?.dosage || null,
        monthlyConsumption,
        annualConsumption,
      };
    });

    const byHospital = groupSum(
      (r) => r.hospitalId.toString(),
      (r) => r.hospitalName
    ).map(({ key, monthlyConsumption, annualConsumption }) => {
      const row = rows.find((r) => r.hospitalId.toString() === key);
      return {
        hospitalId: key,
        name: row?.hospitalName || null,
        city: row?.city || null,
        region: row?.region || null,
        monthlyConsumption,
        annualConsumption,
      };
    });

    const byRegion = groupSum(
      (r) => r.region || "Inconnue",
      (r) => r.region || "Inconnue"
    ).map(({ key, monthlyConsumption, annualConsumption }) => ({
      region: key,
      monthlyConsumption,
      annualConsumption,
    }));

    res.status(200).json({
      status: "success",
      data: {
        scope: { hospital: scope.hospital || null },
        totalMonthlyConsumption,
        totalAnnualConsumption: totalMonthlyConsumption * 12,
        byDrug,
        byHospital,
        byRegion,
      },
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Forecast/projection statistics (monthly/annual needs + coverage estimate)
// @route   GET /api/stats/forecasts
// @access  Admin, Pharmacien (own hospital), Oncologue (relevant), PCH, Administration
exports.getForecastStats = async (req, res, next) => {
  try {
    const requestedHospital = req.query.hospital;
    if (requestedHospital && !isValidId(requestedHospital)) {
      return res.status(400).json({ status: "fail", message: "Invalid hospital ID." });
    }

    const scope = resolveHospitalScope(req, requestedHospital);
    if (scope.error) {
      return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });
    }

    const filter = {};
    if (scope.hospital) filter.hospital = scope.hospital;

    const stocks = await Stock.find(filter).populate("drug").populate("hospital").lean();
    if (stocks.length === 0) {
      return res.status(200).json({
        status: "success",
        data: {
          scope: { hospital: scope.hospital || null },
          totalMonthlyNeed: 0,
          totalAnnualNeed: 0,
          items: [],
        },
      });
    }

    const pairs = stocks.map((s) => ({
      drug: s.drug && s.drug._id ? s.drug._id : s.drug,
      hospital: s.hospital && s.hospital._id ? s.hospital._id : s.hospital,
    }));

    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    const lotTotals = await Lot.aggregate([
      { $match: { $or: pairs } },
      {
        $group: {
          _id: { drug: "$drug", hospital: "$hospital" },
          totalQuantity: { $sum: "$quantity" },
          usableQuantity: {
            $sum: {
              $cond: [{ $gte: ["$expiryDate", startOfToday] }, "$quantity", 0],
            },
          },
        },
      },
    ]);

    const totalsMap = new Map();
    for (const t of lotTotals) {
      totalsMap.set(`${t._id.drug.toString()}-${t._id.hospital.toString()}`, t);
    }

    const items = stocks.map((stock) => {
      const drugId = (stock.drug && stock.drug._id ? stock.drug._id : stock.drug).toString();
      const hospitalId = (stock.hospital && stock.hospital._id ? stock.hospital._id : stock.hospital).toString();
      const key = `${drugId}-${hospitalId}`;
      const totals = totalsMap.get(key) || { totalQuantity: 0, usableQuantity: 0 };
      const monthly = Number(stock.monthlyConsumption) || 0;
      const annual = monthly * 12;
      const estimatedCoverageDays = monthly > 0 ? Math.floor((totals.usableQuantity * 30) / monthly) : null;

      return {
        stockId: stock._id,
        hospital: stock.hospital ? {
          id: stock.hospital._id || stock.hospital,
          name: stock.hospital.name,
          city: stock.hospital.city,
          region: stock.hospital.region,
        } : null,
        drug: stock.drug ? {
          id: stock.drug._id || stock.drug,
          name: stock.drug.name,
          dci: stock.drug.dci,
          dosage: stock.drug.dosage,
        } : null,
        monthlyNeed: monthly,
        annualNeed: annual,
        totalQuantity: totals.totalQuantity,
        usableQuantity: totals.usableQuantity,
        estimatedCoverageDays,
      };
    }).sort((a, b) => {
      // Most urgent first (lowest coverage), nulls last
      if (a.estimatedCoverageDays === null && b.estimatedCoverageDays === null) return b.monthlyNeed - a.monthlyNeed;
      if (a.estimatedCoverageDays === null) return 1;
      if (b.estimatedCoverageDays === null) return -1;
      return a.estimatedCoverageDays - b.estimatedCoverageDays;
    });

    const totalMonthlyNeed = items.reduce((sum, item) => sum + item.monthlyNeed, 0);
    const totalAnnualNeed = items.reduce((sum, item) => sum + item.annualNeed, 0);

    res.status(200).json({
      status: "success",
      data: {
        scope: { hospital: scope.hospital || null },
        totalMonthlyNeed,
        totalAnnualNeed,
        items,
      },
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Transfer statistics
// @route   GET /api/stats/transfers
// @access  Admin, Pharmacien (own hospital), Oncologue (relevant), PCH, Administration
exports.getTransferStats = async (req, res, next) => {
  try {
    const requestedHospital = req.query.hospital;
    if (requestedHospital && !isValidId(requestedHospital)) {
      return res.status(400).json({ status: "fail", message: "Invalid hospital ID." });
    }

    const scope = resolveHospitalScope(req, requestedHospital);
    if (scope.error) {
      return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });
    }

    const match = {};
    if (scope.hospital) {
      const hospitalId = new mongoose.Types.ObjectId(scope.hospital);
      match.$or = [{ fromHospital: hospitalId }, { toHospital: hospitalId }];
    }

    const [byStatusRows, totals] = await Promise.all([
      require("../models/transfersModel").aggregate([
        { $match: match },
        { $group: { _id: "$status", count: { $sum: 1 }, totalQuantity: { $sum: "$quantity" } } },
        { $sort: { _id: 1 } },
      ]),
      require("../models/transfersModel").aggregate([
        { $match: match },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            totalQuantity: { $sum: "$quantity" },
          },
        },
      ]),
    ]);

    const statusCounts = {
      PENDING: 0,
      PROPOSED: 0,
      VALIDATED: 0,
      IN_TRANSIT: 0,
      COMPLETED: 0,
      CANCELLED: 0,
    };
    const statusQuantities = { ...statusCounts };

    for (const row of byStatusRows) {
      if (Object.prototype.hasOwnProperty.call(statusCounts, row._id)) {
        statusCounts[row._id] = row.count;
        statusQuantities[row._id] = row.totalQuantity;
      }
    }

    const total = totals[0]?.total || 0;
    const totalQuantity = totals[0]?.totalQuantity || 0;
    const active = total - statusCounts.COMPLETED - statusCounts.CANCELLED;

    res.status(200).json({
      status: "success",
      data: {
        scope: { hospital: scope.hospital || null },
        total,
        active,
        totalQuantity,
        byStatus: statusCounts,
        quantityByStatus: statusQuantities,
      },
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Per-hospital supervision statistics (admin/national view)
// @route   GET /api/stats/hospital-supervision
// @access  Admin, PCH, Administration (national); Oncologue/Pharmacien scoped
exports.getHospitalSupervision = async (req, res, next) => {
  try {
    const requestedHospital = req.query.hospital;
    if (requestedHospital && !isValidId(requestedHospital)) {
      return res.status(400).json({ status: "fail", message: "Invalid hospital ID." });
    }

    const scope = resolveHospitalScope(req, requestedHospital);
    if (scope.error) {
      return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });
    }

    const lotFilter = {};
    if (scope.hospital) lotFilter.hospital = scope.hospital;

    const lots = await loadLotsWithMonthlyConsumption(lotFilter);

    // Group lot stats by hospital
    const byHospital = new Map();
    for (const lot of lots) {
      const hospital = lot.hospital || {};
      const hospitalId = (hospital._id || hospital).toString();
      if (!byHospital.has(hospitalId)) {
        byHospital.set(hospitalId, {
          hospital: {
            id: hospitalId,
            name: hospital.name || null,
            city: hospital.city || null,
            region: hospital.region || null,
          },
          lotsInInventory: 0,
          lotsToMonitor: 0, // rupture imminente / stock faible / peremption proche
          surplusLots: 0,
        });
      }
      const entry = byHospital.get(hospitalId);
      entry.lotsInInventory += 1;
      const monitor = (lot.states || []).some((s) =>
        ["Rupture imminente", "Stock faible", "Péremption proche"].includes(s)
      );
      if (monitor) entry.lotsToMonitor += 1;
      if ((lot.states || []).includes("Excédentaire")) entry.surplusLots += 1;
    }

    // Transfer counts per hospital (real backend model; "needs" do not exist in backend)
    const Transfer = require("../models/transfersModel");
    const transferMatch = {};
    if (scope.hospital) {
      const hid = new mongoose.Types.ObjectId(scope.hospital);
      transferMatch.$or = [{ fromHospital: hid }, { toHospital: hid }];
    }
    const transfers = await Transfer.find(transferMatch).select("fromHospital toHospital status").lean();
    for (const t of transfers) {
      const ids = [t.fromHospital?.toString(), t.toHospital?.toString()].filter(Boolean);
      const unique = [...new Set(ids)];
      for (const hospitalId of unique) {
        if (scope.hospital && hospitalId !== scope.hospital) continue;
        if (!byHospital.has(hospitalId)) {
          byHospital.set(hospitalId, {
            hospital: { id: hospitalId, name: null, city: null, region: null },
            lotsInInventory: 0,
            lotsToMonitor: 0,
            surplusLots: 0,
          });
        }
        const entry = byHospital.get(hospitalId);
        entry.transfersTotal = (entry.transfersTotal || 0) + 1;
        entry.transfersNonPlanifies = entry.transfersNonPlanifies || 0; // PENDING/PROPOSED
        entry.transfersPlanifies = entry.transfersPlanifies || 0; // VALIDATED/IN_TRANSIT/COMPLETED (best-effort mapping)
        if (["PENDING", "PROPOSED"].includes(t.status)) entry.transfersNonPlanifies += 1;
        if (["VALIDATED", "IN_TRANSIT", "COMPLETED"].includes(t.status)) entry.transfersPlanifies += 1;
      }
    }

    // Ensure transfer fields exist
    const items = Array.from(byHospital.values()).map((item) => ({
      ...item,
      transfersTotal: item.transfersTotal || 0,
      transfersNonPlanifies: item.transfersNonPlanifies || 0,
      transfersPlanifies: item.transfersPlanifies || 0,
    })).sort((a, b) => (b.lotsToMonitor - a.lotsToMonitor) || (b.lotsInInventory - a.lotsInInventory));

    res.status(200).json({
      status: "success",
      data: {
        scope: { hospital: scope.hospital || null },
        items,
      },
    });
  } catch (err) {
    next(err);
  }
};

exports.getConsumptionHistory = async (req, res, next) => {
  try {
    const requestedHospital = req.query.hospital;
    if (requestedHospital && !isValidId(requestedHospital)) {
      return res.status(400).json({ status: "fail", message: "Invalid hospital ID." });
    }
    const scope = resolveHospitalScope(req, requestedHospital);
    if (scope.error) return res.status(scope.error.status).json({ status: "fail", message: scope.error.message });

    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0));

    const match = {
      type: "OUT",
      movementDate: { $gte: start, $lt: end },
    };
    if (scope.hospital) match.hospital = new mongoose.Types.ObjectId(scope.hospital);

    const rows = await StockMovement.aggregate([
      { $match: match },
      { $group: { _id: { y: { $year: "$movementDate" }, m: { $month: "$movementDate" } }, total: { $sum: "$quantity" } } },
    ]);

    const byKey = new Map(rows.map(r => [r._id.y + "-" + r._id.m, r.total]));
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth() + 1;
      const label = new Intl.DateTimeFormat("fr-DZ", { month: "short", timeZone: "UTC" }).format(d);
      months.push({ year: y, month: m, label, total: byKey.get(y + "-" + m) || 0 });
    }

    res.status(200).json({
      status: "success",
      data: {
        scope: { hospital: scope.hospital || null },
        months,
      },
    });
  } catch (err) {
    next(err);
  }
};
