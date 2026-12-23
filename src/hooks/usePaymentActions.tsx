import React, { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import RecordPaymentSheet from '../components/RecordPaymentSheet';
import { paymentAPI, Payment } from '../services/api';
import { getWhatsAppTemplate, DEFAULT_WHATSAPP_TEMPLATE } from '../utils/preferences';
import { fillTemplate, sendWhatsAppReminder, buildReceiptMessage } from '../utils/whatsapp';
import { formatCurrency, formatDate } from '../utils/format';
import { isPartiallyPaid, remainingDue } from '../utils/payments';

interface Options {
  ownerName: string;
  /** Called after any change so the screen can reload its data */
  onChanged: () => void | Promise<void>;
}

// Record / remind / receipt / undo for payment rows. Every screen that lists
// payments (Home, Payments, History, Student) used to carry its own copy of
// this logic.
export const usePaymentActions = ({ ownerName, onChanged }: Options) => {
  const [recording, setRecording] = useState<Payment | null>(null);

  const sendReceipt = useCallback((payment: Payment) => {
    if (!payment.student) return;
    const message = buildReceiptMessage({
      name: payment.student.name,
      amount: formatCurrency(payment.amountPaid).replace('₹', ''),
      month: payment.monthName,
      year: payment.year,
      paidDate: payment.paidDate,
      paymentMode: payment.paymentMode,
      ownerName,
    });
    sendWhatsAppReminder(payment.student.contactNumber, message);
  }, [ownerName]);

  const remind = useCallback(async (payment: Payment) => {
    if (!payment.student) return;
    const template = await getWhatsAppTemplate().catch(() => DEFAULT_WHATSAPP_TEMPLATE);
    const message = fillTemplate(template, {
      name: payment.student.name,
      amount: formatCurrency(remainingDue(payment)).replace('₹', ''),
      month: payment.monthName,
      year: payment.year,
      dueDate: formatDate(payment.dueDate),
      ownerName,
    });
    sendWhatsAppReminder(payment.student.contactNumber, message);
  }, [ownerName]);

  const undo = useCallback((payment: Payment) => {
    Alert.alert(
      'Undo payment?',
      `${formatCurrency(payment.amountPaid)} recorded for ${payment.student?.name ?? 'this student'} (${payment.monthName} ${payment.year}) will be removed.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Undo',
          style: 'destructive',
          onPress: async () => {
            try {
              await paymentAPI.markUnpaid(payment.id);
              await onChanged();
            } catch (error) {
              Alert.alert('Error', error instanceof Error ? error.message : 'Could not undo the payment.');
            }
          },
        },
      ]
    );
  }, [onChanged]);

  const handleSaved = useCallback(async (saved: Payment) => {
    setRecording(null);
    await onChanged();
    if (saved.status === 'Paid' && saved.student) {
      Alert.alert('Payment recorded', `${saved.student.name} is paid up for ${saved.monthName}.`, [
        { text: 'Done', style: 'cancel' },
        { text: 'Send receipt', onPress: () => sendReceipt(saved) },
      ]);
    }
  }, [onChanged, sendReceipt]);

  // Common PaymentRow props for a payment
  const rowActions = useCallback((payment: Payment) => ({
    onMarkPaid: payment.status === 'Paid' ? undefined : () => setRecording(payment),
    onRemind: payment.status === 'Paid' ? undefined : () => remind(payment),
    onSendReceipt: payment.status === 'Paid' ? () => sendReceipt(payment) : undefined,
    onUndo: payment.amountPaid > 0 ? () => undo(payment) : undefined,
    progressLabel: isPartiallyPaid(payment)
      ? `${formatCurrency(payment.amountPaid)} of ${formatCurrency(payment.amountDue)} paid`
      : undefined,
  }), [remind, sendReceipt, undo]);

  const sheet = (
    <RecordPaymentSheet payment={recording} onClose={() => setRecording(null)} onSaved={handleSaved} />
  );

  return { openRecord: setRecording, remind, sendReceipt, undo, rowActions, sheet };
};
