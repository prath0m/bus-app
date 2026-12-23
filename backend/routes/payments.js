const express = require('express');
const { body } = require('express-validator');
const Payment = require('../models/Payment');
const Student = require('../models/Student');
const { requireOwner, requireSelf } = require('../middleware/auth');
const { sendError, handleRouteError, rejectInvalid } = require('../utils/http');

const router = express.Router();

const monthNames = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const serializePayment = (payment, student) => ({
  id: payment._id,
  studentId: payment.studentId,
  student: student ? {
    id: student._id,
    name: student.name,
    contactNumber: student.contactNumber,
    paymentMode: student.paymentMode,
    school: student.schoolId && student.schoolId._id ? {
      id: student.schoolId._id,
      schoolName: student.schoolId.schoolName
    } : undefined
  } : undefined,
  year: payment.year,
  month: payment.month,
  monthName: monthNames[payment.month - 1],
  amountDue: payment.amountDue,
  amountPaid: payment.amountPaid,
  status: payment.getStatus(),
  dueDate: payment.dueDate,
  paidDate: payment.paidDate,
  paymentMode: payment.paymentMode,
  notes: payment.notes,
  createdAt: payment.createdAt,
  updatedAt: payment.updatedAt
});

// Everything below is owner-only and scoped to the caller's own students
router.use(requireOwner);

const parseMonthQuery = (req) => {
  const now = new Date();
  const year = parseInt(req.query.year, 10);
  const month = parseInt(req.query.month, 10);
  return {
    year: Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : now.getFullYear(),
    month: Number.isInteger(month) && month >= 1 && month <= 12 ? month : now.getMonth() + 1
  };
};

// Makes sure every active student has their ledger rows up to the given
// month, and returns those students
const ensureLedger = async (userId, year, month) => {
  const students = await Student.find({ userId, isActive: true }).populate('schoolId', 'schoolName');
  await Promise.all(students.map((student) => Payment.ensureMonthsForStudent(student, year, month)));
  return students;
};

const findOwnPayment = (req) => Payment.findOne({ _id: req.params.paymentId, userId: req.user._id });

const loadStudentFor = (payment) => Student.findById(payment.studentId).populate('schoolId', 'schoolName');

// GET the most recently paid payments across all of the owner's students
// (for a "recent activity" feed) — sorted by when they were actually paid
router.get('/recent/:userId', requireSelf(), async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 5, 1), 20);

    const payments = await Payment.find({ userId: req.user._id, amountPaid: { $gt: 0 } })
      .sort({ paidDate: -1, updatedAt: -1 })
      .limit(limit);

    const students = await Student.find({ _id: { $in: payments.map((p) => p.studentId) } }).populate('schoolId', 'schoolName');
    const studentById = new Map(students.map((s) => [String(s._id), s]));

    res.json({
      success: true,
      message: 'Recent payments fetched successfully',
      data: { payments: payments.map((p) => serializePayment(p, studentById.get(String(p.studentId)))) }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch recent payments');
  }
});

