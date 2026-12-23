import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { ThemeColors, radius, spacing, shadow } from '../utils/theme';
import { useAppTheme, useThemedStyles } from '../context/ThemeContext';
import { TrendMonth } from '../services/api';
import { formatCurrency } from '../utils/format';
import { FadeInView } from './ui/Animated';

interface CollectionTrendCardProps {
  months: TrendMonth[];
  loading?: boolean;
}

const PLOT_HEIGHT = 120;
const COLUMN_WIDTH = 22; // capped thin; the slot's leftover width stays air

// Billed vs collected for the last few months. Each month is one meter
// column on a single shared scale: the pale track is what was billed, the
// blue fill inside it is what came in. Tap a month to read its exact figures
// (the tap target is the whole slot, wider than the column).
const CollectionTrendCard: React.FC<CollectionTrendCardProps> = ({ months, loading }) => {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [selected, setSelected] = useState(months.length - 1);

  useEffect(() => {
    setSelected(months.length - 1);
  }, [months.length]);

  const max = Math.max(0, ...months.map((m) => Math.max(m.billed, m.collected)));
  const current = months[selected];
  const share = current && current.billed > 0 ? Math.round((current.collected / current.billed) * 100) : null;
  const heightFor = (value: number) => (max > 0 ? Math.max(value > 0 ? 3 : 0, (value / max) * PLOT_HEIGHT) : 0);

  return (
    <FadeInView style={styles.card} delay={140}>
      <View style={styles.headerRow}>
        <View style={styles.flex}>
          <Text style={styles.title}>Collection trend</Text>
          <Text style={styles.subtitle}>Last {months.length || 6} months</Text>
        </View>
        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: colors.chartFill }]} />
            <Text style={styles.legendText}>Collected</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: colors.chartTrack }]} />
            <Text style={styles.legendText}>Billed</Text>
          </View>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator color={colors.textSecondary} style={styles.loader} />
      ) : max === 0 ? (
        <Text style={styles.empty}>No bills yet. Add students to see how collections are going.</Text>
      ) : (
        <>
          {current && (
            <View style={styles.readout} accessibilityLiveRegion="polite">
              <Text style={styles.readoutValue}>
                {formatCurrency(current.collected)}
                <Text style={styles.readoutOf}> of {formatCurrency(current.billed)}</Text>
              </Text>
              <Text style={styles.readoutLabel}>
                {current.monthName} {current.year}
                {share !== null ? ` · ${share}% collected` : ' · nothing billed'}
              </Text>
            </View>
          )}

          <View style={styles.plot}>
            {months.map((m, index) => {
              const isSelected = index === selected;
              return (
                <Pressable
                  key={`${m.year}-${m.month}`}
                  style={styles.slot}
                  onPress={() => setSelected(index)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`${m.monthName} ${m.year}: ${formatCurrency(m.collected)} collected of ${formatCurrency(m.billed)} billed`}
                >
                  <View style={styles.columnArea}>
                    <View style={[styles.track, { height: heightFor(m.billed) }]}>
                      <View style={[styles.fill, { height: heightFor(Math.min(m.collected, m.billed || m.collected)) }]} />
                    </View>
                  </View>
                  <Text style={[styles.monthLabel, isSelected && styles.monthLabelActive]}>{m.monthName.slice(0, 3)}</Text>
                  <View style={[styles.selectDot, isSelected && { backgroundColor: colors.textPrimary }]} />
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </FadeInView>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing(4),
    marginBottom: spacing(5),
    ...shadow.flat,
  },
  flex: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: spacing(3),
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
    marginTop: 2,
  },
  legend: {
    gap: spacing(1),
    alignItems: 'flex-start',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  swatch: {
    width: 10,
    height: 10,
    borderRadius: 3,
    marginRight: spacing(1.5),
  },
  legendText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  loader: {
    marginVertical: spacing(10),
  },
  empty: {
    fontSize: 13,
    color: colors.textSecondary,
    paddingVertical: spacing(6),
  },
  readout: {
    marginBottom: spacing(3),
  },
  readoutValue: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  readoutOf: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  readoutLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 2,
  },
  plot: {
    flexDirection: 'row',
    borderTopWidth: 0,
  },
  slot: {
    flex: 1,
    alignItems: 'center',
  },
  columnArea: {
    height: PLOT_HEIGHT,
    justifyContent: 'flex-end',
    alignItems: 'center',
    alignSelf: 'stretch',
    // the shared baseline: a recessive hairline
    borderBottomWidth: StyleSheet.hairlineWidth * 2,
    borderBottomColor: colors.border,
  },
  track: {
    width: COLUMN_WIDTH,
    backgroundColor: colors.chartTrack,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  fill: {
    width: COLUMN_WIDTH,
    backgroundColor: colors.chartFill,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  monthLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textTertiary,
    marginTop: spacing(2),
  },
  monthLabelActive: {
    color: colors.textPrimary,
    fontWeight: '800',
  },
  selectDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: spacing(1),
    backgroundColor: 'transparent',
  },
});

export default CollectionTrendCard;
