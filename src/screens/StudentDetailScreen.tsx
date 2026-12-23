import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  BackHandler,
  Linking,
  Alert,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BottomNavigation, { TabName } from '../components/BottomNavigation';
import ScreenHeader from '../components/ui/ScreenHeader';
import Card from '../components/ui/Card';
import PaymentRow from '../components/ui/PaymentRow';
import SummaryStat from '../components/ui/SummaryStat';
import { AnimatedPressable, FadeInView } from '../components/ui/Animated';
import StudentEditSheet from '../components/StudentEditSheet';
import PaymentTermSheet from '../components/PaymentTermSheet';
import { ThemeColors, radius, spacing } from '../utils/theme';
import { useAppTheme, useThemedStyles } from '../context/ThemeContext';
import { Student, Payment, paymentAPI, studentAPI } from '../services/api';
import { getWhatsAppTemplate, DEFAULT_WHATSAPP_TEMPLATE } from '../utils/preferences';
import { fillTemplate, sendWhatsAppReminder } from '../utils/whatsapp';
import { usePaymentActions } from '../hooks/usePaymentActions';
import { formatCurrency, formatDate, getInitials } from '../utils/format';
import { remainingDue, summarizeHistory } from '../utils/payments';

interface StudentDetailScreenProps {
  onNavigateToMap?: () => void;
  student: Student;
  schoolName: string;
  user: { id: string; firstName: string; lastName: string };
  onBack: () => void;
  onStudentUpdated?: (student: Student) => void;
  onStudentDeleted?: () => void;
  onNavigateToHome?: () => void;
  onNavigateToPayment?: () => void;
  onNavigateToCreate?: () => void;
  onNavigateToRoutes?: () => void;
  onNavigateToProfile?: () => void;
}

const PER_BILL_LABEL: Record<Student['paymentPeriod'], string> = {
  Monthly: 'per month',
  Quarterly: 'per quarter',
  'Half Yearly': 'per half year',
  Yearly: 'per year',
  Custom: 'split across the term',
};

