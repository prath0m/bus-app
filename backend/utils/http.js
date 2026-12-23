// Consistent error responses. Every error the app can see has the shape
// { success: false, message, details? } so the client can always show
// `message` (some routes used to send only `error`, others only `message`).

const sendError = (res, status, message, details) => {
  const body = { success: false, message };
  if (details && details.length) body.details = details;
  return res.status(status).json(body);
};

// Turns known Mongoose / Mongo errors into 4xx responses and everything else
// into a logged 500 that doesn't leak internals.
const handleRouteError = (res, error, fallbackMessage) => {
  if (error && error.name === 'ValidationError') {
    return sendError(res, 400, 'Validation failed', Object.values(error.errors).map((e) => e.message));
  }
  if (error && error.name === 'CastError') {
    return sendError(res, 400, 'Invalid ID or value provided');
  }
  if (error && error.code === 11000) {
    return sendError(res, 409, 'This record already exists');
  }
  console.error(`${fallbackMessage}:`, error);
  return sendError(res, 500, fallbackMessage);
};

// Wraps express-validator's result into our error shape. Returns true when
// a response was sent, so routes can `if (rejectInvalid(req, res)) return;`.
const { validationResult } = require('express-validator');

const rejectInvalid = (req, res) => {
  const errors = validationResult(req);
  if (errors.isEmpty()) return false;
  const details = errors.array().map((e) => e.msg);
  sendError(res, 400, details[0] || 'Validation failed', details);
  return true;
};

module.exports = { sendError, handleRouteError, rejectInvalid };
