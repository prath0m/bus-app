import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Alert } from 'react-native';
import Sheet from './ui/Sheet';
import { Field, ChipGroup } from './ui/FormControls';
import { PrimaryButton, SecondaryButton } from './ui/Buttons';
import { ThemeColors, radius, spacing } from '../utils/theme';
import { useThemedStyles } from '../context/ThemeContext';
import { paymentAPI, Payment, PaymentMode } from '../services/api';
import { formatCurrency } from '../utils/format';
import { remainingDue } from '../utils/payments';

interface RecordPaymentSheetProps {
  payment: Payment | null;
  /** Shown in the title; falls back to the payment's student */
  studentName?: string;
  /** The student's usual mode, preselected */
  defaultMode?: PaymentMode;
  onClose: () => void;
  onSaved: (payment: Payment) => void;
}

const MODES: PaymentMode[] = ['Cash', 'Online'];
const WHEN = ['Today', 'Yesterday', '2 days ago'] as const;
type When = (typeof WHEN)[number];

const dateFor = (when: When): Date => {
  const d = new Date();
  d.setDate(d.getDate() - WHEN.indexOf(when));
  return d;
};

const RecordPaymentSheet: React.FC<RecordPaymentSheetProps> = ({ payment, studentName, defaultMode, onClose, onSaved }) => {
  const styles = useThemedStyles(createStyles);
  const remaining = payment ? remainingDue(payment) : 0;
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<PaymentMode>('Cash');
  const [when, setWhen] = useState<When>('Today');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Reset the form each time a different month is opened
  useEffect(() => {
    if (!payment) return;
    setAmount(String(remainingDue(payment)));
    setMode(defaultMode ?? payment.student?.paymentMode ?? payment.paymentMode ?? 'Cash');
    setWhen('Today');
    setNotes(payment.notes ?? '');
  }, [payment?.id]);

  const parsed = parseFloat(amount);
  const amountError =
    amount.trim() === ''
      ? 'Enter the amount received'
      : Number.isNaN(parsed) || parsed <= 0
        ? 'Enter an amount greater than 0'
        : parsed > remaining
          ? `Only ${formatCurrency(remaining)} is due`
          : undefined;
  const isPartial = !amountError && parsed < remaining;

  const save = async () => {
    if (!payment || amountError) return;
    setSaving(true);
    try {
      const saved = await paymentAPI.markPaid(payment.id, {
        amount: parsed,
        paymentMode: mode,
        paidDate: dateFor(when).toISOString(),
        notes: notes.trim() || undefined,
      });
      onSaved(saved);
    } catch (error) {
      Alert.alert('Could not record payment', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const name = studentName ?? payment?.student?.name ?? 'Student';

  return (
    <Sheet
      visible={payment !== null}
      title="Record payment"
      subtitle={payment ? `${name} · ${payment.monthName} ${payment.year}` : undefined}
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <SecondaryButton title="Cancel" onPress={onClose} disabled={saving} style={styles.footerButton} />
          <PrimaryButton
            title={isPartial ? 'Save part payment' : 'Mark as paid'}
            icon="checkmark"
            onPress={save}
            loading={saving}
            disabled={Boolean(amountError)}
            style={styles.footerButton}
          />
        </>
      }
    >
      {payment && (
        <View style={styles.summary}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Due</Text>
            <Text style={styles.summaryValue}>{formatCurrency(payment.amountDue)}</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Already paid</Text>
            <Text style={styles.summaryValue}>{formatCurrency(payment.amountPaid)}</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Balance</Text>
            <Text style={[styles.summaryValue, styles.balance]}>{formatCurrency(remaining)}</Text>
          </View>
        </View>
      )}

      <Field
        label="Amount received (₹)"
        value={amount}
        onChangeText={(t) => setAmount(t.replace(/[^0-9.]/g, ''))}
        keyboardType="decimal-pad"
        error={amount.trim() !== '' ? amountError : undefined}
        hint={isPartial ? `${formatCurrency(remaining - parsed)} will still be due` : 'Enter less for a part payment'}
        editable={!saving}
      />
      <ChipGroup label="Paid by" options={MODES} value={mode} onChange={setMode} disabled={saving} />
      <ChipGroup label="Paid on" options={WHEN} value={when} onChange={setWhen} disabled={saving} />
      <Field
        label="Note (optional)"
        value={notes}
        onChangeText={setNotes}
        placeholder="e.g. UPI ref, paid by grandfather"
        maxLength={300}
        editable={!saving}
      />
    </Sheet>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  summary: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.sm,
    padding: spacing(3.5),
    marginBottom: spacing(4),
    marginTop: spacing(2),
  },
  summaryItem: {
    flex: 1,
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  summaryValue: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
    marginTop: 2,
  },
  balance: {
    color: colors.danger,
  },
  footerButton: {
    flex: 1,
  },
});

export default RecordPaymentSheet;
