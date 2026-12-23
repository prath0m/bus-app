import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  BackHandler,
  FlatList,
  ActivityIndicator,
  ScrollView,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BottomNavigation, { TabName } from '../components/BottomNavigation';
import ScreenHeader from '../components/ui/ScreenHeader';
import PaymentRow from '../components/ui/PaymentRow';
import EmptyState from '../components/ui/EmptyState';
import StatusFilterChips, { StatusFilterValue } from '../components/ui/StatusFilterChips';
import { AnimatedPressable } from '../components/ui/Animated';
import { ThemeColors, radius, spacing } from '../utils/theme';
import { useAppTheme, useThemedStyles } from '../context/ThemeContext';
import { studentAPI, paymentAPI, Student, Payment } from '../services/api';
import { usePaymentActions } from '../hooks/usePaymentActions';
import { formatCurrency, formatDate } from '../utils/format';
import { summarizeHistory } from '../utils/payments';

interface HistoryScreenProps {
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
  onNavigateToRoutes?: () => void;
  onNavigateToProfile?: () => void;
}

const HistoryScreen: React.FC<HistoryScreenProps> = ({
  onNavigateToMap,
  user,
  onBack,
  onNavigateToHome,
  onNavigateToPayment,
  onNavigateToCreate,
  onNavigateToRoutes,
  onNavigateToProfile,
}) => {
  const activeTab: TabName = 'payment';
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [history, setHistory] = useState<Payment[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('All');

  useEffect(() => {
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => backHandler.remove();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        setLoadingStudents(true);
        const data = await studentAPI.getUserStudents(user.id);
        setStudents(data);
        if (data.length > 0) setSelectedStudentId(data[0].id);
      } catch (error) {
        console.error('Failed to fetch students:', error);
      } finally {
        setLoadingStudents(false);
      }
    })();
  }, [user.id]);

  const loadHistory = useCallback(async (studentId: string) => {
    try {
      setLoadingHistory(true);
      const data = await paymentAPI.getStudentHistory(studentId);
      setHistory(data);
    } catch (error) {
      console.error('Failed to load payment history:', error);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    if (selectedStudentId) loadHistory(selectedStudentId);
  }, [selectedStudentId, loadHistory]);

  const selectedStudent = students.find((s) => s.id === selectedStudentId);
  const filteredStudents = students.filter((s) => s.name.toLowerCase().includes(studentSearch.toLowerCase()));
  const filteredHistory = history.filter((p) => statusFilter === 'All' || p.status === statusFilter);

  const { rowActions, sheet } = usePaymentActions({
    ownerName: `${user.firstName} ${user.lastName}`,
    onChanged: async () => {
      if (selectedStudentId) await loadHistory(selectedStudentId);
    },
  });

  const totals = summarizeHistory(history);

  const handleTabPress = (tab: TabName) => {
    switch (tab) {
      case 'home': onNavigateToHome?.(); break;
      case 'payment': onNavigateToPayment?.(); break;
      case 'create': onNavigateToCreate?.(); break;
      case 'routes': onNavigateToRoutes?.(); break;
      case 'map': onNavigateToMap?.(); break;
      case 'profile': onNavigateToProfile?.(); break;
      default: break;
    }
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title="History" subtitle="Every month, per student" onBack={onBack} />

      {loadingStudents ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : students.length === 0 ? (
        <EmptyState icon="time-outline" title="No students yet" subtitle="Add a student to see their payment history" />
      ) : (
        <>
          <View style={styles.searchWrap}>
            <Ionicons name="search" size={18} color={colors.textTertiary} style={{ marginRight: spacing(2) }} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search students"
              placeholderTextColor={colors.textTertiary}
              value={studentSearch}
              onChangeText={setStudentSearch}
            />
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipsScroll}
            contentContainerStyle={styles.chipsRow}
          >
            {filteredStudents.map((student) => {
              const isActive = student.id === selectedStudentId;
              return (
                <AnimatedPressable
                  key={student.id}
                  style={[styles.chip, isActive && styles.chipActive]}
                  onPress={() => setSelectedStudentId(student.id)}
                >
                  <Text style={[styles.chipText, isActive && styles.chipTextActive]} numberOfLines={1}>
                    {student.name}
                  </Text>
                </AnimatedPressable>
              );
            })}
          </ScrollView>

          <View style={styles.statusFilterWrap}>
            <StatusFilterChips value={statusFilter} onChange={setStatusFilter} />
            {selectedStudent && !loadingHistory && history.length > 0 && (
              <View style={styles.totalsRow}>
                <Text style={styles.totalsText}>
                  Paid <Text style={styles.totalsValue}>{formatCurrency(totals.totalPaid)}</Text>
                </Text>
                <Text style={styles.totalsText}>
                  Outstanding{' '}
                  <Text style={[styles.totalsValue, totals.outstanding > 0 && { color: colors.danger }]}>
                    {formatCurrency(totals.outstanding)}
                  </Text>
                </Text>
              </View>
            )}
          </View>

          {loadingHistory ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          ) : (
            <FlatList
              data={filteredHistory}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.listContent}
              renderItem={({ item, index }) => (
                <PaymentRow
                  title={`${item.monthName} ${item.year}`}
                  subtitle={item.status === 'Paid' && item.paidDate
                    ? `Paid ${formatDate(item.paidDate)}${item.paymentMode ? ` · ${item.paymentMode}` : ''}`
                    : `Due ${formatDate(item.dueDate)}`}
                  amount={item.amountDue}
                  status={item.status}
                  {...rowActions(item)}
                  delay={Math.min(index, 6) * 40}
                />
              )}
              ListEmptyComponent={<EmptyState icon="calendar-outline" title="No payment history yet" />}
            />
          )}
        </>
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
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3),
    marginHorizontal: spacing(5),
    marginBottom: spacing(3),
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: colors.textPrimary,
    padding: 0,
  },
  statusFilterWrap: {
    paddingHorizontal: spacing(5),
  },
  totalsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -spacing(1),
    marginBottom: spacing(3),
  },
  totalsText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  totalsValue: {
    fontWeight: '800',
    color: colors.textPrimary,
  },
  chipsScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  chipsRow: {
    paddingHorizontal: spacing(5),
    paddingBottom: spacing(4),
    gap: spacing(2),
  },
  chip: {
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(2.5),
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    marginRight: spacing(2),
    maxWidth: 160,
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
  listContent: {
    paddingHorizontal: spacing(5),
    paddingBottom: 120,
  },
});

export default HistoryScreen;
