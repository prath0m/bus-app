const validator = require('validator');

// Emails are stored trimmed + lowercased. Older parent accounts went through
// express-validator's normalizeEmail(), which also strips Gmail dots and
// "+tags" (john.doe@gmail.com -> johndoe@gmail.com), while owners created by
// scripts/createOwner.js kept them. Looking up both spellings lets everyone
// log in regardless of which path created their account.
const canonicalEmail = (email = '') => String(email).trim().toLowerCase();

const emailLookupVariants = (email = '') => {
  const canonical = canonicalEmail(email);
  const legacy = validator.normalizeEmail(canonical) || canonical;
  return [...new Set([canonical, legacy])];
};

// The older spelling of an address, or null when it has none. Different
// addresses can share one (john-smith@yahoo.com and john@yahoo.com both
// become john@yahoo.com), so it is only a fallback, never a first choice.
const legacyEmail = (email = '') => {
  const canonical = canonicalEmail(email);
  const legacy = validator.normalizeEmail(canonical);
  return legacy && legacy !== canonical ? legacy : null;
};

// Finds the account for an address: the exact address first, and the older
// normalized spelling only when no account uses the exact one.
const findUserByEmail = async (User, email, { select } = {}) => {
  const lookup = (value) => (select ? User.findOne({ email: value }).select(select) : User.findOne({ email: value }));
  const exact = await lookup(canonicalEmail(email));
  if (exact) return exact;
  const legacy = legacyEmail(email);
  return legacy ? lookup(legacy) : null;
};

module.exports = { canonicalEmail, emailLookupVariants, legacyEmail, findUserByEmail };
