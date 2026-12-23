import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, BackHandler, FlatList, ActivityIndicator, TextInput, ScrollView, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BottomNavigation, { TabName } from '../components/BottomNavigation';
import ScreenHeader from '../components/ui/ScreenHeader';
import EmptyState from '../components/ui/EmptyState';
import { AnimatedPressable, FadeInView } from '../components/ui/Animated';
import { ThemeColors, radius, spacing } from '../utils/theme';
import { useAppTheme, useThemedStyles } from '../context/ThemeContext';
import { studentAPI, Student } from '../services/api';
import { formatCurrency, getInitials, pluralize } from '../utils/format';

interface RoutesScreenProps {
  onNavigateToMap?: () => void;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    mobileNumber: string;
    role: string;
  };
  onBack: () => void;
  onNavigateToHome?: () => void;
  onNavigateToPayment?: () => void;
  onNavigateToCreate?: () => void;
  onNavigateToProfile?: () => void;
  onNavigateToStudentDetail?: (student: Student, schoolName: string) => void;
}

const ALL = '__all__';

const PERIOD_SUFFIX: Record<Student['paymentPeriod'], string> = {
  Monthly: '/ month',
  Quarterly: '/ quarter',
  'Half Yearly': '/ half year',
  Yearly: '/ year',
  Custom: 'term',
};

