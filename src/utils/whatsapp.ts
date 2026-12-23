import { Linking, Alert } from 'react-native';
import { normalizePhone } from './phone';

// wa.me wants the full international number as digits only. Indian numbers
// (stored as 10 digits, or older ones saved as 0XXXXXXXXXX / +91...) get the
// 91 country code; anything else keeps its own.
export const normalizePhoneForWhatsApp = (raw: string): string => {
  const normalized = normalizePhone(raw);
  return normalized.length === 10 ? `91${normalized}` : normalized.replace(/\D/g, '');
};

export interface TemplateVars {
  name: string;
  amount: number | string;
  month: string;
  year: number | string;
  dueDate?: string;
  ownerName?: string;
}

export const fillTemplate = (template: string, vars: TemplateVars): string => {
  return template
    .replace(/{name}/g, vars.name)
    .replace(/{amount}/g, String(vars.amount))
    .replace(/{month}/g, vars.month)
    .replace(/{year}/g, String(vars.year))
    .replace(/{dueDate}/g, vars.dueDate ?? '')
    .replace(/{ownerName}/g, vars.ownerName ?? '');
};

export interface ReceiptVars {
  name: string;
  amount: number | string;
  month: string;
  year: number | string;
  paidDate?: string;
  paymentMode?: string;
  ownerName?: string;
}

export const buildReceiptMessage = (vars: ReceiptVars): string => {
  const paidDate = vars.paidDate ? new Date(vars.paidDate).toLocaleDateString() : new Date().toLocaleDateString();
  const lines = [
    '✅ Payment Receipt',
    '',
    `Student: ${vars.name}`,
    `Amount Paid: ₹${vars.amount}`,
    `For: ${vars.month} ${vars.year}`,
    `Date: ${paidDate}`,
  ];
  if (vars.paymentMode) lines.push(`Mode: ${vars.paymentMode}`);
  lines.push('', `Thank you!${vars.ownerName ? ` - ${vars.ownerName}` : ''}`);
  return lines.join('\n');
};

export const buildWhatsAppUrl = (phone: string, text: string): string => {
  return `https://wa.me/${normalizePhoneForWhatsApp(phone)}?text=${encodeURIComponent(text)}`;
};

export const sendWhatsAppReminder = async (phone: string, text: string): Promise<void> => {
  const url = buildWhatsAppUrl(phone, text);
  try {
    await Linking.openURL(url);
  } catch (error) {
    console.error('Failed to open WhatsApp:', error);
    Alert.alert(
      'WhatsApp not available',
      'Could not open WhatsApp on this device. Please make sure it is installed.'
    );
  }
};
