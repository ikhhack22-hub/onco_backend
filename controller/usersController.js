const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const User = require("../models/usersModel");
const factory = require("../utils/factoryHandler");
const { ensurePchDepot } = require("../utils/pchDepot");

const signToken = (id) =>
  jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "7d",
  });

const safeUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  hospital: user.hospital,
});

// @desc    Login user
// @route   POST /api/users/login
// @access  Public
exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        status: "fail",
        message: "Please provide email and password",
      });
    }

    const user = await User.findOne({ email })
      .select("+password")
      .populate("hospital", "name city kind isPchDepot");
    if (!user) {
      return res.status(401).json({
        status: "fail",
        message: "Incorrect email or password",
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({
        status: "fail",
        message: "Incorrect email or password",
      });
    }

    // PCH users always own the central depot before returning the session user.
    if (user.role === "pch") {
      const depot = await ensurePchDepot();
      if (!user.hospital || user.hospital._id.toString() !== depot._id.toString()) {
        user.hospital = depot;
        await user.save();
      }
    }

    const token = signToken(user._id);

    res.status(200).json({
      status: "success",
      token,
      data: {
        user: safeUser(user),
      },
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get current logged in user
// @route   GET /api/users/me
// @access  Private
exports.getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate("hospital", "name city kind isPchDepot");
    res.status(200).json({
      status: "success",
      data: { user: safeUser(user) },
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Create/Add user
// @route   POST /api/users
// @access  Private/Admin
exports.createUser = async (req, res, next) => {
  try {
    const { name, email, password, role, hospital } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        status: "fail",
        message: "Please provide name, email, and password",
      });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({
        status: "fail",
        message: "User with this email already exists",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const finalRole = role || "pharmacien";

    // PCH users always own the dedicated central depot, never a care facility.
    const assignedHospital =
      finalRole === "pch" ? (await ensurePchDepot())._id : (hospital || null);

    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      role: finalRole,
      hospital: assignedHospital,
    });

    res.status(201).json({
      status: "success",
      data: {
        user: safeUser(user),
      },
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get all users
// @route   GET /api/users
// @access  Private/Admin
// Generic list with the existing populate/sort behavior.
exports.getUsers = factory.getAll(User, {
  sort: "-createdAt",
  populate: { path: "hospital", select: "name city kind isPchDepot" },
});

// @desc    Get single user
// @route   GET /api/users/:id
// @access  Private/Admin
exports.getUser = factory.getOne(User, {
  notFoundMessage: "User not found",
  populate: { path: "hospital", select: "name city kind isPchDepot" },
});

// @desc    Update user
// @route   PATCH /api/users/:id
// @access  Private/Admin
exports.updateUser = async (req, res, next) => {
  try {
    const { name, email, password, role, hospital } = req.body;
    const existing = await User.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({
        status: "fail",
        message: "User not found",
      });
    }
    const nextRole = role !== undefined ? role : existing.role;
    const updates = {};

    if (name !== undefined) updates.name = name;
    if (email !== undefined) updates.email = email;
    if (role !== undefined) updates.role = role;
    if (nextRole === "pch") {
      updates.hospital = (await ensurePchDepot())._id;
    } else if (hospital !== undefined) {
      updates.hospital = hospital || null;
    } else if (existing.role === "pch") {
      // No longer PCH: detach from the central depot unless another hospital was given.
      updates.hospital = null;
    }
    if (password) {
      updates.password = await bcrypt.hash(password, 10);
    }

    const user = await User.findByIdAndUpdate(req.params.id, updates, {
      returnDocument: 'after',
      runValidators: true,
    }).populate("hospital", "name city kind isPchDepot");

    if (!user) {
      return res.status(404).json({
        status: "fail",
        message: "User not found",
      });
    }

    res.status(200).json({
      status: "success",
      data: {
        user: safeUser(user),
      },
    });
  } catch (err) {
    if (err && err.code === 11000) {
      return res.status(409).json({
        status: "fail",
        message: "Email is already in use by another user.",
      });
    }
    next(err);
  }
};

// @desc    Delete user
// @route   DELETE /api/users/:id
// @access  Private/Admin
exports.deleteUser = factory.deleteOne(User, {
  notFoundMessage: "User not found",
});
