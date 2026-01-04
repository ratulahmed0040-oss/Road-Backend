const mongoose = require("mongoose");
let uniqueValidator = require("mongoose-unique-validator");

const ProductSchema = mongoose.Schema({
  uniqueId: {
    type: Number,
    unique: true,
    required: true,
  },
  productName: {
    type: String,
    required: true,
  },
  description: {
    type: String,
    required: true,
  },


  imageUrls: {
    type: [String], // Array of image URLs
    required: true,
  },
 
});

// Create a compound index for bookname and authorname to ensure they are unique together
// ProductSchema.index({ bookname: 1, authorname: 1 }, { unique: true });

ProductSchema.plugin(uniqueValidator);

module.exports = ProductSchema;
