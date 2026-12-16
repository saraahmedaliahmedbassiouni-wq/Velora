const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
  sku: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true, trim: true },
  price: { type: Number, required: true, min: 0 },
  category: { type: String, required: true, trim: true, index: true },
  group: { type: String, required: true, trim: true },
  colour: { type: String, required: true, trim: true },
  sizes: { type: [String], required: true, validate: v => Array.isArray(v) && v.length > 0 },
  sizeChart: { type: mongoose.Schema.Types.Mixed, default: {} },
  image: { type: String, required: true },
  heroImage: { type: String, default: '', trim: true },
  description: { type: String, required: true, trim: true },
  stock: { type: Number, required: true, min: 0, default: 0 },
  featured: { type: Boolean, default: false },
  active: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = mongoose.model('Product', productSchema);