// GET dashboard summary for a given month (defaults to current month)
router.get('/dashboard/:userId', requireSelf(), async (req, res) => {
  try {
    const { year, month } = parseMonthQuery(req);
    const students = await ensureLedger(req.user._id, year, month);

    const payments = await Payment.find({ studentId: { $in: students.map((s) => s._id) }, year, month });
    const paymentByStudentId = new Map(payments.map((p) => [String(p.studentId), p]));

    const rows = students
      .filter((student) => paymentByStudentId.has(String(student._id)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((student) => serializePayment(paymentByStudentId.get(String(student._id)), student));

    const summary = rows.reduce((acc, row) => {
      acc.totalCollected += row.amountPaid;
      acc.totalPending += Math.max(0, row.amountDue - row.amountPaid);
      if (row.status === 'Paid') acc.paidCount += 1;
      else if (row.status === 'Overdue') acc.overdueCount += 1;
      else acc.dueCount += 1;
      return acc;
    }, { paidCount: 0, dueCount: 0, overdueCount: 0, totalCollected: 0, totalPending: 0 });

    res.json({
      success: true,
      message: 'Dashboard fetched successfully',
      data: {
        year,
        month,
        monthName: monthNames[month - 1],
        totalStudents: rows.length,
        ...summary,
        students: rows
      }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch payment dashboard');
  }
});

// GET billed vs collected for each of the last N months (default 6), ending
// with the current month — for the collection trend chart
router.get('/trend/:userId', requireSelf(), async (req, res) => {
  try {
    const count = Math.min(Math.max(parseInt(req.query.months, 10) || 6, 1), 12);
    const now = new Date();
    const students = await ensureLedger(req.user._id, now.getFullYear(), now.getMonth() + 1);

    const months = Array.from({ length: count }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (count - 1 - i), 1);
      return { year: d.getFullYear(), month: d.getMonth() + 1 };
    });

    const totals = await Payment.aggregate([
      {
        $match: {
          userId: req.user._id,
          studentId: { $in: students.map((s) => s._id) },
          $or: months.map(({ year, month }) => ({ year, month }))
        }
      },
      {
        $group: {
          _id: { year: '$year', month: '$month' },
          billed: { $sum: '$amountDue' },
          collected: { $sum: '$amountPaid' }
        }
      }
    ]);
    const byKey = new Map(totals.map((t) => [`${t._id.year}-${t._id.month}`, t]));

    res.json({
      success: true,
      message: 'Collection trend fetched successfully',
      data: {
        months: months.map(({ year, month }) => {
          const t = byKey.get(`${year}-${month}`);
          return {
            year,
            month,
            monthName: monthNames[month - 1],
            billed: t ? t.billed : 0,
            collected: t ? t.collected : 0
          };
        })
      }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch collection trend');
  }
});

// GET full ledger for one student
router.get('/student/:studentId', async (req, res) => {
  try {
    const student = await Student.findOne({ _id: req.params.studentId, userId: req.user._id }).populate('schoolId', 'schoolName');
    if (!student) return sendError(res, 404, 'Student not found');

    const now = new Date();
    if (student.isActive) {
      await Payment.ensureMonthsForStudent(student, now.getFullYear(), now.getMonth() + 1);
    }

    const payments = await Payment.find({ studentId: student._id }).sort({ year: -1, month: -1 });

    res.json({
      success: true,
      message: 'Payment history fetched successfully',
      data: { count: payments.length, payments: payments.map((p) => serializePayment(p, student)) }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch payment history');
  }
});

const paidDateRule = body('paidDate').optional({ values: 'falsy' }).isISO8601().withMessage('Paid date must be a valid date');
const paymentModeRule = body('paymentMode').optional({ values: 'falsy' }).isIn(['Cash', 'Online']).withMessage('Payment mode must be Cash or Online');

// PUT record a payment for one month.
//   { amount }      adds that much to what's already paid (installments)
//   { amountPaid }  sets the total paid (older clients)
//   neither         pays off whatever is still owed
// paymentMode defaults to the student's own mode (it used to always be Cash).
router.put('/:paymentId/mark-paid', [
  body('amount').optional({ values: 'null' }).isFloat({ gt: 0 }).withMessage('Amount must be greater than 0').toFloat(),
  body('amountPaid').optional({ values: 'null' }).isFloat({ min: 0 }).withMessage('Amount paid cannot be negative').toFloat(),
  body('notes').optional().isString().isLength({ max: 300 }).withMessage('Notes cannot exceed 300 characters'),
  paymentModeRule,
  paidDateRule
], async (req, res) => {
  if (rejectInvalid(req, res)) return;
  try {
    const payment = await findOwnPayment(req);
    if (!payment) return sendError(res, 404, 'Payment record not found');
    const student = await loadStudentFor(payment);

    const { amount, amountPaid, paymentMode, paidDate, notes } = req.body;
    const remaining = Math.max(0, payment.amountDue - payment.amountPaid);

    if (amount !== undefined) {
      if (remaining === 0) return sendError(res, 400, 'This month is already fully paid');
      if (amount > remaining) {
        return sendError(res, 400, `Only ₹${remaining} is still due for this month`);
      }
      payment.amountPaid += amount;
    } else if (amountPaid !== undefined) {
      payment.amountPaid = Math.min(amountPaid, payment.amountDue);
    } else {
      payment.amountPaid = payment.amountDue;
    }

    payment.paymentMode = paymentMode || student?.paymentMode || payment.paymentMode || 'Cash';
    payment.paidDate = paidDate ? new Date(paidDate) : new Date();
    if (typeof notes === 'string') payment.notes = notes.trim();

    await payment.save();
    res.json({
      success: true,
      message: payment.getStatus() === 'Paid' ? 'Payment marked as paid' : 'Partial payment recorded',
      data: { payment: serializePayment(payment, student) }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to record payment');
  }
});

// PUT undo a payment recorded by mistake: back to nothing paid
router.put('/:paymentId/mark-unpaid', async (req, res) => {
  try {
    const payment = await findOwnPayment(req);
    if (!payment) return sendError(res, 404, 'Payment record not found');

    payment.amountPaid = 0;
    payment.paidDate = undefined;
    payment.paymentMode = undefined;
    await payment.save();

    const student = await loadStudentFor(payment);
    res.json({ success: true, message: 'Payment marked as unpaid', data: { payment: serializePayment(payment, student) } });
  } catch (error) {
    handleRouteError(res, error, 'Failed to undo payment');
  }
});

// POST mark several payments as paid at once (advance / lump-sum payments)
router.post('/bulk-mark-paid', [
  body('paymentIds').isArray({ min: 1, max: 60 }).withMessage('paymentIds must be a non-empty array'),
  body('paymentIds.*').isMongoId().withMessage('Invalid payment id'),
  paymentModeRule,
  paidDateRule
], async (req, res) => {
  if (rejectInvalid(req, res)) return;
  try {
    const { paymentIds, paymentMode, paidDate } = req.body;
    const payments = await Payment.find({ _id: { $in: paymentIds }, userId: req.user._id });
    const students = await Student.find({ _id: { $in: payments.map((p) => p.studentId) } }).select('paymentMode');
    const modeByStudent = new Map(students.map((s) => [String(s._id), s.paymentMode]));
    const effectivePaidDate = paidDate ? new Date(paidDate) : new Date();

    await Promise.all(payments.map((payment) => {
      payment.amountPaid = payment.amountDue;
      payment.paymentMode = paymentMode || modeByStudent.get(String(payment.studentId)) || 'Cash';
      payment.paidDate = effectivePaidDate;
      return payment.save();
    }));

    res.json({
      success: true,
      message: `${payments.length} payment(s) marked as paid`,
      data: { updatedCount: payments.length }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to mark payments as paid');
  }
});

// POST create (or update) a run of monthly payment rows for a student, splitting
// one total amount evenly across them — for enrolling mid-year, a school that
// opens in a different month each year, or a student only paying for part of
// the year. Any month that already has a row just gets its amount updated.
router.post('/create-term', [
  body('studentId').isMongoId().withMessage('Invalid student'),
  body('startYear').isInt({ min: 2000, max: 2100 }).withMessage('Invalid start year').toInt(),
  body('startMonth').isInt({ min: 1, max: 12 }).withMessage('Invalid start month').toInt(),
  body('durationMonths').isInt({ min: 1, max: 36 }).withMessage('durationMonths must be between 1 and 36').toInt(),
  body('totalAmount').isFloat({ gt: 0 }).withMessage('Total amount must be greater than 0').toFloat()
], async (req, res) => {
  if (rejectInvalid(req, res)) return;
  try {
    const { studentId, startYear, startMonth, durationMonths, totalAmount } = req.body;

    const student = await Student.findOne({ _id: studentId, userId: req.user._id }).populate('schoolId', 'schoolName');
    if (!student) return sendError(res, 404, 'Student not found');

    const perMonth = Math.floor(totalAmount / durationMonths);
    const remainder = Math.round((totalAmount - perMonth * durationMonths) * 100) / 100;

    let year = startYear;
    let month = startMonth;
    const payments = [];

    for (let i = 0; i < durationMonths; i++) {
      const amountDue = perMonth + (i === durationMonths - 1 ? remainder : 0);
      const dueDate = new Date(year, month - 1, Payment.DUE_DAY_OF_MONTH);

      const payment = await Payment.findOneAndUpdate(
        { studentId: student._id, year, month },
        {
          $set: { amountDue, source: 'term' },
          $setOnInsert: { studentId: student._id, userId: student.userId, dueDate }
        },
        { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
      );
      payments.push(payment);

      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }

    res.status(201).json({
      success: true,
      message: `Payment term created for ${durationMonths} month(s)`,
      data: {
        count: payments.length,
        payments: payments.map((p) => serializePayment(p, student))
      }
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create payment term');
  }
});

// PUT generic edit (adjust amount due / notes)
router.put('/:paymentId', [
  body('amountDue').optional().isFloat({ min: 0 }).withMessage('Amount due cannot be negative').toFloat(),
  body('notes').optional().isString().isLength({ max: 300 }).withMessage('Notes cannot exceed 300 characters')
], async (req, res) => {
  if (rejectInvalid(req, res)) return;
  try {
    const payment = await findOwnPayment(req);
    if (!payment) return sendError(res, 404, 'Payment record not found');

    const { amountDue, notes } = req.body;
    if (amountDue !== undefined && amountDue !== payment.amountDue) {
      payment.amountDue = amountDue;
      if (payment.amountPaid > amountDue) payment.amountPaid = amountDue;
      // Keep the owner's amount even if the student's fee changes later
      if (payment.source !== 'term') payment.source = 'manual';
    }
    if (typeof notes === 'string') payment.notes = notes.trim();

    await payment.save();
    const student = await loadStudentFor(payment);
    res.json({ success: true, message: 'Payment updated successfully', data: { payment: serializePayment(payment, student) } });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update payment');
  }
});

module.exports = router;

// Shared with the parent routes so both return the same payment shape
module.exports.serializePayment = serializePayment;
