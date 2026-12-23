const express = require('express');
const { body } = require('express-validator');
const School = require('../models/School');
const Student = require('../models/Student');
const { requireOwner, requireSelf } = require('../middleware/auth');
const { sendError, handleRouteError, rejectInvalid } = require('../utils/http');
const { serializeSchool } = require('../utils/serializers');

const router = express.Router();

// Every school route is for bus owners only, and only ever touches the
// caller's own schools. (These routes used to have no authentication at all.)
router.use(requireOwner);

const SHIFTS = ['Morning', 'Afternoon', 'Evening', 'Full Day'];

const schoolFields = (optional) => {
  const field = (name) => (optional ? body(name).optional() : body(name));
  return [
    field('schoolName').isString().trim().notEmpty().withMessage('School name is required')
      .isLength({ max: 100 }).withMessage('School name cannot exceed 100 characters'),
    field('schoolAddress').isString().trim().notEmpty().withMessage('School address is required')
      .isLength({ max: 200 }).withMessage('School address cannot exceed 200 characters'),
    field('timing').isString().trim().notEmpty().withMessage('School timing is required'),
    field('shift').isIn(SHIFTS).withMessage(`Shift must be one of: ${SHIFTS.join(', ')}`)
  ];
};

const findOwnSchool = (req) => School.findOne({ _id: req.params.schoolId, userId: req.user._id });

const findDuplicate = (req, { schoolName, shift }, excludeId) =>
  School.findOne({
    userId: req.user._id,
    schoolName,
    shift,
    ...(excludeId ? { _id: { $ne: excludeId } } : {})
  }).collation({ locale: 'en', strength: 2 }); // case-insensitive name match

// Create a new school
router.post('/create', schoolFields(false), async (req, res) => {
  if (rejectInvalid(req, res)) return;
  try {
    const { schoolName, schoolAddress, timing, shift } = req.body;

    if (await findDuplicate(req, { schoolName, shift })) {
      return sendError(res, 409, `You already have a school "${schoolName}" with ${shift} shift`);
    }

    const school = await School.create({
      schoolName,
      schoolAddress,
      timing,
      shift,
      userId: req.user._id
    });

    res.status(201).json({
      success: true,
      message: 'School created successfully',
      data: { school: serializeSchool(school) }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create school');
  }
});

const listOwnSchools = async (req, res) => {
  try {
    const schools = await School.findByUserId(req.user._id);
    const counts = await Student.aggregate([
      { $match: { userId: req.user._id, isActive: true } },
      { $group: { _id: '$schoolId', count: { $sum: 1 } } }
    ]);
    const countBySchool = new Map(counts.map((c) => [String(c._id), c.count]));

    res.json({
      success: true,
      message: 'Schools fetched successfully',
      data: {
        count: schools.length,
        schools: schools.map((school) => ({
          ...serializeSchool(school),
          studentCount: countBySchool.get(String(school._id)) || 0
        }))
      }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch schools');
  }
};

// All of the caller's schools
router.get('/', listOwnSchools);
router.get('/user/:userId', requireSelf(), listOwnSchools);

// Check if the caller has any schools
router.get('/check/:userId', requireSelf(), async (req, res) => {
  try {
    const schoolCount = await School.countDocuments({ userId: req.user._id });
    res.json({
      success: true,
      message: 'School check completed successfully',
      data: { hasSchools: schoolCount > 0, schoolCount }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to check schools');
  }
});

// Get a specific school by ID
router.get('/:schoolId', async (req, res) => {
  try {
    const school = await findOwnSchool(req);
    if (!school) return sendError(res, 404, 'School not found');
    res.json({ success: true, message: 'School fetched successfully', data: { school: serializeSchool(school) } });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch school');
  }
});

// Update a school
router.put('/:schoolId', schoolFields(true), async (req, res) => {
  if (rejectInvalid(req, res)) return;
  try {
    const school = await findOwnSchool(req);
    if (!school) return sendError(res, 404, 'School not found');

    const { schoolName, schoolAddress, timing, shift } = req.body;
    if (schoolName !== undefined) school.schoolName = schoolName;
    if (schoolAddress !== undefined) school.schoolAddress = schoolAddress;
    if (timing !== undefined) school.timing = timing;
    if (shift !== undefined) school.shift = shift;

    if (await findDuplicate(req, school, school._id)) {
      return sendError(res, 409, `You already have a school "${school.schoolName}" with ${school.shift} shift`);
    }

    await school.save();
    res.json({ success: true, message: 'School updated successfully', data: { school: serializeSchool(school) } });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update school');
  }
});

// Delete a school. Refused while active students still ride to it: deleting
// it anyway used to leave those students pointing at a school that no
// longer exists.
router.delete('/:schoolId', async (req, res) => {
  try {
    const school = await findOwnSchool(req);
    if (!school) return sendError(res, 404, 'School not found');

    const activeStudents = await Student.countDocuments({ schoolId: school._id, isActive: true });
    if (activeStudents > 0) {
      return sendError(
        res,
        409,
        `${school.schoolName} still has ${activeStudents} student${activeStudents === 1 ? '' : 's'}. Move them to another school or remove them first.`
      );
    }

    await school.deleteOne();
    res.json({
      success: true,
      message: 'School deleted successfully',
      data: { deletedSchool: { id: school._id, schoolName: school.schoolName } }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete school');
  }
});

module.exports = router;
