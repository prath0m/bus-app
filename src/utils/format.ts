// Shared display formatting, so amounts and dates look the same everywhere

// ₹12,500 (Indian digit grouping); keeps up to 2 decimals for split amounts
export const formatCurrency = (amount: number | null | undefined): string => {
  const value = Number(amount) || 0;
  return `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
};

export const formatDate = (value: string | Date | null | undefined, style: 'short' | 'long' = 'short'): string => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', style === 'long'
    ? { day: 'numeric', month: 'long', year: 'numeric' }
    : { day: 'numeric', month: 'short', year: 'numeric' });
};

// YYYY-MM-DD in local time (toISOString() is UTC, which is the previous day
// for anyone east of UTC before 5:30 AM in India)
export const toLocalISODate = (date: Date = new Date()): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

// Accepts YYYY-MM-DD and rejects impossible dates like 2026-02-31
export const isValidISODate = (value: string): boolean => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
};

export const getInitials = (name: string = ''): string =>
  name
    .trim()
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?';

export const pluralize = (count: number, singular: string, plural = `${singular}s`) =>
  `${count} ${count === 1 ? singular : plural}`;
