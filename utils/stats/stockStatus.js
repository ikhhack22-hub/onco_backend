const DAY_MS = 24 * 60 * 60 * 1000;

const toDate = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const startOfDay = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
};

const daysUntil = (expiryDate, now = new Date()) => {
  const expiry = toDate(expiryDate);
  if (!expiry) return null;
  return Math.floor((startOfDay(expiry) - startOfDay(now)) / DAY_MS);
};

const usableQuantity = (quantity, expiryDate, now = new Date()) => {
  const daysLeft = daysUntil(expiryDate, now);
  if (daysLeft === null) return 0;
  return daysLeft >= 0 ? Number(quantity) || 0 : 0;
};

const coverageDays = (quantity, expiryDate, monthlyConsumption, now = new Date()) => {
  const monthly = Number(monthlyConsumption);
  if (!Number.isFinite(monthly) || monthly <= 0) return null;
  return Math.floor((usableQuantity(quantity, expiryDate, now) * 30) / monthly);
};

// The level set when the lot was created. Lots saved before this field existed
// get the default of 10.
const resolveMinimum = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 10;
};

const getLotStates = ({ quantity, expiryDate, monthlyConsumption, minQuantity }, now = new Date()) => {
  const daysLeft = daysUntil(expiryDate, now);
  const usable = usableQuantity(quantity, expiryDate, now);
  const coverage = coverageDays(quantity, expiryDate, monthlyConsumption, now);
  const minimum = resolveMinimum(minQuantity);
  const underMinimum = usable > 0 && usable <= minimum;
  const states = [];

  if (!usable || (coverage !== null && coverage < 10)) {
    states.push("Rupture imminente");
  } else if (underMinimum || (coverage !== null && coverage < 30)) {
    // Reaching the user-defined minimum is "almost out", even when the
    // coverage estimate is still comfortable (low monthly consumption).
    states.push("Stock faible");
  }
  if (daysLeft !== null && daysLeft <= 30) {
    states.push("Péremption proche");
  }
  if (!underMinimum && coverage !== null && coverage > 90 && daysLeft !== null && daysLeft > 30) {
    states.push("Excédentaire");
  }
  if (states.length === 0) {
    states.push("Stock normal");
  }

  return states;
};

const surplusQuantity = ({ quantity, expiryDate, monthlyConsumption, minQuantity }, now = new Date()) => {
  const states = getLotStates({ quantity, expiryDate, monthlyConsumption, minQuantity }, now);
  if (!states.includes("Excédentaire")) return 0;
  const monthly = Number(monthlyConsumption);
  if (!Number.isFinite(monthly) || monthly <= 0) return 0;
  return Math.max(0, (Number(quantity) || 0) - monthly * 3);
};

module.exports = {
  DAY_MS,
  toDate,
  daysUntil,
  usableQuantity,
  coverageDays,
  resolveMinimum,
  getLotStates,
  surplusQuantity,
};
