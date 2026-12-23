import React from 'react';
import { View, Text, TextInput, TextInputProps, StyleSheet, ScrollView } from 'react-native';
import { ThemeColors, radius, spacing } from '../../utils/theme';
import { useAppTheme, useThemedStyles } from '../../context/ThemeContext';
import { AnimatedPressable } from './Animated';

// Small form building blocks shared by the sheets (edit student, record
// payment, change password…) so labels, inputs and chips look the same.

interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string;
}

export const Field: React.FC<FieldProps> = ({ label, hint, error, style, ...inputProps }) => {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.textTertiary}
        {...inputProps}
        style={[styles.input, inputProps.multiline && styles.multiline, error ? styles.inputError : null, style]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
};

interface ChipGroupProps<T extends string | number> {
  label?: string;
  options: readonly T[];
  value: T | null | undefined;
  onChange: (value: T) => void;
  format?: (value: T) => string;
  scroll?: boolean;
  disabled?: boolean;
}

export function ChipGroup<T extends string | number>({ label, options, value, onChange, format, scroll, disabled }: ChipGroupProps<T>) {
  const styles = useThemedStyles(createStyles);
  const chips = options.map((option) => {
    const active = option === value;
    return (
      <AnimatedPressable
        key={String(option)}
        onPress={() => onChange(option)}
        style={[styles.chip, active && styles.chipActive]}
        scaleTo={0.92}
        disabled={disabled}
      >
        <Text style={[styles.chipText, active && styles.chipTextActive]}>{format ? format(option) : String(option)}</Text>
      </AnimatedPressable>
    );
  });

  return (
    <View style={styles.group}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      {scroll ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {chips}
        </ScrollView>
      ) : (
        <View style={[styles.chipRow, styles.wrap]}>{chips}</View>
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  group: {
    marginBottom: spacing(4),
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: spacing(2),
  },
  input: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.sm,
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3.5),
    fontSize: 16,
    color: colors.textPrimary,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  multiline: {
    minHeight: 90,
    textAlignVertical: 'top',
  },
  inputError: {
    borderColor: colors.danger,
  },
  hint: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: spacing(1.5),
    lineHeight: 17,
  },
  error: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.danger,
    marginTop: spacing(1.5),
  },
  chipRow: {
    gap: spacing(2),
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  chip: {
    paddingHorizontal: spacing(3.5),
    paddingVertical: spacing(2.5),
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
  },
  chipActive: {
    backgroundColor: colors.primary,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.onPrimary,
  },
});
