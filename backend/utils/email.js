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

module.exports = { canonicalEmail, emailLookupVariants };
