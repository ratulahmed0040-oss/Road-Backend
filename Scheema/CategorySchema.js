const mongoose = require("mongoose");
let uniqueValidator = require("mongoose-unique-validator");

const CategorySchema = mongoose.Schema({
  uniqueId: {
    type: Number,
    unique: true,
    required: true,
  },
  categoryName: {
    type: String,
    unique: true,
    required: true,
  },
});

CategorySchema.plugin(uniqueValidator);

module.exports = CategorySchema;
