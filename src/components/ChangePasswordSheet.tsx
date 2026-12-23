import React, { useEffect, useState } from 'react';
import { StyleSheet, Alert } from 'react-native';
import Sheet from './ui/Sheet';
import { Field } from './ui/FormControls';
import { PrimaryButton, SecondaryButton } from './ui/Buttons';
import { userAPI } from '../services/api';
import { MIN_PASSWORD_LENGTH } from '../utils/validation';

interface ChangePasswordSheetProps {
  visible: boolean;
  onClose: () => void;
}

const ChangePasswordSheet: React.FC<ChangePasswordSheetProps> = ({ visible, onClose }) => {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setCurrent('');
      setNext('');
      setConfirm('');
    }
  }, [visible]);

  const nextError = next && next.length < MIN_PASSWORD_LENGTH ? `At least ${MIN_PASSWORD_LENGTH} characters` : undefined;
  const confirmError = confirm && confirm !== next ? "Passwords don't match" : undefined;
  const canSave = Boolean(current && next && confirm && !nextError && !confirmError);

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      await userAPI.changePassword(current, next);
      onClose();
      Alert.alert('Password changed', 'Use your new password next time you log in.');
    } catch (error) {
      Alert.alert('Could not change password', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      title="Change password"
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <SecondaryButton title="Cancel" onPress={onClose} disabled={saving} style={styles.flex} />
          <PrimaryButton title="Update" icon="key" onPress={save} loading={saving} disabled={!canSave} style={styles.flex} />
        </>
      }
    >
      <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" textContentType="password" editable={!saving} />
      <Field label="New password" value={next} onChangeText={setNext} secureTextEntry autoCapitalize="none" textContentType="newPassword" error={nextError} editable={!saving} />
      <Field label="Confirm new password" value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" textContentType="newPassword" error={confirmError} editable={!saving} />
    </Sheet>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
});

export default ChangePasswordSheet;
