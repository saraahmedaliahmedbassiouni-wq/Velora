const mongoose = require('mongoose');

const categorySchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  image: { type: String, required: true },
  alt: { type: String, required: true },
  link: { type: String, required: true },
  order: { type: Number, required: true }
}, { timestamps: true });

module.exports = mongoose.model('Category', categorySchema);
