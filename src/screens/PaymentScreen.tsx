import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  BackHandler,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  TextInput,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BottomNavigation, { TabName } from '../components/BottomNavigation';
import ScreenHeader from '../components/ui/ScreenHeader';
import SummaryStat from '../components/ui/SummaryStat';
import PaymentRow from '../components/ui/PaymentRow';
import EmptyState from '../components/ui/EmptyState';
import AcademicMonthPicker from '../components/ui/AcademicMonthPicker';
import StatusFilterChips, { StatusFilterValue } from '../components/ui/StatusFilterChips';
import { AnimatedPressable, FadeInView } from '../components/ui/Animated';
import { ThemeColors, radius, spacing } from '../utils/theme';
import { useAppTheme, useThemedStyles } from '../context/ThemeContext';
import { paymentAPI, Payment, PaymentDashboard } from '../services/api';
import { notifyOverdueSummaryOncePerDay } from '../utils/notifications';
import { getAcademicStartYear } from '../utils/academicYear';
import { usePaymentActions } from '../hooks/usePaymentActions';
import { formatCurrency, getInitials } from '../utils/format';
import { remainingDue, shareMonthReport } from '../utils/payments';

interface PaymentScreenProps {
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
  onNavigateToCreate?: () => void;
  onNavigateToRoutes?: () => void;
  onNavigateToProfile?: () => void;
  onNavigateToHistory?: () => void;
}