const StudentDetailScreen: React.FC<StudentDetailScreenProps> = ({
  onNavigateToMap,
  student,
  schoolName,
  user,
  onBack,
  onStudentUpdated,
  onStudentDeleted,
  onNavigateToHome,
  onNavigateToPayment,
  onNavigateToCreate,
  onNavigateToRoutes,
  onNavigateToProfile,
}) => {
  const activeTab: TabName = 'routes';
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [history, setHistory] = useState<Payment[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [addingTerm, setAddingTerm] = useState(false);
  const ownerName = `${user.firstName} ${user.lastName}`;

  useEffect(() => {
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => backHandler.remove();
  }, [onBack]);

  const loadHistory = useCallback(async () => {
    try {
      setHistory(await paymentAPI.getStudentHistory(student.id));
    } catch (error) {
      console.error('Failed to load payment history:', error);
    } finally {
      setLoadingHistory(false);
    }
  }, [student.id]);

  useEffect(() => {
    setLoadingHistory(true);
    loadHistory();
  }, [loadHistory]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadHistory();
    setRefreshing(false);
  };

  const { rowActions, sheet } = usePaymentActions({ ownerName, onChanged: loadHistory });
  const totals = summarizeHistory(history);

  const handleTabPress = (tab: TabName) => {
    switch (tab) {
      case 'home': onNavigateToHome?.(); break;
      case 'payment': onNavigateToPayment?.(); break;
      case 'create': onNavigateToCreate?.(); break;
      case 'routes': onNavigateToRoutes?.(); break;
      case 'map': onNavigateToMap?.(); break;
      case 'profile': onNavigateToProfile?.(); break;
    }
  };

  const handleCall = () => {
    Linking.openURL(`tel:${student.contactNumber}`).catch(() =>
      Alert.alert('Error', 'Unable to place a call on this device.')
    );
  };

  // Reminds about everything still owed, or this period's fee if all is paid
  const handleWhatsApp = async () => {
    const oldestUnpaid = [...history].reverse().find((p) => p.status !== 'Paid' && remainingDue(p) > 0);
    const template = await getWhatsAppTemplate().catch(() => DEFAULT_WHATSAPP_TEMPLATE);
    const message = fillTemplate(template, {
      name: student.name,
      amount: formatCurrency(totals.outstanding > 0 ? totals.outstanding : student.paymentAmount ?? student.totalYearlyPayment).replace('₹', ''),
      month: oldestUnpaid?.monthName ?? new Date().toLocaleDateString('en-IN', { month: 'long' }),
      year: oldestUnpaid?.year ?? new Date().getFullYear(),
      ownerName,
    });
    sendWhatsAppReminder(student.contactNumber, message);
  };

  const handleDelete = () => {
    Alert.alert(
      `Remove ${student.name}?`,
      'They will stop being billed and disappear from dashboards. Their payment history is kept.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await studentAPI.deleteStudent(student.id);
              onStudentDeleted?.();
            } catch (error) {
              Alert.alert('Error', error instanceof Error ? error.message : 'Could not remove the student.');
            }
          },
        },
      ]
    );
  };

  const isCustom = student.paymentPeriod === 'Custom';

  return (
    <View style={styles.container}>
      <ScreenHeader title="Student" onBack={onBack} rightIcon="create-outline" onRightPress={() => setEditing(true)} />

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} tintColor={colors.primary} />}
      >
        <FadeInView style={styles.avatarSection}>
          <View style={styles.largeAvatar}>
            <Text style={styles.largeAvatarText}>{getInitials(student.name)}</Text>
          </View>
          <Text style={styles.studentName}>{student.name}</Text>
          <Text style={styles.schoolNameText}>{student.school?.schoolName ?? schoolName}</Text>

          <View style={styles.quickActions}>
            <AnimatedPressable style={styles.actionButton} onPress={handleCall}>
              <Ionicons name="call-outline" size={18} color={colors.textPrimary} />
              <Text style={styles.actionButtonText}>Call</Text>
            </AnimatedPressable>
            <AnimatedPressable style={[styles.actionButton, styles.whatsappAction]} onPress={handleWhatsApp}>
              <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
              <Text style={[styles.actionButtonText, styles.whatsappActionText]}>Remind</Text>
            </AnimatedPressable>
            <AnimatedPressable style={styles.actionButton} onPress={() => setEditing(true)}>
              <Ionicons name="create-outline" size={18} color={colors.textPrimary} />
              <Text style={styles.actionButtonText}>Edit</Text>
            </AnimatedPressable>
          </View>
        </FadeInView>

        <View style={styles.statsRow}>
          <SummaryStat label="Paid so far" value={formatCurrency(totals.totalPaid)} icon="checkmark-circle" tint={colors.success} tintSoft={colors.successSoft} />
          <SummaryStat
            label="Outstanding"
            value={formatCurrency(totals.outstanding)}
            icon={totals.outstanding > 0 ? 'alert-circle' : 'happy-outline'}
            tint={totals.outstanding > 0 ? colors.danger : colors.success}
            tintSoft={totals.outstanding > 0 ? colors.dangerSoft : colors.successSoft}
            delay={60}
          />
        </View>

        <Card style={styles.detailsCard}>
          <DetailItem icon="call" label="Parent's number" value={student.contactNumber} />
          <DetailItem icon="school" label="School" value={student.school ? `${student.school.schoolName} · ${student.school.shift}` : schoolName} />
          <DetailItem icon="calendar" label="Joined" value={formatDate(student.dateOfJoining, 'long')} />
          <View style={styles.divider} />
          <DetailItem icon="card" label="Payment mode" value={student.paymentMode} />
          <DetailItem icon="time" label="Payment period" value={student.paymentPeriod} />
          <DetailItem
            icon="wallet"
            label={isCustom ? 'Term amount' : 'Yearly fee'}
            value={`${formatCurrency(student.totalYearlyPayment)}${!isCustom && student.paymentAmount ? ` · ${formatCurrency(student.paymentAmount)} ${PER_BILL_LABEL[student.paymentPeriod]}` : ''}`}
            last
          />
        </Card>

        <View style={styles.historySection}>
          <View style={styles.historyHeader}>
            <Text style={styles.historyTitle}>Payment history</Text>
            <AnimatedPressable style={styles.termButton} onPress={() => setAddingTerm(true)}>
              <Ionicons name="add" size={16} color={colors.textPrimary} />
              <Text style={styles.termButtonText}>Payment term</Text>
            </AnimatedPressable>
          </View>
          {loadingHistory ? (
            <ActivityIndicator size="small" color={colors.primary} style={{ marginTop: spacing(4) }} />
          ) : history.length === 0 ? (
            <Text style={styles.emptyHistoryText}>
              {isCustom
                ? 'No bills yet. Tap "Payment term" to choose which months this student pays for.'
                : 'No bills yet. The first one appears in the month they join.'}
            </Text>
          ) : (
            history.map((payment, index) => (
              <PaymentRow
                key={payment.id}
                title={`${payment.monthName} ${payment.year}`}
                subtitle={payment.status === 'Paid' && payment.paidDate
                  ? `Paid ${formatDate(payment.paidDate)}${payment.paymentMode ? ` · ${payment.paymentMode}` : ''}`
                  : `Due ${formatDate(payment.dueDate)}`}
                amount={payment.amountDue}
                status={payment.status}
                {...rowActions(payment)}
                delay={Math.min(index, 6) * 40}
              />
            ))
          )}
        </View>

        <AnimatedPressable style={styles.deleteButton} onPress={handleDelete}>
          <Ionicons name="trash-outline" size={18} color={colors.danger} />
          <Text style={styles.deleteText}>Remove student</Text>
        </AnimatedPressable>
      </ScrollView>

      <StudentEditSheet
        visible={editing}
        student={student}
        ownerId={user.id}
        onClose={() => setEditing(false)}
        onSaved={(updated) => {
          setEditing(false);
          onStudentUpdated?.(updated);
          loadHistory();
        }}
      />
      <PaymentTermSheet
        visible={addingTerm}
        student={student}
        onClose={() => setAddingTerm(false)}
        onSaved={() => {
          setAddingTerm(false);
          loadHistory();
        }}
      />
      {sheet}

      <BottomNavigation activeTab={activeTab} onTabPress={handleTabPress} />
    </View>
  );
};

