const express = require('express');
const { body } = require('express-validator');
const Student = require('../models/Student');
const School = require('../models/School');
const Payment = require('../models/Payment');
const { requireOwner, requireSelf } = require('../middleware/auth');
const { sendError, handleRouteError, rejectInvalid } = require('../utils/http');
const { serializeStudent } = require('../utils/serializers');
const { normalizePhone } = require('../utils/phone');

const router = express.Router();

// Owners only, and only their own students. (These routes used to have no
// authentication, so anyone could list every student's phone number.)
router.use(requireOwner);

const PAYMENT_MODES = ['Cash', 'Online'];
const PAYMENT_PERIODS = ['Monthly', 'Quarterly', 'Half Yearly', 'Yearly', 'Custom'];
const SCHOOL_FIELDS = 'schoolName schoolAddress timing shift';

const studentFields = (optional) => {
  const field = (name) => (optional ? body(name).optional() : body(name));
  return [
    field('name').isString().trim().notEmpty().withMessage('Student name is required')
      .isLength({ max: 100 }).withMessage('Student name cannot exceed 100 characters'),
    field('schoolId').isMongoId().withMessage('Please select a school'),
    field('contactNumber').isString().customSanitizer(normalizePhone)
      .matches(/^\+?[1-9]\d{9,14}$/).withMessage('Please enter a valid contact number'),
    field('paymentMode').isIn(PAYMENT_MODES).withMessage('Payment mode must be Cash or Online'),
    field('paymentPeriod').isIn(PAYMENT_PERIODS).withMessage('Please select a valid payment period'),
    field('totalYearlyPayment').isFloat({ gt: 0 }).withMessage('Amount must be greater than 0').toFloat(),
    body('dateOfJoining').optional({ values: 'falsy' }).isISO8601().withMessage('Date of joining must be a valid date (YYYY-MM-DD)')
  ];
};

const findOwnStudent = (req) =>
  Student.findOne({ _id: req.params.studentId, userId: req.user._id }).populate('schoolId', SCHOOL_FIELDS);

const findOwnSchool = (req, schoolId) => School.findOne({ _id: schoolId, userId: req.user._id });

const findDuplicateName = (req, { name, schoolId }, excludeId) =>
  Student.findOne({
    userId: req.user._id,
    schoolId,
    name,
    isActive: true,
    ...(excludeId ? { _id: { $ne: excludeId } } : {})
  }).collation({ locale: 'en', strength: 2 });

