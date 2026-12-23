const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  studentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Student',
    required: [true, 'Student is required']
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'User ID is required']
  },
  year: {
    type: Number,
    required: true
  },
  month: {
    type: Number,
    required: true,
    min: 1,
    max: 12
  },
  amountDue: {
    type: Number,
    required: true,
    min: 0
  },
  amountPaid: {
    type: Number,
    default: 0,
    min: 0
  },
  dueDate: {
    type: Date,
    required: true
  },
  paidDate: {
    type: Date
  },
  paymentMode: {
    type: String,
    enum: ['Cash', 'Online'],
  },
  notes: {
    type: String,
    trim: true,
    maxLength: 300
  }
}, {
  timestamps: true
});

paymentSchema.index({ studentId: 1, year: 1, month: 1 }, { unique: true });
paymentSchema.index({ userId: 1, year: 1, month: 1 });

const DUE_DAY_OF_MONTH = 5;

// Instance helper: status is derived, never persisted, so it's always accurate.
// A payment stays "Due" through its entire due day and only flips to
// "Overdue" starting the next day.
paymentSchema.methods.getStatus = function () {
  if (this.amountPaid >= this.amountDue) return 'Paid';
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  if (this.dueDate < startOfToday) return 'Overdue';
  return 'Due';
};

paymentSchema.set('toJSON', {
  transform: (_doc, ret) => {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
    return ret;
  }
});

// How many months apart a student's bills are, by payment period. "Custom"
// students have no automatic schedule: their rows come only from explicit
// payment terms (POST /payments/create-term).
const PERIOD_STEP_MONTHS = {
  Monthly: 1,
  Quarterly: 3,
  'Half Yearly': 6,
  Yearly: 12
};

const monthIndex = (year, month) => year * 12 + (month - 1);
const fromMonthIndex = (index) => ({ year: Math.floor(index / 12), month: (index % 12) + 1 });

// The months a student is billed in, from their join month through the
// target month (inclusive). A Quarterly student who joined in April is billed
// in April, July, October and January, one quarter's fee each time. (This used
// to create a row *every* month with the quarterly amount, billing 3x too much;
// Yearly students were billed their full yearly fee every month.)
const billingMonthsForStudent = (student, targetYear, targetMonth) => {
  const step = PERIOD_STEP_MONTHS[student.paymentPeriod];
  if (!step) return [];

  const joinDate = new Date(student.dateOfJoining);
  const first = monthIndex(joinDate.getFullYear(), joinDate.getMonth() + 1);
  const last = monthIndex(targetYear, targetMonth);
  const months = [];
  for (let i = first; i <= last; i += step) months.push(fromMonthIndex(i));
  return months;
};

// Ensures a ledger row exists for every billing month from the student's
// join date through the target year/month (inclusive). Lazily backfills
// history instead of requiring a cron job.
paymentSchema.statics.ensureMonthsForStudent = async function (student, targetYear, targetMonth) {
  const Payment = this;
  const monthsToEnsure = billingMonthsForStudent(student, targetYear, targetMonth);
  if (monthsToEnsure.length === 0) return;

  const existing = await Payment.find({
    studentId: student._id,
    $or: monthsToEnsure.map(({ year, month }) => ({ year, month }))
  }).select('year month');

  const existingKeys = new Set(existing.map((p) => `${p.year}-${p.month}`));
  const amountDue = student.getPaymentAmount();

  const toCreate = monthsToEnsure
    .filter(({ year, month }) => !existingKeys.has(`${year}-${month}`))
    .map(({ year, month }) => ({
      studentId: student._id,
      userId: student.userId,
      year,
      month,
      amountDue,
      dueDate: new Date(year, month - 1, DUE_DAY_OF_MONTH)
    }));

  if (toCreate.length > 0) {
    try {
      await Payment.insertMany(toCreate, { ordered: false });
    } catch (error) {
      // Ignore duplicate-key races (unique index already guards correctness)
      if (error.code !== 11000 && !(error.message || '').includes('E11000')) {
        throw error;
      }
    }
  }
};

// After a student's fee, period or join date is edited, regenerate the
// schedule from this month on. Only rows with nothing paid are touched, so
// recorded payments are never lost. Rows before the (new) join date that
// were never paid are dropped too.
paymentSchema.statics.rebuildUnpaidSchedule = async function (student, now = new Date()) {
  const Payment = this;
  if (!PERIOD_STEP_MONTHS[student.paymentPeriod]) return;

  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const joinDate = new Date(student.dateOfJoining);
  const joinYear = joinDate.getFullYear();
  const joinMonth = joinDate.getMonth() + 1;

  await Payment.deleteMany({
    studentId: student._id,
    amountPaid: { $lte: 0 },
    $or: [
      { year: { $gt: year } },
      { year, month: { $gte: month } },
      { year: { $lt: joinYear } },
      { year: joinYear, month: { $lt: joinMonth } }
    ]
  });
  await Payment.ensureMonthsForStudent(student, year, month);
};

paymentSchema.statics.PERIOD_STEP_MONTHS = PERIOD_STEP_MONTHS;
paymentSchema.statics.billingMonthsForStudent = billingMonthsForStudent;
paymentSchema.statics.DUE_DAY_OF_MONTH = DUE_DAY_OF_MONTH;

const Payment = mongoose.model('Payment', paymentSchema);

module.exports = Payment;
