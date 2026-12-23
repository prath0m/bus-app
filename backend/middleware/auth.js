const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { JWT_SECRET, JWT_EXPIRES_IN } = require('../config');
const { sendError } = require('../utils/http');
const { phoneSuffix, phoneMatchQuery } = require('../utils/phone');

// Verifies the Bearer token and attaches the user to req.user
const authenticate = async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) {
    return sendError(res, 401, 'Access token required');
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.userId);
    if (!user || !user.isActive) {
      return sendError(res, 401, 'Invalid or expired token');
    }
    req.user = user;
    next();
  } catch (error) {
    return sendError(res, 401, 'Invalid or expired token');
  }
};

// Use after authenticate: requireRole('owner') or requireRole('owner', 'admin')
const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return sendError(res, 403, 'You do not have access to this feature');
  }
  next();
};

const requireOwner = [authenticate, requireRole('owner', 'admin')];

// Several owner routes still carry the owner's id in the URL
// (/schools/user/:userId). It must be the caller's own id: trusting it is how
// anyone could read another owner's students before.
const requireSelf = (param = 'userId') => (req, res, next) => {
  if (String(req.params[param]) !== String(req.user._id)) {
    return sendError(res, 403, 'You can only access your own data');
  }
  next();
};

const generateToken = (userId) => jwt.sign({ userId }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

module.exports = {
  authenticate,
  requireRole,
  requireOwner,
  requireSelf,
  generateToken,
  phoneSuffix,
  phoneMatchQuery,
};