const DetailItem: React.FC<{ icon: keyof typeof Ionicons.glyphMap; label: string; value: string; last?: boolean }> = ({ icon, label, value, last }) => {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.detailItem, last && { marginBottom: 0 }]}>
      <View style={styles.detailIconContainer}>
        <Ionicons name={icon} size={18} color={colors.primary} />
      </View>
      <View style={styles.detailContent}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value}</Text>
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 120,
  },
  avatarSection: {
    alignItems: 'center',
    paddingTop: spacing(3),
    paddingBottom: spacing(5),
    paddingHorizontal: spacing(5),
  },
  largeAvatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing(3),
  },
  largeAvatarText: {
    color: colors.onPrimary,
    fontSize: 32,
    fontWeight: '800',
  },
  studentName: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.textPrimary,
    marginBottom: 2,
    textAlign: 'center',
  },
  schoolNameText: {
    fontSize: 14,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  quickActions: {
    flexDirection: 'row',
    gap: spacing(2),
    marginTop: spacing(4),
    alignSelf: 'stretch',
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing(3),
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    gap: spacing(1.5),
  },
  whatsappAction: {
    backgroundColor: '#25D366',
  },
  actionButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  whatsappActionText: {
    color: colors.white,
  },
  statsRow: {
    flexDirection: 'row',
    gap: spacing(3),
    paddingHorizontal: spacing(5),
    marginBottom: spacing(4),
  },
  detailsCard: {
    marginHorizontal: spacing(5),
    marginBottom: spacing(6),
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing(3.5),
  },
  detailIconContainer: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing(3),
  },
  detailContent: {
    flex: 1,
  },
  detailLabel: {
    fontSize: 12,
    color: colors.textTertiary,
    fontWeight: '600',
    marginBottom: 2,
  },
  detailValue: {
    fontSize: 15,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginBottom: spacing(3.5),
  },
  historySection: {
    paddingHorizontal: spacing(5),
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing(3),
  },
  historyTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  termButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1),
    paddingHorizontal: spacing(3),
    paddingVertical: spacing(1.5),
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  termButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  emptyHistoryText: {
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: spacing(2),
    lineHeight: 20,
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(2),
    marginHorizontal: spacing(5),
    marginTop: spacing(6),
    paddingVertical: spacing(3.5),
    borderRadius: radius.pill,
    backgroundColor: colors.dangerSoft,
  },
  deleteText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.danger,
  },
});

export default StudentDetailScreen;
