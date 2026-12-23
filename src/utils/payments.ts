import { Share } from 'react-native';
import { Payment, PaymentDashboard } from '../services/api';
import { formatDate } from './format';

export const remainingDue = (payment: Pick<Payment, 'amountDue' | 'amountPaid'>): number =>
  Math.max(0, payment.amountDue - payment.amountPaid);

export const isPartiallyPaid = (payment: Pick<Payment, 'amountDue' | 'amountPaid'>): boolean =>
  payment.amountPaid > 0 && payment.amountPaid < payment.amountDue;

const monthIndex = (year: number, month: number) => year * 12 + (month - 1);

// What a student owes as of today: unpaid amounts for this month and earlier.
// Future months of a custom term aren't owed yet.
export const summarizeHistory = (history: Payment[], now: Date = new Date()) => {
  const nowIndex = monthIndex(now.getFullYear(), now.getMonth() + 1);
  return history.reduce(
    (acc, p) => {
      acc.totalPaid += p.amountPaid;
      if (monthIndex(p.year, p.month) <= nowIndex) acc.outstanding += remainingDue(p);
      return acc;
    },
    { totalPaid: 0, outstanding: 0 }
  );
};

// Quotes a CSV cell when needed (commas, quotes, newlines)
const csvCell = (value: string | number | undefined | null): string => {
  const text = value == null ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const buildMonthReportCsv = (dashboard: PaymentDashboard): string => {
  const header = ['Student', 'School', 'Contact', 'Amount Due', 'Amount Paid', 'Balance', 'Status', 'Paid On', 'Mode'];
  const rows = dashboard.students.map((p) => [
    p.student?.name,
    p.student?.school?.schoolName,
    p.student?.contactNumber,
    p.amountDue,
    p.amountPaid,
    remainingDue(p),
    p.status,
    p.paidDate ? formatDate(p.paidDate) : '',
    p.paymentMode,
  ]);
  const totals = ['Total', '', '', dashboard.totalCollected + dashboard.totalPending, dashboard.totalCollected, dashboard.totalPending, '', '', ''];
  return [header, ...rows, totals].map((row) => row.map(csvCell).join(',')).join('\n');
};

// Opens the system share sheet (WhatsApp, Gmail, Drive, Notes…) with the
// month's report as CSV text, which pastes straight into a spreadsheet
export const shareMonthReport = async (dashboard: PaymentDashboard): Promise<void> => {
  const title = `Bus fees – ${dashboard.monthName} ${dashboard.year}`;
  await Share.share({ title, message: `${title}\n\n${buildMonthReportCsv(dashboard)}` });
};
