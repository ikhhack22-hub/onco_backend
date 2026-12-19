const express = require("express");
const {
  login,
  getMe,
  createUser,
  getUsers,
  getUser,
  updateUser,
  deleteUser,
} = require("../controller/usersController");
const {
  createUserValidator,
  loginValidator,
  updateUserValidator,
  userIdValidator,
} = require("../utils/validator/usersValidator");
const { protect, restrictTo } = require("../middleware/auth");

const router = express.Router();

router.post("/login", loginValidator, login);

// All routes below require authentication
router.use(protect);

router.get("/me", getMe);

// Admin-only routes
router.use(restrictTo("admin"));

router.route("/").get(getUsers).post(createUserValidator, createUser);
router
  .route("/:id")
  .get(userIdValidator, getUser)
  .patch(updateUserValidator, updateUser)
  .delete(userIdValidator, deleteUser);

module.exports = router;
