// Repairs ledger rows created by the old billing bug, which billed Quarterly,
// Half Yearly and Yearly students their full period fee *every month*.
//
//   node scripts/repairLedger.js            # dry run: only prints what it would do
//   node scripts/repairLedger.js --apply    # actually fix the rows
//
// For each active Quarterly / Half Yearly / Yearly student it removes UNPAID
// rows that don't fall on one of the student's billing months and still look
// machine-made (no payment term, amount never edited). Rows with money
// recorded, payment-term rows and edited amounts are never touched; they are
// listed so you can review them by hand. Custom-term students are left alone (their months come
// from explicit terms), but unpaid rows billed at the full term total are
// listed as suspicious.
const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const Student = require('../models/Student');
const Payment = require('../models/Payment');

const repairLedger = async ({ apply = false, log = console.log } = {}) => {
  const report = { removed: 0, keptPaid: [], keptEdited: [], suspiciousCustom: [] };
  const students = await Student.find({ isActive: true });

  for (const student of students) {
    // lean(): rows saved before `source` existed must read as having none
    const rows = await Payment.find({ studentId: student._id }).lean();

    if (student.paymentPeriod === 'Custom') {
      const suspicious = rows.filter((r) => r.amountPaid === 0 && r.amountDue === student.totalYearlyPayment && rows.length > 1);
      suspicious.forEach((r) => report.suspiciousCustom.push({ student: student.name, year: r.year, month: r.month, amountDue: r.amountDue }));
      continue;
    }
    if (student.paymentPeriod === 'Monthly') continue;

    const billing = new Set(
      Payment.billingMonthsForStudent(student, 2100, 12).map(({ year, month }) => `${year}-${month}`)
    );
    const scheduled = Payment.scheduledAmount(student.paymentPeriod, student.totalYearlyPayment);
    const machineMade = (r) => r.source === 'schedule' || (r.source === undefined && r.amountDue === scheduled);
    const offSchedule = rows.filter((r) => !billing.has(`${r.year}-${r.month}`));
    const removable = offSchedule.filter((r) => r.amountPaid === 0 && machineMade(r));
    offSchedule
      .filter((r) => r.amountPaid > 0)
      .forEach((r) => report.keptPaid.push({ student: student.name, year: r.year, month: r.month, amountPaid: r.amountPaid }));
    offSchedule
      .filter((r) => r.amountPaid === 0 && !machineMade(r))
      .forEach((r) => report.keptEdited.push({ student: student.name, year: r.year, month: r.month, amountDue: r.amountDue }));

    if (removable.length) {
      log(`${apply ? 'Removing' : 'Would remove'} ${removable.length} unpaid off-schedule row(s) for ${student.name} (${student.paymentPeriod})`);
      if (apply) await Payment.deleteMany({ _id: { $in: removable.map((r) => r._id) } });
      report.removed += removable.length;
    }
  }

  return report;
};

module.exports = { repairLedger };

if (require.main === module) {
  const apply = process.argv.includes('--apply');
  (async () => {
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/school-bus-tracker');
    const report = await repairLedger({ apply });
    console.log(`\n${apply ? 'Removed' : 'Would remove'} ${report.removed} row(s).`);
    if (report.keptPaid.length) {
      console.log('\nOff-schedule rows that have payments recorded (left untouched, review manually):');
      report.keptPaid.forEach((r) => console.log(`  ${r.student}: ${r.month}/${r.year} paid ₹${r.amountPaid}`));
    }
    if (report.keptEdited.length) {
      console.log('\nOff-schedule rows from a payment term or with an edited amount (left untouched, review manually):');
      report.keptEdited.forEach((r) => console.log(`  ${r.student}: ${r.month}/${r.year} due ₹${r.amountDue}`));
    }
    if (report.suspiciousCustom.length) {
      console.log('\nCustom-term rows billed at the full term amount (left untouched, review manually):');
      report.suspiciousCustom.forEach((r) => console.log(`  ${r.student}: ${r.month}/${r.year} ₹${r.amountDue}`));
    }
    if (!apply && report.removed) console.log('\nRun again with --apply to make these changes.');
  })()
    .catch((error) => {
      console.error('❌ Repair failed:', error.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}
