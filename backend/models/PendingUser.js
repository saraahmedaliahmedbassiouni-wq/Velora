const mongoose = require('mongoose');

const pendingUserSchema = new mongoose.Schema({
  registrationHash: { type: String, required: true, unique: true },
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, lowercase: true, trim: true, index: true },
  passwordHash: { type: String, required: true },
  codeHash: { type: String, required: true },
  codeExpiresAt: { type: Date, required: true },
  lastSentAt: { type: Date, required: true },
  sends: { type: Number, default: 1 },
  attempts: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now, expires: 3600 }
});

module.exports = mongoose.model('PendingUser', pendingUserSchema);
