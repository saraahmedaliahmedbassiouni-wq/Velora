require('dotenv').config();
const mongoose = require('mongoose');
const Product = require('./models/Product');
const products = require('./data');

async function seed() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is missing. Create backend/.env using .env.example.');
  await mongoose.connect(uri);
  await Product.deleteMany({});
  await Product.insertMany(products);
  console.log(`Seed complete: inserted ${products.length} VÉLORA products.`);
  await mongoose.disconnect();
}

seed().catch(async error => {
  console.error('Seed failed:', error.message);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
