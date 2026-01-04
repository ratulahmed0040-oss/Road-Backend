const mongoose = require("mongoose");
const Experience = mongoose.Schema({
  uniqueId: {
    type: Number,
    unique: true,
    required: true,
  },
  experienceName: {
    type: "string",
    require: "true",
    unique: "true",
  },
  description: {
    type: "string",
    require: "true",
  },
});

module.exports = Experience;
