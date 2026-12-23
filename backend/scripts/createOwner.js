// Creates a bus owner (or admin) account. The app's sign-up screen only
// creates parents, so owners are added here:
//
//   node scripts/createOwner.js --first Ramesh --last Patil \
//     --email ramesh@example.com --mobile 9876543210 --password secret123
//
// Add --role admin for an admin: it uses the owner app with its own schools
// and students, and can also list every user (GET /api/users).
//
// If the email already belongs to an account, that account gets the role
// (its password is left unchanged).
const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const User = require('../models/User');
const { canonicalEmail, legacyEmail } = require('../utils/email');
const { normalizePhone } = require('../utils/phone');

const ROLES = ['owner', 'admin'];

const args = process.argv.slice(2).reduce((acc, arg, i, all) => {
  if (arg.startsWith('--')) acc[arg.slice(2)] = all[i + 1];
  return acc;
}, {});

const required = ['first', 'last', 'email', 'mobile', 'password'];
const missing = required.filter((key) => !args[key]);
const role = args.role || 'owner';

async function main() {
  if (!ROLES.includes(role)) {
    console.error(`--role must be one of: ${ROLES.join(', ')}`);
    process.exitCode = 1;
    return;
  }
  if (!args.email) {
    console.error('Missing: --email');
    process.exitCode = 1;
    return;
  }

  const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/school-bus-tracker';
  await mongoose.connect(MONGODB_URI);

  const email = canonicalEmail(args.email);
  // Exact address only: a look-alike (john.smith vs johnsmith) may be someone else
  const existing = await User.findOne({ email });
  if (existing) {
    existing.role = role;
    await existing.save();
    console.log(`✅ ${existing.email} is now ${role === 'admin' ? 'an admin' : 'an owner'}`);
    return;
  }

  const legacy = legacyEmail(email);
  const similar = legacy && await User.findOne({ email: legacy });
  if (similar) {
    console.error(`No account uses ${email}, but ${similar.email} does. If that is the same person, run again with --email ${similar.email}`);
    process.exitCode = 1;
    return;
  }

  if (missing.length) {
    console.error(`Missing: ${missing.map((m) => `--${m}`).join(' ')}`);
    process.exitCode = 1;
    return;
  }

  const user = await User.create({
    firstName: args.first,
    lastName: args.last,
    email,
    mobileNumber: normalizePhone(args.mobile),
    password: args.password,
    role
  });
  console.log(`✅ Created ${role} ${user.email} (${user._id})`);
}

main()
  .catch((error) => {
    console.error(`❌ Failed to create ${role}:`, error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
