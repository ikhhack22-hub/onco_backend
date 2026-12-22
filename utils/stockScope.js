// Shared stock ownership/visibility rules.
// - pharmacien: strictly their assigned hospital (from JWT)
// - pch: strictly the central PCH depot assigned to their account (from JWT)
// - oncologue: their assigned hospital when available (read-only stock info)
// - admin / administration: national visibility
const OWN_STOCK_ROLES = ["pharmacien", "pch"];
const NATIONAL_READ_ROLES = ["admin", "administration"];
const MANAGE_STOCK_ROLES = ["admin", "pharmacien", "pch"];

const getOwnHospitalId = (req) => {
  const h = req.user && req.user.hospital;
  if (!h) return null;
  return h._id ? h._id.toString() : h.toString();
};

const missingOwnHospitalMessage = (role) =>
  role === "pch"
    ? "PCH has no assigned central depot."
    : "Pharmacist has no assigned hospital.";

const resolveHospitalScope = (req, requestedHospital) => {
  const role = req.user && req.user.role;

  if (OWN_STOCK_ROLES.includes(role)) {
    const own = getOwnHospitalId(req);
    if (!own) {
      return { error: { status: 403, message: missingOwnHospitalMessage(role) } };
    }
    if (requestedHospital && requestedHospital.toString() !== own) {
      return {
        error: {
          status: 403,
          message: "Access denied: you can only access your own stock.",
        },
      };
    }
    return { hospital: own };
  }

  if (role === "oncologue") {
    const own = getOwnHospitalId(req);
    if (own) {
      if (requestedHospital && requestedHospital.toString() !== own) {
        return {
          error: {
            status: 403,
            message: "Access denied: you can only access your assigned hospital.",
          },
        };
      }
      return { hospital: own };
    }
    // no assigned hospital -> read-only but no scope restriction
    return { hospital: requestedHospital || null };
  }

  if (NATIONAL_READ_ROLES.includes(role)) {
    return { hospital: requestedHospital || null };
  }

  return { error: { status: 403, message: "Access denied." } };
};

const assertCanManage = (req) => {
  if (MANAGE_STOCK_ROLES.includes(req.user && req.user.role)) return null;
  return {
    status: 403,
    message: "You do not have permission to perform this action.",
  };
};

const requireOwnHospital = (req) => {
  if (!OWN_STOCK_ROLES.includes(req.user && req.user.role)) return null;
  if (!getOwnHospitalId(req)) {
    return { status: 403, message: missingOwnHospitalMessage(req.user.role) };
  }
  return null;
};

// Force own-stock roles to their JWT-derived hospital/depot (never trust body).
const forceOwnHospital = (req, hospital) =>
  OWN_STOCK_ROLES.includes(req.user && req.user.role)
    ? getOwnHospitalId(req)
    : hospital;

module.exports = {
  OWN_STOCK_ROLES,
  NATIONAL_READ_ROLES,
  MANAGE_STOCK_ROLES,
  getOwnHospitalId,
  missingOwnHospitalMessage,
  resolveHospitalScope,
  assertCanManage,
  requireOwnHospital,
  forceOwnHospital,
};
