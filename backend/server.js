require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const Product = require('./models/Product');
const ContactMessage = require('./models/ContactMessage');
const User = require('./models/User');
const Category = require('./models/Category');
const Review = require('./models/Review');
const PendingUser = require('./models/PendingUser');
const { isConfigured, sendVerificationCode } = require('./mailer');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 5000;
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

const isValidObjectId = id => mongoose.Types.ObjectId.isValid(id) && String(new mongoose.Types.ObjectId(id)) === id;
const productFields = ['sku', 'name', 'price', 'category', 'group', 'colour', 'sizes', 'image', 'description', 'stock'];
function createAuthToken(user, expiresIn = '7d') {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is missing in backend/.env');
  }

  return jwt.sign(
    { userId: user._id, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn }
  );
}
const CODE_LIFETIME = 10 * 60 * 1000;
const RESEND_DELAY = 60 * 1000;
const MAX_SENDS = 3;
const MAX_ATTEMPTS = 5;
const MAX_REGISTRATIONS = 3;

function passwordIssue(password) {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Z]/.test(password)) return 'Password must include at least one uppercase letter.';
  if (!/[0-9]/.test(password)) return 'Password must include at least one number.';
  return null;
}

const hashValue = value => crypto.createHmac('sha256', process.env.JWT_SECRET).update(value).digest('hex');
const createCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

async function authenticateToken(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      return res.status(401).json({ error: 'Please sign in to continue.' });
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.userId);
    if (!user) return res.status(401).json({ error: 'Your account is no longer available.' });
    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Your session is invalid or expired. Please sign in again.' });
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator access is required.' });
  }
  next();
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

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body || {};

    if ([name, email, password].some(value => typeof value !== 'string') || !name.trim() || !email.trim() || !password) {
      return res.status(400).json({ error: 'Please fill in all fields.' });
    }

    const normalizedEmail = email.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email.' });
    }

    const issue = passwordIssue(password);
    if (issue) return res.status(400).json({ error: issue });

    if (await User.exists({ email: normalizedEmail })) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    if (!process.env.JWT_SECRET || !isConfigured()) {
      console.error('Registration needs JWT_SECRET, BREVO_API_KEY and EMAIL_FROM in backend/.env');
      return res.status(503).json({ error: 'Email verification is not available right now.' });
    }

    if (await PendingUser.countDocuments({ email: normalizedEmail }) >= MAX_REGISTRATIONS) {
      return res.status(429).json({ error: 'Too many attempts for this email. Please try again in an hour.' });
    }

    const registrationId = crypto.randomBytes(32).toString('hex');
    const code = createCode();
    const pending = await PendingUser.create({
      registrationHash: hashValue(registrationId),
      name: name.trim(),
      email: normalizedEmail,
      passwordHash: await bcrypt.hash(password, 12),
      codeHash: hashValue(`${registrationId}:${code}`),
      codeExpiresAt: new Date(Date.now() + CODE_LIFETIME),
      lastSentAt: new Date()
    });

    try {
      await sendVerificationCode(normalizedEmail, code);
    } catch (error) {
      console.error('Verification email failed:', error.message);
      await PendingUser.deleteOne({ _id: pending._id });
      return res.status(502).json({ error: 'We could not send the verification email. Please try again.' });
    }

    return res.status(202).json({ message: 'Verification code sent.', registrationId });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Could not create your account.' });
  }
});

app.post('/api/auth/verify', async (req, res) => {
  try {
    const { registrationId, code } = req.body || {};
    if (typeof registrationId !== 'string' || typeof code !== 'string' || !/^[0-9]{6}$/.test(code)) {
      return res.status(400).json({ error: 'Please enter the 6-digit code.' });
    }

    const pending = await PendingUser.findOneAndUpdate(
      { registrationHash: hashValue(registrationId), codeExpiresAt: { $gt: new Date() }, attempts: { $lt: MAX_ATTEMPTS } },
      { $inc: { attempts: 1 } },
      { new: true }
    );

    if (!pending) {
      return res.status(400).json({ error: 'This code has expired. Please request a new one.' });
    }

    const expected = Buffer.from(pending.codeHash, 'hex');
    const received = Buffer.from(hashValue(`${registrationId}:${code}`), 'hex');
    if (!crypto.timingSafeEqual(expected, received)) {
      return res.status(400).json({ error: 'Incorrect code. Please try again.' });
    }

    const user = new User({ name: pending.name, email: pending.email, password: pending.passwordHash });
    user.$locals.passwordHashed = true;
    await user.save();
    await PendingUser.deleteMany({ email: pending.email });

    return res.status(201).json({ message: 'Account created successfully.' });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    console.error(error);
    return res.status(500).json({ error: 'Could not verify your email.' });
  }
});

app.post('/api/auth/resend', async (req, res) => {
  try {
    const { registrationId } = req.body || {};
    if (typeof registrationId !== 'string') {
      return res.status(400).json({ error: 'Please register again.' });
    }

    const code = createCode();
    const pending = await PendingUser.findOneAndUpdate(
      { registrationHash: hashValue(registrationId), sends: { $lt: MAX_SENDS }, lastSentAt: { $lte: new Date(Date.now() - RESEND_DELAY) } },
      {
        $set: {
          codeHash: hashValue(`${registrationId}:${code}`),
          codeExpiresAt: new Date(Date.now() + CODE_LIFETIME),
          lastSentAt: new Date(),
          attempts: 0
        },
        $inc: { sends: 1 }
      },
      { new: true }
    );

    if (!pending) {
      return res.status(429).json({ error: 'Please wait a minute before requesting another code. You can request up to 2 new codes.' });
    }

    try {
      await sendVerificationCode(pending.email, code);
    } catch (error) {
      console.error('Verification email failed:', error.message);
      return res.status(502).json({ error: 'We could not send the verification email. Please try again.' });
    }

    return res.json({ message: 'A new code has been sent.' });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Could not send a new code.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password, remember } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Please enter your email and password.' });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const user = await User.findOne({ email: normalizedEmail }).select('+password');

    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = createAuthToken(user, remember ? '30d' : '1d');

    return res.status(200).json({
      message: 'Login successful.',
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    return res.status(500).json({ error: 'Could not log in. Please try again.' });
  }
});

app.get('/api/auth/me', authenticateToken, (req, res) => {
  res.json({ user: { id: req.user._id, name: req.user.name, email: req.user.email, role: req.user.role } });
});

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

app.post('/api/products', authenticateToken, requireAdmin, async (req, res, next) => {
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

app.put('/api/products/:id', authenticateToken, requireAdmin, async (req, res, next) => {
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

app.delete('/api/products/:id', authenticateToken, requireAdmin, async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid product id.' });
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) return res.status(404).json({ error: 'Product not found.' });
    res.json({ message: 'Product deleted.', data: product });
  } catch (error) { next(error); }
});

app.get('/api/messages', authenticateToken, requireAdmin, async (req, res, next) => {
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

app.get('/api/categories', async (req, res, next) => {
  try {
    const categories = await Category.find().sort({ order: 1 });
    res.json({ count: categories.length, data: categories });
  } catch (error) { next(error); }
});

app.get('/api/reviews', async (req, res, next) => {
  try {
    const reviews = await Review.find().sort({ order: 1 });
    res.json({ count: reviews.length, data: reviews });
  } catch (error) { next(error); }
});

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
