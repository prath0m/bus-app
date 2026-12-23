// Central place for environment-driven settings, so every module agrees on
// them (the JWT secret used to be duplicated, with its fallback, in 3 files).
require('dotenv').config();

const NODE_ENV = process.env.NODE_ENV || 'development';
const isProduction = NODE_ENV === 'production';

// A fallback secret is only acceptable for local development. In production a
// missing secret would let anyone forge tokens, so refuse to start instead.
const DEV_JWT_SECRET = 'your-super-secret-jwt-key';
const JWT_SECRET = process.env.JWT_SECRET || (isProduction ? null : DEV_JWT_SECRET);
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET must be set when NODE_ENV=production');
}

const toInt = (value, fallback) => {
  const parsed = parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

module.exports = {
  NODE_ENV,
  isProduction,
  isTest: NODE_ENV === 'test',
  PORT: toInt(process.env.PORT, 3001),
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://localhost:27017/school-bus-tracker',
  JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  CORS_ORIGIN: process.env.CORS_ORIGIN || '*',
  // Login/signup attempts allowed per client within the window
  RATE_LIMIT_WINDOW_MS: toInt(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  RATE_LIMIT_MAX_REQUESTS: toInt(process.env.RATE_LIMIT_MAX_REQUESTS, 20),
  TRUST_PROXY: process.env.TRUST_PROXY === 'true',
};
