require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');

async function main() {
  const email = (process.argv[2] || '').trim().toLowerCase();
  if (!email) {
    console.error('Usage: npm run make-admin -- user@example.com');
    process.exitCode = 1;
    return;
  }
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is missing.');
  await mongoose.connect(process.env.MONGODB_URI);
  const user = await User.findOneAndUpdate(
    { email },
    { $set: { role: 'admin' } },
    { new: true }
  );
  if (!user) {
    console.error(`No account found for ${email}. Register this account first, then run the command again.`);
    process.exitCode = 1;
  } else {
    console.log(`Admin access granted to ${user.email}.`);
  }
  await mongoose.disconnect();
}

main().catch(async error => {
  console.error(error.message);
  try { await mongoose.disconnect(); } catch {}
  process.exitCode = 1;
});