const RoutesScreen: React.FC<RoutesScreenProps> = ({
  onNavigateToMap,
  user,
  onBack,
  onNavigateToHome,
  onNavigateToPayment,
  onNavigateToCreate,
  onNavigateToProfile,
  onNavigateToStudentDetail
}) => {
  const activeTab: TabName = 'routes';
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [schoolFilter, setSchoolFilter] = useState<string>(ALL);

  const fetchStudents = useCallback(async () => {
    try {
      setStudents(await studentAPI.getUserStudents(user.id));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load students');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user.id]);

  useEffect(() => {
    fetchStudents();
  }, [fetchStudents]);

  useEffect(() => {
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => backHandler.remove();
  }, [onBack]);

  const schools = useMemo(() => {
    const byId = new Map<string, { id: string; name: string; count: number }>();
    students.forEach((s) => {
      if (!s.school) return;
      const entry = byId.get(s.school.id) ?? { id: s.school.id, name: s.school.schoolName, count: 0 };
      entry.count += 1;
      byId.set(s.school.id, entry);
    });
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [students]);

  const query = search.trim().toLowerCase();
  const visible = students.filter((s) =>
    (schoolFilter === ALL || s.school?.id === schoolFilter) &&
    (!query || s.name.toLowerCase().includes(query) || s.contactNumber.includes(query) || s.school?.schoolName.toLowerCase().includes(query))
  );

  const handleTabPress = (tab: TabName) => {
    switch (tab) {
      case 'home': onNavigateToHome?.(); break;
      case 'payment': onNavigateToPayment?.(); break;
      case 'create': onNavigateToCreate?.(); break;
      case 'routes': break;
      case 'map': onNavigateToMap?.(); break;
      case 'profile': onNavigateToProfile?.(); break;
    }
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Students"
        subtitle={loading ? 'Loading…' : `${pluralize(students.length, 'student')} · ${pluralize(schools.length, 'school')}`}
        onBack={onBack}
        rightIcon="person-add-outline"
        onRightPress={onNavigateToCreate}
      />

      {loading ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: spacing(10) }} />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchStudents(); }} colors={[colors.primary]} tintColor={colors.primary} />
          }
          ListHeaderComponent={
            students.length > 0 ? (
              <>
                <View style={styles.searchWrap}>
                  <Ionicons name="search" size={18} color={colors.textTertiary} style={{ marginRight: spacing(2) }} />
                  <TextInput
                    style={styles.searchInput}
                    placeholder="Search name, school or number"
                    placeholderTextColor={colors.textTertiary}
                    value={search}
                    onChangeText={setSearch}
                    autoCorrect={false}
                  />
                  {search ? (
                    <AnimatedPressable onPress={() => setSearch('')} hitSlop={8}>
                      <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
                    </AnimatedPressable>
                  ) : null}
                </View>
                {schools.length > 1 && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow} style={styles.chipsScroll}>
                    {[{ id: ALL, name: 'All schools', count: students.length }, ...schools].map((school) => {
                      const active = schoolFilter === school.id;
                      return (
                        <AnimatedPressable
                          key={school.id}
                          style={[styles.chip, active && styles.chipActive]}
                          onPress={() => setSchoolFilter(school.id)}
                          scaleTo={0.92}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
                            {school.name} · {school.count}
                          </Text>
                        </AnimatedPressable>
                      );
                    })}
                  </ScrollView>
                )}
                {error ? <Text style={styles.errorText}>{error}</Text> : null}
              </>
            ) : null
          }
          renderItem={({ item, index }) => (
            <FadeInView delay={Math.min(index, 6) * 40}>
              <AnimatedPressable
                style={styles.studentCard}
                onPress={() => onNavigateToStudentDetail?.(item, item.school?.schoolName || 'N/A')}
                scaleTo={0.98}
              >
                <View style={styles.studentAvatar}>
                  <Text style={styles.avatarText}>{getInitials(item.name)}</Text>
                </View>
                <View style={styles.studentInfo}>
                  <Text style={styles.studentName} numberOfLines={1}>{item.name}</Text>
                  <Text style={styles.studentMeta} numberOfLines={1}>
                    {item.school ? `${item.school.schoolName} · ${item.school.shift}` : 'No school'}
                  </Text>
                  <Text style={styles.studentMeta} numberOfLines={1}>
                    <Ionicons name="call" size={11} color={colors.textTertiary} /> {item.contactNumber}
                  </Text>
                </View>
                <View style={styles.feeWrap}>
                  <Text style={styles.feeAmount}>
                    {formatCurrency(item.paymentPeriod === 'Custom' ? item.totalYearlyPayment : item.paymentAmount ?? item.totalYearlyPayment)}
                  </Text>
                  <Text style={styles.feePeriod}>{PERIOD_SUFFIX[item.paymentPeriod]} · {item.paymentMode}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
              </AnimatedPressable>
            </FadeInView>
          )}
          ListEmptyComponent={
            error && students.length === 0 ? (
              <EmptyState icon="cloud-offline-outline" title="Couldn't load students" subtitle={`${error}\nPull down to try again.`} />
            ) : students.length === 0 ? (
              <EmptyState icon="people-outline" title="No students yet" subtitle="Tap the + icon above to add a school and your first student" />
            ) : (
              <EmptyState icon="search-outline" title="No matches" subtitle="Try a different name or school" />
            )
          }
        />
      )}

      <BottomNavigation activeTab={activeTab} onTabPress={handleTabPress} />
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  listContent: {
    paddingHorizontal: spacing(5),
    paddingBottom: 120,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3),
    marginBottom: spacing(3),
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: colors.textPrimary,
    padding: 0,
  },
  chipsScroll: {
    flexGrow: 0,
    marginBottom: spacing(3),
    marginHorizontal: -spacing(5),
  },
  chipsRow: {
    paddingHorizontal: spacing(5),
    gap: spacing(2),
  },
  chip: {
    paddingHorizontal: spacing(3.5),
    paddingVertical: spacing(2),
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    maxWidth: 200,
  },
  chipActive: {
    backgroundColor: colors.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.onPrimary,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.danger,
    marginBottom: spacing(3),
  },
  studentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing(3.5),
    marginBottom: spacing(2.5),
  },
  studentAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing(3),
  },
  avatarText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.primary,
  },
  studentInfo: {
    flex: 1,
    marginRight: spacing(2),
  },
  studentName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 2,
  },
  studentMeta: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '500',
    marginTop: 1,
  },
  feeWrap: {
    alignItems: 'flex-end',
    marginRight: spacing(1),
  },
  feeAmount: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  feePeriod: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textTertiary,
    marginTop: 2,
  },
});

export default RoutesScreen;
