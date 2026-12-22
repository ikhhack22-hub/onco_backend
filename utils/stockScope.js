// Shared stock ownership/visibility rules.
// - pharmacien: strictly their assigned hospital (from JWT)
// - pch: owns the central PCH depot (system-provisioned), not a care hospital
// - oncologue: their assigned hospital when available (read-only stock info)
// - admin / administration: national visibility
const OWN_STOCK_ROLES = ["pharmacien", "pch"];
const NATIONAL_READ_ROLES = ["admin", "administration"];
const MANAGE_STOCK_ROLES = ["admin", "pharmacien", "pch"];
let pchDepotId = null;

const setPchDepotId = (id) => {
  pchDepotId = id ? (id._id ? id._id.toString() : id.toString()) : null;
  return pchDepotId;
};

const getPchDepotId = () => pchDepotId;

const getOwnHospitalId = (req) => {
  const u = req.user;
  if (!u) return null;
  // PCH owns the central depot but does not belong to a care hospital.
  if (u.role === "pch") {
    if (req && req.pchDepotId) return req.pchDepotId.toString();
    if (getPchDepotId()) return getPchDepotId();
    const fromUser = u.pchDepot || (u.hospital && u.hospital.isPchDepot ? u.hospital : null);
    if (fromUser) return fromUser._id ? fromUser._id.toString() : fromUser.toString();
    // Legacy fallback: older PCH accounts stored depot id in hospital before
    // PCH was detached from care-hospital affiliation. Treat as depot scope only.
    const legacy = u.hospital;
    return legacy ? (legacy._id ? legacy._id.toString() : legacy.toString()) : null;
  }
  const h = u.hospital;
  if (!h) return null;
  return h._id ? h._id.toString() : h.toString();
};

const missingOwnHospitalMessage = (role) =>
  role === "pch"
    ? "PCH central depot is unavailable."
    : "User has no assigned hospital.";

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
  setPchDepotId,
  getPchDepotId,
};
