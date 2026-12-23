// Phone numbers arrive in many shapes ("+91 98765 43210", "098765-43210",
// "9876543210"). Parents are linked to students by the last 10 digits, so
// store Indian numbers as plain 10 digits and anything else as +<digits>.

const digitsOf = (raw = '') => String(raw).replace(/\D/g, '');

const normalizePhone = (raw = '') => {
  const trimmed = String(raw).trim();
  let digits = digitsOf(trimmed);
  if (trimmed.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 10) return digits;
  return digits ? `+${digits}` : '';
};

const phoneSuffix = (number = '') => digitsOf(number).slice(-10);

// Matches any stored number that ends in the same 10 digits. A shorter
// number must never match: an empty or 1-digit suffix would turn into a
// regex that matches every student in the database.
const NEVER_MATCHES = { $in: [] };
const phoneMatchQuery = (number) => {
  const suffix = phoneSuffix(number);
  if (suffix.length !== 10) return NEVER_MATCHES;
  return { $regex: `${suffix}$` };
};

module.exports = { normalizePhone, phoneSuffix, phoneMatchQuery };
