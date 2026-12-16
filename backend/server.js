require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const Product = require('./models/Product');
const ContactMessage = require('./models/ContactMessage');
const User = require('./models/User');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = process.env.PORT || 5000;
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

const isValidObjectId = id => mongoose.Types.ObjectId.isValid(id) && String(new mongoose.Types.ObjectId(id)) === id;
const productFields = ['sku', 'name', 'price', 'category', 'group', 'colour', 'sizes', 'image', 'description', 'stock'];
function createAuthToken(user) {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is missing in backend/.env');
  }

  return jwt.sign(
    { userId: user._id, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}
function validateProduct(body) {
  const missing = ['name', 'price', 'category', 'group', 'colour', 'sizes', 'image'].filter(key => body[key] === undefined || body[key] === '' || (Array.isArray(body[key]) && !body[key].length));
  if (missing.length) return `Missing required fields: ${missing.join(', ')}`;
  if (!Number.isFinite(Number(body.price)) || Number(body.price) < 0) return 'Price must be a non-negative number.';
  if (body.stock !== undefined && (!Number.isInteger(Number(body.stock)) || Number(body.stock) < 0)) return 'Stock must be a non-negative whole number.';
  if (!Array.isArray(body.sizes) || body.sizes.some(size => typeof size !== 'string' || !size.trim())) return 'Sizes must be a non-empty array of strings.';
  return null;
}

app.get('/api/health', (req, res) => res.json({ status: 'ok', database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' }));

// User registration
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Please fill in all fields.' });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email.' });
    }

    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await User.findOne({ email: normalizedEmail });

    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password
    });

    const token = createAuthToken(user);

    return res.status(201).json({
      message: 'Account created successfully.',
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email
      }
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    return res.status(500).json({ error: 'Could not create your account.' });
  }
});

// User login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Please enter your email and password.' });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const user = await User.findOne({ email: normalizedEmail }).select('+password');

    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = createAuthToken(user);

    return res.status(200).json({
      message: 'Login successful.',
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email
      }
    });
  } catch (error) {
    return res.status(500).json({ error: 'Could not log in. Please try again.' });
  }
});

// Main collection: products.
app.get('/api/products', async (req, res, next) => {
  try {
    const filter = { active: true };
    if (req.query.category) filter.category = new RegExp('^' + String(req.query.category).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
    if (req.query.featured === 'true') filter.featured = true;
    const products = await Product.find(filter).sort({ sku: 1 });
    res.json({ count: products.length, data: products });
  } catch (error) { next(error); }
});

app.get('/api/products/:id', async (req, res, next) => {
  try {
    const id = req.params.id;
    if (!isValidObjectId(id)) return res.status(400).json({ error: 'Invalid product id.' });
    const product = await Product.findById(id);
    if (!product) return res.status(404).json({ error: 'Product not found.' });
    res.json({ data: product });
  } catch (error) { next(error); }
});

app.post('/api/products', async (req, res, next) => {
  try {
    const issue = validateProduct(req.body);
    if (issue) return res.status(400).json({ error: issue });
    const product = await Product.create({ ...req.body, price: Number(req.body.price), stock: Number(req.body.stock || 0) });
    res.status(201).json({ message: 'Product created.', data: product });
  } catch (error) {
    if (error.code === 11000) return res.status(400).json({ error: 'A product with this SKU already exists.' });
    next(error);
  }
});

app.put('/api/products/:id', async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid product id.' });
    if (!Object.keys(req.body || {}).length) return res.status(400).json({ error: 'Provide at least one field to update.' });
    if (req.body.price !== undefined && (!Number.isFinite(Number(req.body.price)) || Number(req.body.price) < 0)) return res.status(400).json({ error: 'Price must be a non-negative number.' });
    if (req.body.sizes !== undefined && (!Array.isArray(req.body.sizes) || !req.body.sizes.length)) return res.status(400).json({ error: 'Sizes must be a non-empty array.' });
    const update = { ...req.body };
    if (update.price !== undefined) update.price = Number(update.price);
    if (update.stock !== undefined) update.stock = Number(update.stock);
    const product = await Product.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
    if (!product) return res.status(404).json({ error: 'Product not found.' });
    res.json({ message: 'Product updated.', data: product });
  } catch (error) { next(error); }
});

app.delete('/api/products/:id', async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid product id.' });
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) return res.status(404).json({ error: 'Product not found.' });
    res.json({ message: 'Product deleted.', data: product });
  } catch (error) { next(error); }
});

// Visitor-created second collection: contact messages.
app.get('/api/messages', async (req, res, next) => {
  try {
    const messages = await ContactMessage.find().sort({ createdAt: -1 });
    res.json({ count: messages.length, data: messages });
  } catch (error) { next(error); }
});

app.post('/api/messages', async (req, res, next) => {
  try {
    const { name, email, subject, message } = req.body || {};
    const missing = ['name', 'email', 'subject', 'message'].filter(key => typeof req.body?.[key] !== 'string' || !req.body[key].trim());
    if (missing.length) return res.status(400).json({ error: `Missing required fields: ${missing.join(', ')}` });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return res.status(400).json({ error: 'Please provide a valid email address.' });
    const saved = await ContactMessage.create({ name, email, subject, message });
    res.status(201).json({ message: 'Your message was saved. Thank you for contacting VÉLORA.', data: saved });
  } catch (error) { next(error); }
});

// Serve the Phase 1 frontend from the same origin as the API.
app.use(express.static(FRONTEND_DIR));
app.get('/', (req, res) => res.sendFile(path.join(FRONTEND_DIR, 'landing.html')));
app.use((req, res) => res.status(404).json({ error: 'Route not found.' }));
app.use((error, req, res, next) => {
  console.error(error);
  if (error.name === 'ValidationError') return res.status(400).json({ error: error.message });
  if (error.name === 'CastError') return res.status(400).json({ error: 'Invalid id or field value.' });
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

async function start() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is missing. Create backend/.env using .env.example.');
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Connected to MongoDB.');
  app.listen(PORT, () => console.log(`VÉLORA server running at http://localhost:${PORT}`));
}
start().catch(error => { console.error('Server could not start:', error.message); process.exit(1); });