// Create a new student
router.post('/create', studentFields(false), async (req, res) => {
  if (rejectInvalid(req, res)) return;
  try {
    const { name, dateOfJoining, schoolId, contactNumber, paymentMode, paymentPeriod, totalYearlyPayment } = req.body;

    if (!(await findOwnSchool(req, schoolId))) {
      return sendError(res, 404, 'School not found');
    }
    if (await findDuplicateName(req, { name, schoolId })) {
      return sendError(res, 409, 'A student with this name already exists in this school');
    }

    const student = await Student.create({
      name,
      dateOfJoining: dateOfJoining ? new Date(dateOfJoining) : Date.now(),
      schoolId,
      contactNumber,
      paymentMode,
      paymentPeriod,
      totalYearlyPayment,
      userId: req.user._id
    });
    await student.populate('schoolId', SCHOOL_FIELDS);

    res.status(201).json({
      success: true,
      message: 'Student created successfully',
      data: { student: serializeStudent(student) }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create student');
  }
});

const listOwnStudents = async (req, res) => {
  try {
    const students = await Student.find({ userId: req.user._id, isActive: true })
      .populate('schoolId', SCHOOL_FIELDS)
      .sort({ name: 1 });
    res.json({
      success: true,
      message: 'Students fetched successfully',
      data: { count: students.length, students: students.map(serializeStudent) }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch students');
  }
};

// All of the caller's active students
router.get('/', listOwnStudents);
router.get('/user/:userId', requireSelf(), listOwnStudents);

// Check if the caller has any students
router.get('/check/:userId', requireSelf(), async (req, res) => {
  try {
    const studentCount = await Student.countDocuments({ userId: req.user._id, isActive: true });
    res.json({
      success: true,
      message: 'Student check completed successfully',
      data: { hasStudents: studentCount > 0, studentCount }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to check students');
  }
});

// Students of one of the caller's schools
router.get('/school/:schoolId', async (req, res) => {
  try {
    if (!(await findOwnSchool(req, req.params.schoolId))) {
      return sendError(res, 404, 'School not found');
    }
    const students = await Student.find({ schoolId: req.params.schoolId, userId: req.user._id, isActive: true })
      .populate('schoolId', SCHOOL_FIELDS)
      .sort({ name: 1 });
    res.json({
      success: true,
      message: 'Students fetched successfully',
      data: { count: students.length, students: students.map(serializeStudent) }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch students');
  }
});

// Get a specific student by ID
router.get('/:studentId', async (req, res) => {
  try {
    const student = await findOwnStudent(req);
    if (!student) return sendError(res, 404, 'Student not found');
    res.json({ success: true, message: 'Student fetched successfully', data: { student: serializeStudent(student) } });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch student');
  }
});

// Update a student. Changing the fee, period or join date regenerates the
// not-yet-paid part of their schedule so new bills use the new terms.
router.put('/:studentId', studentFields(true), async (req, res) => {
  if (rejectInvalid(req, res)) return;
  try {
    const student = await findOwnStudent(req);
    if (!student) return sendError(res, 404, 'Student not found');

    const { name, dateOfJoining, schoolId, contactNumber, paymentMode, paymentPeriod, totalYearlyPayment } = req.body;

    if (schoolId !== undefined && String(schoolId) !== String(student.schoolId?._id)) {
      if (!(await findOwnSchool(req, schoolId))) {
        return sendError(res, 404, 'School not found');
      }
      student.schoolId = schoolId;
    }

    // Bills are monthly, so only the join *month* matters to the schedule; a
    // name or phone edit must not regenerate anything
    const scheduleKey = () => {
      const join = new Date(student.dateOfJoining);
      return [student.paymentPeriod, student.totalYearlyPayment, join.getFullYear(), join.getMonth()].join('|');
    };
    const previous = { paymentPeriod: student.paymentPeriod, totalYearlyPayment: student.totalYearlyPayment };
    const scheduleBefore = scheduleKey();

    if (name !== undefined) student.name = name;
    if (dateOfJoining) student.dateOfJoining = new Date(dateOfJoining);
    if (contactNumber !== undefined) student.contactNumber = contactNumber;
    if (paymentMode !== undefined) student.paymentMode = paymentMode;
    if (paymentPeriod !== undefined) student.paymentPeriod = paymentPeriod;
    if (totalYearlyPayment !== undefined) student.totalYearlyPayment = totalYearlyPayment;

    const targetSchoolId = student.schoolId?._id || student.schoolId;
    if (await findDuplicateName(req, { name: student.name, schoolId: targetSchoolId }, student._id)) {
      return sendError(res, 409, 'A student with this name already exists in this school');
    }

    await student.save();

    if (scheduleKey() !== scheduleBefore) {
      await Payment.rebuildUnpaidSchedule(student, { previous });
    }

    await student.populate('schoolId', SCHOOL_FIELDS);
    res.json({ success: true, message: 'Student updated successfully', data: { student: serializeStudent(student) } });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update student');
  }
});

// Soft delete a student (set isActive to false). Their payment history is
// kept; they just stop appearing on dashboards and stop being billed.
router.delete('/:studentId', async (req, res) => {
  try {
    const student = await findOwnStudent(req);
    if (!student) return sendError(res, 404, 'Student not found');

    student.isActive = false;
    await student.save();

    res.json({
      success: true,
      message: 'Student deleted successfully',
      data: { deletedStudent: { id: student._id, name: student.name } }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete student');
  }
});

module.exports = router;
