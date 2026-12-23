const express = require('express');
const { body } = require('express-validator');
const User = require('../models/User');
const { authenticate, requireRole } = require('../middleware/auth');
const { sendError, handleRouteError, rejectInvalid } = require('../utils/http');
const { normalizePhone, phoneSuffix, phoneMatchQuery } = require('../utils/phone');
const { canonicalEmail, emailLookupVariants } = require('../utils/email');

const router = express.Router();

router.use(authenticate);

// @route   GET /api/users/profile
// @desc    Get user profile
// @access  Private
router.get('/profile', (req, res) => {
  res.status(200).json({ success: true, data: { user: req.user.toPublic() } });
});

// @route   PUT /api/users/profile
// @desc    Update user profile (name, email, mobile, bus route)
// @access  Private
router.put('/profile', [
  body('firstName').optional().isString().trim().notEmpty().withMessage('First name cannot be empty')
    .isLength({ max: 50 }).withMessage('First name cannot exceed 50 characters'),
  body('lastName').optional().isString().trim().notEmpty().withMessage('Last name cannot be empty')
    .isLength({ max: 50 }).withMessage('Last name cannot exceed 50 characters'),
  body('email').optional().isString().customSanitizer(canonicalEmail)
    .isEmail().withMessage('Please enter a valid email address'),
  body('mobileNumber').optional().isString().customSanitizer(normalizePhone)
    .matches(/^\+?[1-9]\d{9,14}$/).withMessage('Please enter a valid mobile number'),
  body('busRoute').optional({ values: 'null' }).isString().trim()
    .isLength({ max: 100 }).withMessage('Bus route cannot exceed 100 characters')
], async (req, res) => {
  if (rejectInvalid(req, res)) return;
  try {
    const user = req.user;
    const { firstName, lastName, email, mobileNumber, busRoute } = req.body;

    // Email edits used to be silently ignored while the app said "saved"
    if (email !== undefined && email !== user.email) {
      const taken = await User.exists({ _id: { $ne: user._id }, email: { $in: emailLookupVariants(email) } });
      if (taken) return sendError(res, 409, 'Another account already uses this email');
      user.email = email;
    }

    if (mobileNumber !== undefined && phoneSuffix(mobileNumber) !== phoneSuffix(user.mobileNumber)) {
      // A parent's number is what links them to their children; changing it
      // here would silently unlink them (or link them to someone else's).
      if (user.role === 'parent') {
        return sendError(res, 403, 'Your mobile number links you to your children. Ask your bus owner to update it.');
      }
      const taken = await User.exists({ _id: { $ne: user._id }, mobileNumber: phoneMatchQuery(mobileNumber) });
      if (taken) return sendError(res, 409, 'Another account already uses this mobile number');
      user.mobileNumber = mobileNumber;
    }

    if (firstName !== undefined) user.firstName = firstName;
    if (lastName !== undefined) user.lastName = lastName;
    if (busRoute !== undefined) user.busRoute = busRoute || undefined;

    await user.save();
    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      data: { user: user.toPublic() }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update profile');
  }
});

// @route   PUT /api/users/password
// @desc    Change password (requires the current one)
// @access  Private
router.put('/password', [
  body('currentPassword').isString().notEmpty().withMessage('Current password is required'),
  body('newPassword').isString().isLength({ min: 6 }).withMessage('New password must be at least 6 characters long')
], async (req, res) => {
  if (rejectInvalid(req, res)) return;
  try {
    const { currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user._id).select('+password');
    if (!(await user.comparePassword(currentPassword))) {
      return sendError(res, 400, 'Current password is incorrect');
    }
    if (currentPassword === newPassword) {
      return sendError(res, 400, 'New password must be different from the current one');
    }
    user.password = newPassword;
    await user.save();
    res.json({ success: true, message: 'Password changed successfully' });
  } catch (error) {
    handleRouteError(res, error, 'Failed to change password');
  }
});

// @route   GET /api/users
// @desc    Get all users (admin only)
// @access  Private
router.get('/', requireRole('admin'), async (req, res) => {
  try {
    const users = await User.find({ isActive: true });
    res.status(200).json({
      success: true,
      data: { users: users.map((user) => user.toPublic()), count: users.length }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch users');
  }
});

module.exports = router;
