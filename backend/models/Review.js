const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  quote: { type: String, required: true, trim: true },
  image: { type: String, required: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  order: { type: Number, required: true }
}, { timestamps: true });

module.exports = mongoose.model('Review', reviewSchema);