const PaymentScreen: React.FC<PaymentScreenProps> = ({
  onNavigateToMap,
  user,
  onBack,
  onNavigateToHome,
  onNavigateToCreate,
  onNavigateToRoutes,
  onNavigateToProfile,
  onNavigateToHistory,
}) => {
  const activeTab: TabName = 'payment';
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const today = new Date();
  const [academicStartYear, setAcademicStartYear] = useState(getAcademicStartYear(today));
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [dashboard, setDashboard] = useState<PaymentDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('All');
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => backHandler.remove();
  }, []);

  const loadDashboard = useCallback(async (showSpinner = true) => {
    try {
      if (showSpinner) setLoading(true);
      const data = await paymentAPI.getDashboard(user.id, year, month);
      setDashboard(data);
      setLoadError(null);

      const isCurrentMonth = year === today.getFullYear() && month === today.getMonth() + 1;
      if (isCurrentMonth) {
        notifyOverdueSummaryOncePerDay(data.overdueCount);
      }
    } catch (error) {
      console.error('Failed to load payment dashboard:', error);
      setLoadError(error instanceof Error ? error.message : 'Could not load payments');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user.id, year, month]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleSelectMonth = (next: { year: number; month: number }) => {
    setYear(next.year);
    setMonth(next.month);
  };

  const handleSelectYear = (nextStartYear: number) => {
    setAcademicStartYear(nextStartYear);
    setYear(nextStartYear);
    setMonth(4);
  };

  const { rowActions, sheet } = usePaymentActions({
    ownerName: `${user.firstName} ${user.lastName}`,
    onChanged: () => loadDashboard(false),
  });

  const handleExport = async () => {
    if (!dashboard || dashboard.students.length === 0) {
      Alert.alert('Nothing to export', 'There are no bills for this month yet.');
      return;
    }
    try {
      await shareMonthReport(dashboard);
    } catch (error) {
      Alert.alert('Export failed', error instanceof Error ? error.message : 'Please try again.');
    }
  };

  const handleTabPress = (tab: TabName) => {
    switch (tab) {
      case 'home': onNavigateToHome?.(); break;
      case 'payment': break;
      case 'create': onNavigateToCreate?.(); break;
      case 'routes': onNavigateToRoutes?.(); break;
      case 'map': onNavigateToMap?.(); break;
      case 'profile': onNavigateToProfile?.(); break;
      default: break;
    }
  };

  const query = search.trim().toLowerCase();
  const filteredStudents = (dashboard?.students ?? [])
    .filter((p) => !query
      || p.student?.name.toLowerCase().includes(query)
      || p.student?.school?.schoolName.toLowerCase().includes(query)
      || p.student?.contactNumber.includes(query))
    .filter((p) => statusFilter === 'All' || p.status === statusFilter);

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Payments"
        subtitle="Track monthly dues at a glance"
        onBack={onBack}
        rightIcon="time-outline"
        onRightPress={onNavigateToHistory}
      />

      <AcademicMonthPicker
        startYear={academicStartYear}
        selected={{ year, month }}
        onSelectYear={handleSelectYear}
        onSelectMonth={handleSelectMonth}
      />

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredStudents}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadDashboard(false); }} colors={[colors.primary]} tintColor={colors.primary} />
          }
          ListHeaderComponent={
            <>
              <View style={styles.statsRow}>
                <SummaryStat
                  label="Collected"
                  value={formatCurrency(dashboard?.totalCollected)}
                  icon="checkmark-circle"
                  tint={colors.success}
                  tintSoft={colors.successSoft}
                  delay={0}
                />
                <SummaryStat
                  label="Pending"
                  value={formatCurrency(dashboard?.totalPending)}
                  icon="time"
                  tint={colors.warning}
                  tintSoft={colors.warningSoft}
                  delay={60}
                />
                <SummaryStat
                  label="Overdue"
                  value={`${dashboard?.overdueCount ?? 0}`}
                  icon="alert-circle"
                  tint={colors.danger}
                  tintSoft={colors.dangerSoft}
                  delay={120}
                />
              </View>

              <FadeInView style={styles.searchWrap} delay={160}>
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
              </FadeInView>

              <FadeInView delay={190}>
                <StatusFilterChips value={statusFilter} onChange={setStatusFilter} />
              </FadeInView>

              {loadError && (
                <Text style={styles.errorText}>{loadError}</Text>
              )}

              {filteredStudents.length > 0 && (
                <View style={styles.listTitleRow}>
                  <Text style={styles.listTitle}>Students · {filteredStudents.length}</Text>
                  <AnimatedPressable style={styles.exportButton} onPress={handleExport}>
                    <Ionicons name="share-outline" size={14} color={colors.textPrimary} />
                    <Text style={styles.exportText}>Export</Text>
                  </AnimatedPressable>
                </View>
              )}
            </>
          }
          renderItem={({ item, index }) => (
            <PaymentRow
              title={item.student?.name ?? 'Student'}
              subtitle={item.student?.school?.schoolName}
              amount={item.status === 'Paid' ? item.amountPaid : remainingDue(item)}
              status={item.status}
              avatarLabel={item.student ? getInitials(item.student.name) : undefined}
              {...rowActions(item)}
              delay={Math.min(index, 6) * 40}
            />
          )}
          ListEmptyComponent={
            <EmptyState
              icon="card-outline"
              title={query || statusFilter !== 'All' ? 'No matches' : 'No bills this month'}
              subtitle={
                query || statusFilter !== 'All'
                  ? 'Try a different search or filter'
                  : 'Students billed this month show up here. Quarterly and yearly students only appear in their billing months.'
              }
            />
          }
        />
      )}

      {sheet}
      <BottomNavigation activeTab={activeTab} onTabPress={handleTabPress} />
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  loadingWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    paddingHorizontal: spacing(5),
    paddingBottom: 120,
  },
  statsRow: {
    flexDirection: 'row',
    gap: spacing(3),
    marginBottom: spacing(4),
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3),
    marginBottom: spacing(4),
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: colors.textPrimary,
    padding: 0,
  },
  listTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing(2),
  },
  listTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  exportButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1),
    paddingHorizontal: spacing(3),
    paddingVertical: spacing(1.5),
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  exportText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.danger,
    marginBottom: spacing(3),
  },
});

export default PaymentScreen;
