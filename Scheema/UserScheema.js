const mongoose = require("mongoose");
let uniqueValidator = require("mongoose-unique-validator");
const userSchema = mongoose.Schema({
  name: {
    type: "string",
    require: "true",
  },
  uniqueId: { type: String, required: true, unique: true }, // Unique constraint
  email: {
    type: "string",
    require: "true",
    unique: "true",
  },
  mobile: {
    type: String,
    require: true,
  },

  permanentAddress: {
    type: "string",
    require: "true",
  },
  currentAddress: {
    type: "string",
    require: "true",
  },
  password: {
    type: "string",
    require: "true",
  },
 
 
});
userSchema.plugin(uniqueValidator);
module.exports = userSchema;
