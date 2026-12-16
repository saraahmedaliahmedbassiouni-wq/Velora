require('dotenv').config();
const mongoose = require('mongoose');
const Product = require('./models/Product');
const Category = require('./models/Category');
const Review = require('./models/Review');
const products = require('./data');
const { categories, reviews } = require('./landing-data');

async function seed() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is missing. Create backend/.env using .env.example.');
  await mongoose.connect(uri);
  await Product.deleteMany({});
  await Product.insertMany(products);
  await Category.deleteMany({});
  await Category.insertMany(categories);
  await Review.deleteMany({});
  await Review.insertMany(reviews);
  console.log(`Seed complete: ${products.length} products, ${categories.length} categories, ${reviews.length} reviews.`);
  await mongoose.disconnect();
}

seed().catch(async error => {
  console.error('Seed failed:', error.message);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
