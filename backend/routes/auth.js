const express = require('express');
const { body } = require('express-validator');
const User = require('../models/User');
const Student = require('../models/Student');
const config = require('../config');
const { authenticate, generateToken } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');
const { sendError, handleRouteError, rejectInvalid } = require('../utils/http');
const { normalizePhone, phoneSuffix, phoneMatchQuery } = require('../utils/phone');
const { canonicalEmail, emailLookupVariants } = require('../utils/email');

const router = express.Router();

// Slows down password guessing. Keyed by client + email so one parent
// mistyping their password doesn't lock out everyone behind the same Wi-Fi.
const authLimiter = createRateLimiter({
  windowMs: config.RATE_LIMIT_WINDOW_MS,
  max: config.RATE_LIMIT_MAX_REQUESTS,
  keyFn: (req) => `${req.ip}|${canonicalEmail(req.body && req.body.email)}`
});

// Emails are only trimmed and lowercased. express-validator's normalizeEmail()
// used to also strip Gmail dots, so owners created with "first.last@gmail.com"
// by scripts/createOwner.js could never log in.
const emailRule = body('email')
  .isString().withMessage('Please enter a valid email address')
  .customSanitizer(canonicalEmail)
  .isEmail().withMessage('Please enter a valid email address');

const signupValidation = [
  body('firstName').isString().trim().notEmpty().withMessage('First name is required')
    .isLength({ max: 50 }).withMessage('First name cannot exceed 50 characters'),
  body('lastName').isString().trim().notEmpty().withMessage('Last name is required')
    .isLength({ max: 50 }).withMessage('Last name cannot exceed 50 characters'),
  emailRule,
  body('mobileNumber').isString().customSanitizer(normalizePhone)
    .notEmpty().withMessage('Mobile number is required'),
  body('password').isString().isLength({ min: 6 }).withMessage('Password must be at least 6 characters long')
];

const loginValidation = [
  emailRule,
  body('password').isString().notEmpty().withMessage('Password is required')
];

// @route   POST /api/auth/signup
// @desc    Register a new parent. Owner accounts are created on the server
//          with scripts/createOwner.js, never through the app.
// @access  Public
router.post('/signup', authLimiter, signupValidation, async (req, res) => {
  if (rejectInvalid(req, res)) return;
  try {
    const { firstName, lastName, email, mobileNumber, password } = req.body;

    // Only parents whose number the bus owner has already saved on a student
    // can register — that number is what links the parent to their children.
    if (phoneSuffix(mobileNumber).length !== 10) {
      return sendError(res, 400, 'Please enter a valid 10-digit mobile number');
    }
    const childCount = await Student.countDocuments({
      contactNumber: phoneMatchQuery(mobileNumber),
      isActive: true
    });
    if (childCount === 0) {
      return sendError(
        res,
        403,
        'This mobile number is not linked to any student. Please ask your bus owner to add it to your child\'s details first.'
      );
    }

    const [emailTaken, mobileTaken] = await Promise.all([
      User.exists({ email: { $in: emailLookupVariants(email) } }),
      User.exists({ mobileNumber: phoneMatchQuery(mobileNumber) })
    ]);
    if (emailTaken) return sendError(res, 409, 'User with this email already exists');
    if (mobileTaken) return sendError(res, 409, 'User with this mobile number already exists');

    const user = await User.create({
      firstName,
      lastName,
      email,
      mobileNumber,
      password,
      role: 'parent'
    });

    res.status(201).json({
      success: true,
      message: 'Account created successfully',
      data: { token: generateToken(user._id), user: user.toPublic() }
    });
  } catch (error) {
    handleRouteError(res, error, 'Internal server error. Please try again later.');
  }
});

// @route   POST /api/auth/login
// @desc    Login user
// @access  Public
router.post('/login', authLimiter, loginValidation, async (req, res) => {
  if (rejectInvalid(req, res)) return;
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email: { $in: emailLookupVariants(email) } }).select('+password');
    if (!user || !(await user.comparePassword(password))) {
      return sendError(res, 401, 'Invalid email or password');
    }
    if (!user.isActive) {
      return sendError(res, 401, 'Account has been deactivated. Please contact support.');
    }

    user.lastLogin = new Date();
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Login successful',
      data: { token: generateToken(user._id), user: user.toPublic() }
    });
  } catch (error) {
    handleRouteError(res, error, 'Internal server error. Please try again later.');
  }
});

// @route   POST /api/auth/verify
// @desc    Verify JWT token and return the current user
// @access  Private
router.post('/verify', authenticate, (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Token is valid',
    data: { user: req.user.toPublic() }
  });
});

router.authLimiter = authLimiter;
module.exports = router;
