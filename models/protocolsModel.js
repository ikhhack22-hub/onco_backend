const mongoose = require("mongoose");

// Shared catalogue of therapeutic protocol labels used when declaring needs.
// `normalizedName` keeps lookups stable across casing, accents and spacing so
// the same protocol cannot be registered twice under slightly different forms.
const protocolSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Protocol name is required."],
      trim: true,
      maxlength: [80, "Protocol name is too long."],
    },
    normalizedName: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

const Protocol = mongoose.model("Protocol", protocolSchema);

module.exports = Protocol;
