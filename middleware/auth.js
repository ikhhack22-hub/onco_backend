const jwt = require("jsonwebtoken");
const User = require("../models/usersModel");
const { ensurePchDepot } = require("../utils/pchDepot");

// Protect routes - require valid JWT
exports.protect = async (req, res, next) => {
  try {
    let token;
    const auth = req.headers.authorization;
    if (auth && auth.startsWith("Bearer ")) {
      token = auth.split(" ")[1];
    }

    if (!token) {
      return res.status(401).json({
        status: "fail",
        message: "You are not logged in. Please log in to get access.",
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const currentUser = await User.findById(decoded.id);
    if (!currentUser) {
      return res.status(401).json({
        status: "fail",
        message: "The user belonging to this token no longer exists.",
      });
    }

    // PCH users always own the central depot, never a care facility.
    if (currentUser.role === "pch") {
      const depot = await ensurePchDepot();
      if (
        !currentUser.hospital ||
        currentUser.hospital.toString() !== depot._id.toString()
      ) {
        currentUser.hospital = depot._id;
        await currentUser.save();
      }
    }

    req.user = currentUser;
    next();
  } catch (err) {
    if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError") {
      return res.status(401).json({
        status: "fail",
        message: "Invalid or expired token. Please log in again.",
      });
    }
    next(err);
  }
};

// Restrict to certain roles
exports.restrictTo = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        status: "fail",
        message: "You do not have permission to perform this action.",
      });
    }
    next();
  };
};
