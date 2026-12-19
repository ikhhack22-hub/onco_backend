const Hospital = require("../models/hospitalsModel");
const factory = require("../utils/factoryHandler");

// Hospital CRUD is generic, so it uses the shared factory handlers.
// Route validators enforce field/enum rules before these handlers run.
exports.getHospitals = factory.getAll(Hospital, { sort: "name" });

exports.getHospital = factory.getOne(Hospital, {
  notFoundMessage: "Hospital not found",
});

exports.createHospital = factory.createOne(Hospital);

exports.updateHospital = factory.updateOne(Hospital, {
  notFoundMessage: "Hospital not found",
});

exports.deleteHospital = factory.deleteOne(Hospital, {
  notFoundMessage: "Hospital not found",
});
