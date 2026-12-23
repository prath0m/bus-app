import React, { useEffect, useState } from 'react';
import { StyleSheet, Alert, Text } from 'react-native';
import Sheet from './ui/Sheet';
import { Field, ChipGroup } from './ui/FormControls';
import { PrimaryButton, SecondaryButton } from './ui/Buttons';
import { useAppTheme } from '../context/ThemeContext';
import { spacing } from '../utils/theme';
import { schoolAPI, studentAPI, School, Student, PaymentMode, PaymentPeriod } from '../services/api';
import { normalizePhone, isValidPhone } from '../utils/phone';
import { isValidISODate, toLocalISODate } from '../utils/format';

interface StudentEditSheetProps {
  visible: boolean;
  student: Student;
  ownerId: string;
  onClose: () => void;
  onSaved: (student: Student) => void;
}

const MODES: PaymentMode[] = ['Cash', 'Online'];
const PERIODS: PaymentPeriod[] = ['Monthly', 'Quarterly', 'Half Yearly', 'Yearly', 'Custom'];

const StudentEditSheet: React.FC<StudentEditSheetProps> = ({ visible, student, ownerId, onClose, onSaved }) => {
  const { colors } = useAppTheme();
  const [schools, setSchools] = useState<School[]>([]);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [schoolId, setSchoolId] = useState('');
  const [mode, setMode] = useState<PaymentMode>('Cash');
  const [period, setPeriod] = useState<PaymentPeriod>('Monthly');
  const [amount, setAmount] = useState('');
  const [joinDate, setJoinDate] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(student.name);
    setContact(student.contactNumber);
    setSchoolId(student.school?.id ?? '');
    setMode(student.paymentMode);
    setPeriod(student.paymentPeriod);
    setAmount(String(student.totalYearlyPayment));
    setJoinDate(toLocalISODate(new Date(student.dateOfJoining)));
    schoolAPI.getUserSchools(ownerId).then(setSchools).catch(() => setSchools([]));
  }, [visible, student.id]);

  const parsedAmount = parseFloat(amount);
  const errors = {
    name: !name.trim() ? 'Name is required' : undefined,
    contact: !isValidPhone(contact) ? 'Enter a valid mobile number' : undefined,
    amount: Number.isNaN(parsedAmount) || parsedAmount <= 0 ? 'Enter an amount greater than 0' : undefined,
    joinDate: !isValidISODate(joinDate) ? 'Use the format YYYY-MM-DD' : undefined,
    school: !schoolId ? 'Pick a school' : undefined,
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const joinDateChanged = joinDate !== toLocalISODate(new Date(student.dateOfJoining));
  const feeChanged =
    period !== student.paymentPeriod ||
    parsedAmount !== student.totalYearlyPayment ||
    joinDateChanged;

  const save = async () => {
    if (hasErrors) return;
    setSaving(true);
    try {
      const updated = await studentAPI.updateStudent(student.id, {
        name: name.trim(),
        contactNumber: normalizePhone(contact),
        schoolId,
        paymentMode: mode,
        paymentPeriod: period,
        totalYearlyPayment: parsedAmount,
        // Sending an unchanged date back would reset its stored time of day
        ...(joinDateChanged ? { dateOfJoining: joinDate } : {}),
      });
      onSaved(updated);
    } catch (error) {
      Alert.alert('Could not save', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      title="Edit student"
      subtitle={student.name}
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <SecondaryButton title="Cancel" onPress={onClose} disabled={saving} style={styles.flex} />
          <PrimaryButton title="Save" icon="checkmark" onPress={save} loading={saving} disabled={hasErrors} style={styles.flex} />
        </>
      }
    >
      <Field label="Student name" value={name} onChangeText={setName} error={errors.name} editable={!saving} autoCapitalize="words" />
      <Field
        label="Parent's mobile number"
        value={contact}
        onChangeText={setContact}
        keyboardType="phone-pad"
        error={contact ? errors.contact : undefined}
        hint="Parents sign up with this number to see their child"
        editable={!saving}
      />
      {schools.length > 0 && (
        <ChipGroup
          label="School"
          options={schools.map((s) => s.id)}
          value={schoolId}
          onChange={setSchoolId}
          format={(id) => {
            const s = schools.find((x) => x.id === id);
            return s ? `${s.schoolName} · ${s.shift}` : id;
          }}
          scroll
          disabled={saving}
        />
      )}
      <ChipGroup label="Payment mode" options={MODES} value={mode} onChange={setMode} disabled={saving} />
      <ChipGroup label="Payment period" options={PERIODS} value={period} onChange={setPeriod} disabled={saving} />
      <Field
        label={period === 'Custom' ? 'Term amount (₹)' : 'Total yearly fee (₹)'}
        value={amount}
        onChangeText={(t) => setAmount(t.replace(/[^0-9.]/g, ''))}
        keyboardType="decimal-pad"
        error={amount ? errors.amount : undefined}
        editable={!saving}
      />
      <Field
        label="Date of joining"
        value={joinDate}
        onChangeText={setJoinDate}
        placeholder="YYYY-MM-DD"
        error={joinDate ? errors.joinDate : undefined}
        editable={!saving}
      />
      {feeChanged && period !== 'Custom' && (
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Unpaid bills from this month on will be recalculated. Months already paid stay as they are.
        </Text>
      )}
      {feeChanged && period === 'Custom' && (
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Custom students are billed by payment term. Use "Add payment term" on their profile to set up the months.
        </Text>
      )}
    </Sheet>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  note: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: spacing(2),
  },
});

export default StudentEditSheet;
