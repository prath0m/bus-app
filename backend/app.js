// The Express app, without connecting to MongoDB or listening on a port, so
// tests can drive it directly. server.js does the connecting and listening.
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config');
const { sendError } = require('./utils/http');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const schoolRoutes = require('./routes/schools');
const studentRoutes = require('./routes/students');
const paymentRoutes = require('./routes/payments');
const parentRoutes = require('./routes/parent');
const locationRoutes = require('./routes/location');

const app = express();

if (config.TRUST_PROXY) app.set('trust proxy', 1);

app.use(helmet());
app.use(cors({ origin: config.CORS_ORIGIN === '*' ? true : config.CORS_ORIGIN.split(',').map((o) => o.trim()) }));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

app.get('/api/health', (req, res) => {
  res.json({
    status: 'OK',
    message: 'School Bus Tracker API is running',
    timestamp: new Date().toISOString()
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/schools', schoolRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/parent', parentRoutes);
app.use('/api/location', locationRoutes);

// Unknown routes get JSON too (Express's default is an HTML page, which the
// app can't parse)
app.use((req, res) => sendError(res, 404, `Route not found: ${req.method} ${req.path}`));

// Malformed JSON bodies and anything thrown that a route didn't catch
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return sendError(res, 400, 'Request body is not valid JSON');
  }
  if (err.type === 'entity.too.large') {
    return sendError(res, 413, 'Request body is too large');
  }
  console.error('Unhandled error:', err);
  return sendError(res, 500, 'Internal server error');
});

module.exports = app;
