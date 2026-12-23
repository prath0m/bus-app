import React, { useEffect, useState } from 'react';
import { StyleSheet, Alert } from 'react-native';
import Sheet from './ui/Sheet';
import { Field } from './ui/FormControls';
import TermPicker from './ui/TermPicker';
import { PrimaryButton, SecondaryButton } from './ui/Buttons';
import { paymentAPI, Student } from '../services/api';
import { MonthYear } from '../utils/monthRange';

interface PaymentTermSheetProps {
  visible: boolean;
  student: Student;
  onClose: () => void;
  onSaved: () => void;
}

const thisMonth = (): MonthYear => ({ year: new Date().getFullYear(), month: new Date().getMonth() + 1 });

// Sets up (or renews) a run of months for a student, splitting one amount
// across them — e.g. a Custom-term student coming back for the next school
// year. Months that already have a bill just get the new amount.
const PaymentTermSheet: React.FC<PaymentTermSheetProps> = ({ visible, student, onClose, onSaved }) => {
  const [start, setStart] = useState<MonthYear>(thisMonth());
  const [duration, setDuration] = useState(10);
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setStart(thisMonth());
    setDuration(10);
    setAmount(student.paymentPeriod === 'Custom' ? String(student.totalYearlyPayment) : '');
  }, [visible]);

  const parsed = parseFloat(amount);
  const valid = !Number.isNaN(parsed) && parsed > 0;

  const save = async () => {
    if (!valid) return;
    setSaving(true);
    try {
      const count = await paymentAPI.createTerm({
        studentId: student.id,
        startYear: start.year,
        startMonth: start.month,
        durationMonths: duration,
        totalAmount: parsed,
      });
      onSaved();
      Alert.alert('Payment term saved', `${count} monthly bill${count === 1 ? '' : 's'} set up for ${student.name}.`);
    } catch (error) {
      Alert.alert('Could not save term', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      title="Add payment term"
      subtitle={`${student.name} · split one amount across months`}
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <SecondaryButton title="Cancel" onPress={onClose} disabled={saving} style={styles.flex} />
          <PrimaryButton title="Save term" icon="calendar" onPress={save} loading={saving} disabled={!valid} style={styles.flex} />
        </>
      }
    >
      <Field
        label="Total amount for the term (₹)"
        value={amount}
        onChangeText={(t) => setAmount(t.replace(/[^0-9.]/g, ''))}
        keyboardType="decimal-pad"
        editable={!saving}
      />
      <TermPicker
        start={start}
        durationMonths={duration}
        onChangeStart={setStart}
        onChangeDuration={setDuration}
        previewAmount={valid ? parsed : undefined}
      />
    </Sheet>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
});

export default PaymentTermSheet;
