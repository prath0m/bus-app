// Mirrors backend/utils/phone.js so the app shows and sends numbers the way
// the server stores them: Indian numbers as plain 10 digits ("+91 98765
// 43210", "098765 43210" -> "9876543210"), anything else as +<digits>.

export const normalizePhone = (raw: string = ''): string => {
  const trimmed = raw.trim();
  let digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 10) return digits;
  return digits ? `+${digits}` : '';
};

// Same rule as the Student model: 10-15 digits, optional +, no leading 0
export const isValidPhone = (raw: string): boolean => /^\+?[1-9]\d{9,14}$/.test(normalizePhone(raw));

// Parents sign up with the number saved on their child, matched on the last
// 10 digits, so it has to be a full 10-digit mobile number
export const isValidIndianMobile = (raw: string): boolean => /^[6-9]\d{9}$/.test(normalizePhone(raw));
