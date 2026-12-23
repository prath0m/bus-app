import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert, TextInput, Modal, BackHandler, Pressable, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Contacts from 'expo-contacts';
import BottomNavigation, { TabName } from '../components/BottomNavigation';
import { schoolAPI, studentAPI, paymentAPI, School, Student } from '../services/api';
import { ThemeColors } from '../utils/theme';
import { useAppTheme, useThemedStyles } from '../context/ThemeContext';
import TermPicker from '../components/ui/TermPicker';
import { AnimatedPressable, FadeInView } from '../components/ui/Animated';
import { MonthYear } from '../utils/monthRange';
import { isValidISODate, pluralize, toLocalISODate } from '../utils/format';
import { isValidIndianMobile, isValidPhone, normalizePhone } from '../utils/phone';

interface CreateScreenProps {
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
  onNavigateToRoutes?: () => void;
  onNavigateToProfile?: () => void;
  onNavigateToStudentDetail?: (student: Student, schoolName: string) => void;
}

// Time options for the time picker with comprehensive AM/PM coverage
const timeOptions = [
  // Morning Hours (AM)
  '5:00 AM', '5:30 AM', '6:00 AM', '6:15 AM', '6:30 AM', '6:45 AM',
  '7:00 AM', '7:15 AM', '7:30 AM', '7:45 AM', '8:00 AM', '8:15 AM', 
  '8:30 AM', '8:45 AM', '9:00 AM', '9:15 AM', '9:30 AM', '9:45 AM',
  '10:00 AM', '10:15 AM', '10:30 AM', '10:45 AM', '11:00 AM', '11:15 AM', 
  '11:30 AM', '11:45 AM',
  // Afternoon/Evening Hours (PM)
  '12:00 PM', '12:15 PM', '12:30 PM', '12:45 PM', '1:00 PM', '1:15 PM',
  '1:30 PM', '1:45 PM', '2:00 PM', '2:15 PM', '2:30 PM', '2:45 PM',
  '3:00 PM', '3:15 PM', '3:30 PM', '3:45 PM', '4:00 PM', '4:15 PM',
  '4:30 PM', '4:45 PM', '5:00 PM', '5:15 PM', '5:30 PM', '5:45 PM',
  '6:00 PM', '6:15 PM', '6:30 PM', '6:45 PM', '7:00 PM', '7:15 PM',
  '7:30 PM', '7:45 PM', '8:00 PM', '8:15 PM', '8:30 PM', '8:45 PM',
  '9:00 PM', '9:30 PM', '10:00 PM'
];

// Helper function to group times by AM/PM
const getGroupedTimes = () => {
  const amTimes = timeOptions.filter(time => time.includes('AM'));
  const pmTimes = timeOptions.filter(time => time.includes('PM'));
  return { amTimes, pmTimes };
};

// Payment options for student form
const paymentModeOptions = ['Cash', 'Online'];
const paymentPeriodOptions = ['Monthly', 'Quarterly', 'Half Yearly', 'Yearly', 'Custom'];
const shiftOptions = ['Morning', 'Afternoon', 'Evening', 'Full Day'];

// Defaults must be values the picker offers, or nothing shows as selected
const DEFAULT_START_TIME = '8:00 AM';
const DEFAULT_END_TIME = '2:00 PM';

// "8:30 PM" -> minutes after midnight, to check the end time is after the start
const timeToMinutes = (time: string): number => {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(time.trim());
  if (!match) return NaN;
  let hours = parseInt(match[1], 10) % 12;
  if (match[3].toUpperCase() === 'PM') hours += 12;
  return hours * 60 + parseInt(match[2], 10);
};

const emptyStudentForm = () => ({
  name: '',
  // Local date, not toISOString(): in India that is still "yesterday" before 5:30 AM
  dateOfJoining: toLocalISODate(),
  schoolId: '',
  contactNumber: '',
  paymentMode: '',
  paymentPeriod: '',
  totalYearlyPayment: '',
});

const CreateScreen: React.FC<CreateScreenProps> = ({
  onNavigateToMap,
  user,
  onBack,
  onNavigateToHome,
  onNavigateToPayment,
  onNavigateToRoutes,
  onNavigateToProfile,
  onNavigateToStudentDetail
}) => {
  const activeTab: TabName = 'create';
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [hasSchool, setHasSchool] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [showSchoolForm, setShowSchoolForm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // School form state
  const [schoolForm, setSchoolForm] = useState({
    schoolName: '',
    schoolAddress: '',
    timing: '',
    shift: ''
  });

  // Time picker states
  const [showTimeModal, setShowTimeModal] = useState(false);
  const [startTime, setStartTime] = useState(DEFAULT_START_TIME);
  const [endTime, setEndTime] = useState(DEFAULT_END_TIME);
  const [editingSchoolId, setEditingSchoolId] = useState<string | null>(null);

  // Shift dropdown state
  const [showShiftModal, setShowShiftModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Student form states
  const [showStudentForm, setShowStudentForm] = useState(false);
  const [availableSchools, setAvailableSchools] = useState<School[]>([]);
  const [userSchools, setUserSchools] = useState<School[]>([]);
  const [schoolStudents, setSchoolStudents] = useState<{ [key: string]: Student[] }>({});
  const [expandedSchool, setExpandedSchool] = useState<string | null>(null);
  const [studentForm, setStudentForm] = useState(emptyStudentForm);

  // Student form dropdown states
  const [showSchoolDropdown, setShowSchoolDropdown] = useState(false);
  const [showPaymentModeDropdown, setShowPaymentModeDropdown] = useState(false);
  const [showPaymentPeriodDropdown, setShowPaymentPeriodDropdown] = useState(false);
  const [isSubmittingStudent, setIsSubmittingStudent] = useState(false);

  // "New Student" = a fresh admission, joining the bus today (or a chosen
  // date), billed on a normal fixed period. "Existing Student" = a kid who's
  // already riding the bus but is only now being registered in the app — so
  // instead of a join date + fixed period (which would try to back-bill
  // months before they were registered), the owner just picks a start month
  // and how many months are left, and one amount is split across those.
  const currentMonthYear: MonthYear = { year: new Date().getFullYear(), month: new Date().getMonth() + 1 };
  const [studentMode, setStudentMode] = useState<'new' | 'existing'>('new');
  const [termStart, setTermStart] = useState<MonthYear>(currentMonthYear);
  const [termDuration, setTermDuration] = useState(4);
  const [termAmount, setTermAmount] = useState('');
  
  // One request for every student, grouped by school, instead of one per school
  const loadSchoolsAndStudents = useCallback(async () => {
    const [schools, students] = await Promise.all([
      schoolAPI.getUserSchools(user.id),
      studentAPI.getUserStudents(user.id),
    ]);
    const studentsMap: { [key: string]: Student[] } = {};
    schools.forEach(school => { studentsMap[school.id] = []; });
    students.forEach(student => {
      const schoolId = student.school?.id;
      if (schoolId && studentsMap[schoolId]) studentsMap[schoolId].push(student);
    });
    setUserSchools(schools);
    setAvailableSchools(schools);
    setSchoolStudents(studentsMap);
    setHasSchool(schools.length > 0);
    return schools;
  }, [user.id]);

  const loadAll = useCallback(async () => {
    try {
      setLoadError(null);
      await loadSchoolsAndStudents();
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load your schools');
    } finally {
      setIsLoading(false);
    }
  }, [loadSchoolsAndStudents]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  };

  // Android back closes an open form first, and only then leaves the screen
  useEffect(() => {
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showStudentForm) {
        handleCancelStudentForm();
      } else if (showSchoolForm) {
        handleCancelForm();
      } else {
        onBack();
      }
      return true;
    });
    return () => backHandler.remove();
  }, [showStudentForm, showSchoolForm, onBack]);

  const resetSchoolForm = () => {
    setSchoolForm({ schoolName: '', schoolAddress: '', timing: '', shift: '' });
    setStartTime(DEFAULT_START_TIME);
    setEndTime(DEFAULT_END_TIME);
    setEditingSchoolId(null);
  };

  const handleCreateSchool = () => {
    resetSchoolForm();
    setShowSchoolForm(true);
  };

  const handleEditSchool = (school: School) => {
    setSchoolForm({
      schoolName: school.schoolName,
      schoolAddress: school.schoolAddress,
      timing: school.timing,
      shift: school.shift,
    });
    // Reopen the picker on the saved times when they are ones it offers
    const [start, end] = school.timing.split(' - ').map(part => part.trim());
    setStartTime(timeOptions.includes(start) ? start : DEFAULT_START_TIME);
    setEndTime(timeOptions.includes(end) ? end : DEFAULT_END_TIME);
    setEditingSchoolId(school.id);
    setShowSchoolForm(true);
  };

  const handleDeleteSchool = (school: School) => {
    const count = schoolStudents[school.id]?.length ?? 0;
    if (count > 0) {
      Alert.alert(
        'School still has students',
        `Move the ${pluralize(count, 'student')} at ${school.schoolName} to another school, or remove them, before deleting it.`
      );
      return;
    }
    Alert.alert('Delete school?', `${school.schoolName} will be removed from your list.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await schoolAPI.deleteSchool(school.id);
            setExpandedSchool(null);
            await loadAll();
          } catch (error) {
            Alert.alert('Could not delete school', error instanceof Error ? error.message : 'Please try again.');
          }
        },
      },
    ]);
  };

  const handleFormSubmit = async () => {
    if (!schoolForm.schoolName.trim() || !schoolForm.schoolAddress.trim() ||
        !schoolForm.timing.trim() || !schoolForm.shift.trim()) {
      Alert.alert('Missing details', 'Please fill in the name, address, timing and shift.');
      return;
    }

    const schoolData = {
      schoolName: schoolForm.schoolName.trim(),
      schoolAddress: schoolForm.schoolAddress.trim(),
      timing: schoolForm.timing.trim(),
      shift: schoolForm.shift.trim(),
    };
    const wasEditing = Boolean(editingSchoolId);

    setIsSubmitting(true);
    try {
      const saved = editingSchoolId
        ? await schoolAPI.updateSchool(editingSchoolId, schoolData)
        : await schoolAPI.createSchool(schoolData);

      setShowSchoolForm(false);
      resetSchoolForm();
      setExpandedSchool(saved.id);
      await loadAll();

      Alert.alert(
        wasEditing ? 'School updated' : 'School created',
        wasEditing
          ? `${saved.schoolName} has been updated.`
          : `"${saved.schoolName}" is ready. You can add students to it now.`
      );
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to save the school. Please try again.';
      Alert.alert('Error', errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelForm = () => {
    setShowSchoolForm(false);
    resetSchoolForm();
  };

  const handleTimeConfirm = () => {
    if (!(timeToMinutes(endTime) > timeToMinutes(startTime))) {
      Alert.alert('Check the timing', 'The end time has to be after the start time.');
      return;
    }
    setSchoolForm(prev => ({ ...prev, timing: `${startTime} - ${endTime}` }));
    setShowTimeModal(false);
  };

  const handleShiftSelect = (shift: string) => {
    setSchoolForm(prev => ({ ...prev, shift }));
    setShowShiftModal(false);
  };

  const resetTermPicker = () => {
    setTermStart(currentMonthYear);
    setTermDuration(4);
    setTermAmount('');
  };

  // Opens the student form; from a school card that school comes preselected,
  // and an owner with a single school never has to pick it
  const openStudentForm = async (preselectSchoolId?: string) => {
    if (!hasSchool) {
      Alert.alert('No Schools Found', 'Please create a school first before adding students.');
      return;
    }

    let schools = availableSchools;
    try {
      schools = await schoolAPI.getUserSchools(user.id);
      setAvailableSchools(schools);
    } catch {
      // Use the list already on screen
    }
    if (schools.length === 0) {
      Alert.alert('No Schools Found', 'Please create a school first before adding students.');
      return;
    }

    const schoolId = preselectSchoolId ?? (schools.length === 1 ? schools[0].id : '');
    setStudentForm({ ...emptyStudentForm(), schoolId });
    resetTermPicker();
    setStudentMode('new');
    setShowStudentForm(true);
  };

  const handleStudentFormSubmit = async () => {
    const isExisting = studentMode === 'existing';
    const name = studentForm.name.trim();

    // Common fields, required either way
    if (!name || !studentForm.schoolId || !studentForm.contactNumber.trim() || !studentForm.paymentMode) {
      Alert.alert('Missing details', 'Please fill in the name, school, contact number and payment mode.');
      return;
    }
    if (!isValidPhone(studentForm.contactNumber)) {
      Alert.alert('Check the number', 'Enter a valid contact number, e.g. 98765 43210 or +91 98765 43210.');
      return;
    }

    // New admissions pick a join date + fixed period; existing riders (already
    // on the bus, just registering late) always use the start-month + duration
    // picker instead, so the amount comes from there
    let amount: number;
    if (isExisting) {
      amount = parseFloat(termAmount);
      if (isNaN(amount) || amount <= 0) {
        Alert.alert('Check the amount', 'Please enter a valid amount for this period.');
        return;
      }
    } else {
      if (!studentForm.paymentPeriod || !studentForm.totalYearlyPayment.trim()) {
        Alert.alert('Missing details', 'Please choose a payment period and enter the amount.');
        return;
      }
      if (!isValidISODate(studentForm.dateOfJoining)) {
        Alert.alert('Check the date', `Enter the date of joining as YYYY-MM-DD, e.g. ${toLocalISODate()}.`);
        return;
      }
      amount = parseFloat(studentForm.totalYearlyPayment);
      if (isNaN(amount) || amount <= 0) {
        Alert.alert('Check the amount', 'Please enter a valid amount.');
        return;
      }
    }

    setIsSubmittingStudent(true);
    try {
      // An existing rider's billing should start from the term's first month,
      // not their real (unknown/unregistered) join date, otherwise the
      // automatic ledger would try to back-bill months before they were added
      const dateOfJoining = isExisting
        ? toLocalISODate(new Date(termStart.year, termStart.month - 1, 1))
        : studentForm.dateOfJoining;

      const createdStudent = await studentAPI.createStudent({
        name,
        dateOfJoining,
        schoolId: studentForm.schoolId,
        contactNumber: normalizePhone(studentForm.contactNumber),
        paymentMode: studentForm.paymentMode,
        paymentPeriod: isExisting ? 'Custom' : studentForm.paymentPeriod,
        totalYearlyPayment: amount,
      });

      // Existing riders always get a custom term; new admissions only need
      // one when "Custom" was picked as the payment period
      let termFailed = false;
      if (isExisting || studentForm.paymentPeriod === 'Custom') {
        try {
          await paymentAPI.createTerm({
            studentId: createdStudent.id,
            startYear: termStart.year,
            startMonth: termStart.month,
            durationMonths: termDuration,
            totalAmount: amount,
          });
        } catch {
          termFailed = true;
        }
      }

      const schoolId = studentForm.schoolId;
      setShowStudentForm(false);
      setStudentForm(emptyStudentForm());
      resetTermPicker();
      setExpandedSchool(schoolId);
      await loadAll();

      if (termFailed) {
        Alert.alert(
          'Student added, but the payment term failed',
          `${createdStudent.name} was added, but their payment schedule could not be set up. Open their profile and tap "Payment term" to set it.`
        );
      } else {
        Alert.alert('Student added', `${createdStudent.name} has been added.`);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to create student. Please try again.';
      Alert.alert('Error', errorMessage);
    } finally {
      setIsSubmittingStudent(false);
    }
  };

  const handleCancelStudentForm = () => {
    setShowStudentForm(false);
    setStudentForm(emptyStudentForm());
    resetTermPicker();
  };

  const handleSchoolSelect = (school: School) => {
    setStudentForm(prev => ({ ...prev, schoolId: school.id }));
    setShowSchoolDropdown(false);
  };

  const handlePaymentModeSelect = (mode: string) => {
    setStudentForm(prev => ({ ...prev, paymentMode: mode }));
    setShowPaymentModeDropdown(false);
  };

  const handlePaymentPeriodSelect = (period: string) => {
    setStudentForm(prev => ({ ...prev, paymentPeriod: period }));
    setShowPaymentPeriodDropdown(false);
  };

  const handleImportContact = async () => {
    try {
      const { status } = await Contacts.requestPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Please allow access to contacts to import contact information.');
        return;
      }

      const contact = await Contacts.presentContactPickerAsync();
      if (!contact) return;

      const numbers = (contact.phoneNumbers ?? [])
        .map(entry => entry.number ?? '')
        .filter(Boolean);
      // Prefer an Indian mobile number when the contact has several saved
      const phoneNumber = numbers.find(number => isValidIndianMobile(number)) ?? numbers[0];
      if (!phoneNumber) {
        Alert.alert('No phone number', `${contact.name || 'That contact'} has no phone number saved.`);
        return;
      }

      setStudentForm(prev => ({
        ...prev,
        // The contact is usually the parent, so only fill the name when it's blank
        name: prev.name.trim() ? prev.name : (contact.name || ''),
        contactNumber: normalizePhone(phoneNumber),
      }));
    } catch {
      Alert.alert('Error', 'Failed to import contact. Please try again.');
    }
  };

  const getSelectedSchoolName = () => {
    const selectedSchool = availableSchools.find(school => school.id === studentForm.schoolId);
    return selectedSchool ? selectedSchool.schoolName : '';
  };

  const handleTabPress = (tab: TabName) => {
    switch (tab) {
      case 'home':
        onNavigateToHome?.();
        break;
      case 'payment':
        onNavigateToPayment?.();
        break;
      case 'routes':
        onNavigateToRoutes?.();
        break;
      case 'map':
        onNavigateToMap?.();
        break;
      case 'profile':
        onNavigateToProfile?.();
        break;
      default:
        break;
    }
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <AnimatedPressable onPress={onBack} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </AnimatedPressable>
        <Text style={styles.headerTitle}>Create New</Text>
        <View style={styles.placeholder} />
      </View>

      {/* Content */}
      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          !showSchoolForm && !showStudentForm
            ? <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.textSecondary} />
            : undefined
        }
      >
        {showSchoolForm ? (
          // School Creation Form
          <>
            <FadeInView>
              <Text style={styles.title}>{editingSchoolId ? 'Edit School' : 'Create School'}</Text>
              <Text style={styles.subtitle}>
                {editingSchoolId ? 'Update the details for this school' : 'Enter your school information'}
              </Text>
            </FadeInView>

            <FadeInView delay={60} style={styles.formContainer}>
              {/* School Name Field */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>School Name *</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="Enter school name"
                  value={schoolForm.schoolName}
                  onChangeText={(text) => setSchoolForm(prev => ({ ...prev, schoolName: text }))}
                  editable={!isSubmitting}
                />
              </View>

              {/* School Address Field */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>School Address *</Text>
                <TextInput
                  style={[styles.textInput, styles.textArea]}
                  placeholder="Enter complete school address"
                  value={schoolForm.schoolAddress}
                  onChangeText={(text) => setSchoolForm(prev => ({ ...prev, schoolAddress: text }))}
                  multiline={true}
                  numberOfLines={3}
                  editable={!isSubmitting}
                />
              </View>

              {/* Timing Field */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>School Timing *</Text>
                <AnimatedPressable
                  style={[styles.textInput, styles.selectorInput]}
                  onPress={() => setShowTimeModal(true)}
                  disabled={isSubmitting}
                >
                  <Text style={[styles.selectorText, !schoolForm.timing && styles.placeholderText]}>
                    {schoolForm.timing || 'Select school timing'}
                  </Text>
                  <Ionicons name="time-outline" size={20} color={colors.textSecondary} />
                </AnimatedPressable>
              </View>

              {/* Shift Field */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Shift *</Text>
                <AnimatedPressable
                  style={[styles.textInput, styles.selectorInput]}
                  onPress={() => setShowShiftModal(true)}
                  disabled={isSubmitting}
                >
                  <Text style={[styles.selectorText, !schoolForm.shift && styles.placeholderText]}>
                    {schoolForm.shift || 'Select shift'}
                  </Text>
                  <Ionicons name="chevron-down" size={20} color={colors.textSecondary} />
                </AnimatedPressable>
              </View>

              {/* Form Actions */}
              <View style={styles.formActions}>
                <AnimatedPressable 
                  style={styles.cancelButton} 
                  onPress={handleCancelForm}
                  disabled={isSubmitting}
                >
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </AnimatedPressable>
                
                <AnimatedPressable 
                  style={[styles.submitButton, isSubmitting && styles.disabledButton]} 
                  onPress={handleFormSubmit}
                  disabled={isSubmitting}
                >
                  <Text style={styles.submitButtonText}>
                    {isSubmitting ? 'Saving...' : editingSchoolId ? 'Save Changes' : 'Create School'}
                  </Text>
                </AnimatedPressable>
              </View>
            </FadeInView>
          </>
        ) : showStudentForm ? (
          // Student Creation Form
          <>
            <FadeInView>
            <Text style={styles.title}>Create Student</Text>
            <Text style={styles.subtitle}>
              {studentMode === 'new'
                ? 'A fresh admission, joining the bus now'
                : 'Already riding the bus — just registering them in the app'}
            </Text>
            </FadeInView>

            {/* New vs Existing Student toggle */}
            <View style={styles.modeToggleRow}>
              <AnimatedPressable
                style={[styles.modeToggle, studentMode === 'new' && styles.modeToggleActive]}
                onPress={() => setStudentMode('new')}
              >
                <Text style={[styles.modeToggleText, studentMode === 'new' && styles.modeToggleTextActive]}>
                  New Student
                </Text>
              </AnimatedPressable>
              <AnimatedPressable
                style={[styles.modeToggle, studentMode === 'existing' && styles.modeToggleActive]}
                onPress={() => setStudentMode('existing')}
              >
                <Text style={[styles.modeToggleText, studentMode === 'existing' && styles.modeToggleTextActive]}>
                  Existing Student
                </Text>
              </AnimatedPressable>
            </View>

            <View style={styles.formContainer}>
              {/* Student Name Field */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Student Name *</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="Enter student name"
                  value={studentForm.name}
                  onChangeText={(text) => setStudentForm(prev => ({ ...prev, name: text }))}
                  editable={!isSubmittingStudent}
                />
              </View>

              {studentMode === 'new' && (
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Date of Joining *</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="YYYY-MM-DD"
                    keyboardType="numbers-and-punctuation"
                    maxLength={10}
                    value={studentForm.dateOfJoining}
                    onChangeText={(text) => setStudentForm(prev => ({ ...prev, dateOfJoining: text }))}
                    editable={!isSubmittingStudent}
                  />
                </View>
              )}

              {/* School Selection Dropdown */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>School *</Text>
                <AnimatedPressable
                  style={styles.selectorInput}
                  onPress={() => setShowSchoolDropdown(true)}
                  disabled={isSubmittingStudent}
                >
                  <Text style={[
                    getSelectedSchoolName() ? styles.selectorText : styles.placeholderText
                  ]}>
                    {getSelectedSchoolName() || 'Select School'}
                  </Text>
                  <Ionicons name="chevron-down" size={20} color={colors.textTertiary} />
                </AnimatedPressable>
              </View>

              {/* Contact Number Field with Import Option */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Contact Number *</Text>
                <View style={styles.inputWithButtonContainer}>
                  <TextInput
                    style={[styles.textInput, styles.inputWithButton]}
                    placeholder="e.g. 98765 43210"
                    maxLength={16}
                    value={studentForm.contactNumber}
                    onChangeText={(text) => setStudentForm(prev => ({ ...prev, contactNumber: text }))}
                    keyboardType="phone-pad"
                    editable={!isSubmittingStudent}
                  />
                  <AnimatedPressable
                    style={styles.importButton}
                    onPress={handleImportContact}
                    disabled={isSubmittingStudent}
                  >
                    <Ionicons name="person-add" size={22} color={colors.onPrimary} />
                  </AnimatedPressable>
                </View>
              </View>

              {/* Payment Mode Dropdown */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Payment Mode *</Text>
                <AnimatedPressable
                  style={styles.selectorInput}
                  onPress={() => setShowPaymentModeDropdown(true)}
                  disabled={isSubmittingStudent}
                >
                  <Text style={[
                    studentForm.paymentMode ? styles.selectorText : styles.placeholderText
                  ]}>
                    {studentForm.paymentMode || 'Select Payment Mode'}
                  </Text>
                  <Ionicons name="chevron-down" size={20} color={colors.textTertiary} />
                </AnimatedPressable>
              </View>

              {studentMode === 'new' ? (
                <>
                  {/* Payment Period Dropdown */}
                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Payment Period *</Text>
                    <AnimatedPressable
                      style={styles.selectorInput}
                      onPress={() => setShowPaymentPeriodDropdown(true)}
                      disabled={isSubmittingStudent}
                    >
                      <Text style={[
                        studentForm.paymentPeriod ? styles.selectorText : styles.placeholderText
                      ]}>
                        {studentForm.paymentPeriod || 'Select Payment Period'}
                      </Text>
                      <Ionicons name="chevron-down" size={20} color={colors.textTertiary} />
                    </AnimatedPressable>
                    {studentForm.paymentPeriod === 'Custom' && (
                      <Text style={styles.helperText}>
                        Pick the months this student is actually paying for below — handy for a school that opens in a different month each year.
                      </Text>
                    )}
                  </View>

                  {/* Total Yearly Payment Field */}
                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>
                      {studentForm.paymentPeriod === 'Custom' ? 'Total Amount for This Period *' : 'Total Yearly Payment *'}
                    </Text>
                    <TextInput
                      style={styles.textInput}
                      placeholder="Enter amount"
                      value={studentForm.totalYearlyPayment}
                      onChangeText={(text) => setStudentForm(prev => ({ ...prev, totalYearlyPayment: text }))}
                      keyboardType="numeric"
                      editable={!isSubmittingStudent}
                    />
                  </View>

                  {/* Custom Payment Term Picker */}
                  {studentForm.paymentPeriod === 'Custom' && (
                    <View style={styles.inputGroup}>
                      <TermPicker
                        start={termStart}
                        durationMonths={termDuration}
                        onChangeStart={setTermStart}
                        onChangeDuration={setTermDuration}
                        previewAmount={parseFloat(studentForm.totalYearlyPayment) || undefined}
                      />
                    </View>
                  )}
                </>
              ) : (
                <>
                  {/* Total Amount for Remaining Period */}
                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Total Amount for This Period *</Text>
                    <TextInput
                      style={styles.textInput}
                      placeholder="Enter amount"
                      value={termAmount}
                      onChangeText={setTermAmount}
                      keyboardType="numeric"
                      editable={!isSubmittingStudent}
                    />
                    <Text style={styles.helperText}>
                      They already ride the bus, so no need to bill for months before today — just pick when to start counting and for how long.
                    </Text>
                  </View>

                  {/* Payment Term Picker */}
                  <View style={styles.inputGroup}>
                    <TermPicker
                      start={termStart}
                      durationMonths={termDuration}
                      onChangeStart={setTermStart}
                      onChangeDuration={setTermDuration}
                      previewAmount={parseFloat(termAmount) || undefined}
                    />
                  </View>
                </>
              )}

              {/* Form Actions */}
              <View style={styles.formActions}>
                <AnimatedPressable
                  style={styles.cancelButton}
                  onPress={handleCancelStudentForm}
                  disabled={isSubmittingStudent}
                >
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </AnimatedPressable>

                <AnimatedPressable
                  style={[styles.submitButton, isSubmittingStudent && styles.disabledButton]}
                  onPress={handleStudentFormSubmit}
                  disabled={isSubmittingStudent}
                >
                  {isSubmittingStudent ? (
                    <Text style={styles.submitButtonText}>Creating...</Text>
                  ) : (
                    <Text style={styles.submitButtonText}>Create Student</Text>
                  )}
                </AnimatedPressable>
              </View>
            </View>
          </>
        ) : (
          // Main Create Options AND Schools List View
          <>
            {/* Create New Options Section */}
            <FadeInView>
              <Text style={styles.title}>Create New</Text>
              <Text style={styles.subtitle}>Choose what you want to create</Text>
            </FadeInView>

            {/* School Creation Card */}
            <FadeInView delay={60}>
            <AnimatedPressable style={styles.optionCard} onPress={handleCreateSchool}>
              <View style={styles.cardHeader}>
                <View style={[styles.iconContainer, { backgroundColor: colors.surfaceAlt }]}>
                  <Ionicons name="school" size={32} color={colors.textPrimary} />
                </View>
                <View style={styles.cardContent}>
                  <Text style={styles.cardTitle}>Create School</Text>
                  <Text style={styles.cardDescription}>
                    Set up your school information and bus routes
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={24} color={colors.textTertiary} />
              </View>
            </AnimatedPressable>
            </FadeInView>

            {/* Student Creation Card */}
            <FadeInView delay={120}>
            <AnimatedPressable
              style={[
                styles.optionCard,
                !hasSchool && styles.disabledCard
              ]}
              onPress={() => openStudentForm()}
              disabled={!hasSchool}
            >
              <View style={styles.cardHeader}>
                <View style={[
                  styles.iconContainer, 
                  { backgroundColor: hasSchool ? colors.surfaceAlt : colors.surfaceAlt }
                ]}>
                  <Ionicons 
                    name="person-add" 
                    size={32} 
                    color={hasSchool ? colors.primary : colors.textTertiary}
                  />
                </View>
                <View style={styles.cardContent}>
                  <Text style={[
                    styles.cardTitle,
                    !hasSchool && styles.disabledText
                  ]}>
                    Create Student
                  </Text>
                  <Text style={[
                    styles.cardDescription,
                    !hasSchool && styles.disabledText
                  ]}>
                    {hasSchool 
                      ? 'Register a new student for bus services'
                      : 'Create a school first to add students'
                    }
                  </Text>
                </View>
                {!hasSchool && (
                  <View style={styles.lockContainer}>
                    <Ionicons name="lock-closed" size={20} color={colors.danger} />
                  </View>
                )}
                {hasSchool && (
                  <Ionicons name="chevron-forward" size={24} color={colors.textTertiary} />
                )}
              </View>
              {!hasSchool && (
                <View style={styles.warningBanner}>
                  <Ionicons name="warning" size={16} color={colors.danger} />
                  <Text style={styles.warningText}>
                    School creation required
                  </Text>
                </View>
              )}
            </AnimatedPressable>
            </FadeInView>

            {/* School Status */}
            <View style={styles.statusContainer}>
              <View style={styles.statusHeader}>
                <Ionicons 
                  name={hasSchool ? "checkmark-circle" : "information-circle"} 
                  size={20} 
                  color={hasSchool ? colors.success : colors.warning}
                />
                <Text style={styles.statusTitle}>
                  {hasSchool ? "School Created" : "Getting Started"}
                </Text>
              </View>
              <Text style={styles.statusDescription}>
                {hasSchool 
                  ? "You can now create students and manage your school's bus services."
                  : "Start by creating your school to unlock student registration and other features."
                }
              </Text>
            </View>

            {isLoading && (
              <View style={styles.loadingContainer}>
                <Text style={styles.loadingText}>Checking your schools...</Text>
              </View>
            )}

            {loadError && !isLoading && (
              <View style={styles.warningBanner}>
                <Ionicons name="cloud-offline-outline" size={16} color={colors.danger} />
                <Text style={styles.warningText}>{loadError}. Pull down to retry.</Text>
              </View>
            )}

            {/* Schools and Students List View - Shows Below Main Options */}
            {userSchools.length > 0 && (
              <>
                <View style={{ marginTop: 32, marginBottom: 16 }}>
                  <Text style={styles.title}>Schools & Students</Text>
                  <Text style={styles.subtitle}>Manage your schools and students</Text>
                </View>

                {/* Schools List */}
                {userSchools.map((school, schoolIndex) => (
                  <FadeInView key={school.id} delay={Math.min(schoolIndex, 5) * 50}>
                  <View style={styles.schoolCard}>
                    {/* School Header */}
                    <AnimatedPressable 
                      onPress={() => setExpandedSchool(expandedSchool === school.id ? null : school.id)}
                      style={styles.schoolCardHeader}
                    >
                      <View style={styles.schoolInfo}>
                        <Text style={styles.schoolName}>{school.schoolName}</Text>
                        <Text style={styles.schoolShift}>{school.shift}</Text>
                      </View>
                      <View style={styles.schoolStats}>
                        <Text style={styles.studentCount}>
                          {schoolStudents[school.id]?.length || 0} students
                        </Text>
                        <Ionicons 
                          name={expandedSchool === school.id ? "chevron-up" : "chevron-down"} 
                          size={24} 
                          color={colors.textPrimary} 
                        />
                      </View>
                    </AnimatedPressable>

                    {/* School Details */}
                    {expandedSchool === school.id && (
                      <View style={styles.schoolDetails}>
                        <View style={styles.detailRow}>
                          <Text style={styles.detailLabel}>Address:</Text>
                          <Text style={styles.detailValue}>{school.schoolAddress}</Text>
                        </View>
                        <View style={styles.detailRow}>
                          <Text style={styles.detailLabel}>Timing:</Text>
                          <Text style={styles.detailValue}>{school.timing}</Text>
                        </View>

                        <View style={styles.schoolActions}>
                          <AnimatedPressable
                            style={styles.schoolActionButton}
                            onPress={() => handleEditSchool(school)}
                            accessibilityLabel={`Edit ${school.schoolName}`}
                          >
                            <Ionicons name="create-outline" size={16} color={colors.textPrimary} />
                            <Text style={styles.schoolActionText}>Edit</Text>
                          </AnimatedPressable>
                          <AnimatedPressable
                            style={styles.schoolActionButton}
                            onPress={() => handleDeleteSchool(school)}
                            accessibilityLabel={`Delete ${school.schoolName}`}
                          >
                            <Ionicons name="trash-outline" size={16} color={colors.danger} />
                            <Text style={[styles.schoolActionText, { color: colors.danger }]}>Delete</Text>
                          </AnimatedPressable>
                        </View>

                        {/* Students List */}
                        <View style={styles.studentsSection}>
                          <View style={styles.sectionHeader}>
                            <Text style={styles.sectionTitle}>Students</Text>
                            <AnimatedPressable 
                              onPress={() => openStudentForm(school.id)}
                              style={styles.addStudentBtn}
                            >
                              <Ionicons name="add" size={20} color={colors.textPrimary} />
                            </AnimatedPressable>
                          </View>

                          {schoolStudents[school.id] && schoolStudents[school.id].length > 0 ? (
                            <View>
                              {schoolStudents[school.id].map((student) => (
                                <AnimatedPressable 
                                  key={student.id}
                                  onPress={() => onNavigateToStudentDetail?.(student, school.schoolName)}
                                  style={styles.studentItem}
                                >
                                  <View style={styles.studentAvatar}>
                                    <Text style={styles.studentAvatarText}>
                                      {student.name.charAt(0).toUpperCase()}
                                    </Text>
                                  </View>
                                  <View style={styles.studentDetails}>
                                    <Text style={styles.studentName}>{student.name}</Text>
                                    <Text style={styles.studentPhone}>{student.contactNumber}</Text>
                                  </View>
                                  <View style={styles.studentPayment}>
                                    <Text style={styles.paymentMode}>{student.paymentMode}</Text>
                                  </View>
                                  <Ionicons name="chevron-forward" size={20} color={colors.textTertiary} />
                                </AnimatedPressable>
                              ))}
                            </View>
                          ) : (
                            <View style={styles.emptyState}>
                              <Ionicons name="person-outline" size={32} color={colors.textTertiary} />
                              <Text style={styles.emptyStateText}>No students yet</Text>
                              <AnimatedPressable 
                                style={styles.emptyStateButton}
                                onPress={() => openStudentForm(school.id)}
                              >
                                <Text style={styles.emptyStateButtonText}>Add First Student</Text>
                              </AnimatedPressable>
                            </View>
                          )}
                        </View>
                      </View>
                    )}
                  </View>
                  </FadeInView>
                ))}
              </>
            )}
          </>
        )}
      </ScrollView>

      {/* Time Picker Modal */}
      <Modal
        visible={showTimeModal}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowTimeModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Select School Timing</Text>
            
            <View style={styles.timePickerContainer}>
              <View style={styles.timeSection}>
                <Text style={styles.timeLabel}>Start Time</Text>
                <ScrollView style={styles.timeScroll} showsVerticalScrollIndicator={false}>
                  {/* Morning Times (AM) */}
                  <View style={styles.timeSectionHeader}>
                    <Text style={styles.timeSectionHeaderText}>Morning (AM)</Text>
                  </View>
                  {getGroupedTimes().amTimes.map((time) => (
                    <AnimatedPressable
                      key={`start-${time}`}
                      style={[styles.timeOption, startTime === time && styles.selectedTimeOption]}
                      onPress={() => setStartTime(time)}
                    >
                      <Text style={[styles.timeOptionText, startTime === time && styles.selectedTimeOptionText]}>
                        {time}
                      </Text>
                    </AnimatedPressable>
                  ))}
                  
                  {/* Afternoon/Evening Times (PM) */}
                  <View style={styles.timeSectionHeader}>
                    <Text style={styles.timeSectionHeaderText}>Afternoon/Evening (PM)</Text>
                  </View>
                  {getGroupedTimes().pmTimes.map((time) => (
                    <AnimatedPressable
                      key={`start-${time}`}
                      style={[styles.timeOption, startTime === time && styles.selectedTimeOption]}
                      onPress={() => setStartTime(time)}
                    >
                      <Text style={[styles.timeOptionText, startTime === time && styles.selectedTimeOptionText]}>
                        {time}
                      </Text>
                    </AnimatedPressable>
                  ))}
                </ScrollView>
              </View>
              
              <View style={styles.timeSection}>
                <Text style={styles.timeLabel}>End Time</Text>
                <ScrollView style={styles.timeScroll} showsVerticalScrollIndicator={false}>
                  {/* Morning Times (AM) */}
                  <View style={styles.timeSectionHeader}>
                    <Text style={styles.timeSectionHeaderText}>Morning (AM)</Text>
                  </View>
                  {getGroupedTimes().amTimes.map((time) => (
                    <AnimatedPressable
                      key={`end-${time}`}
                      style={[styles.timeOption, endTime === time && styles.selectedTimeOption]}
                      onPress={() => setEndTime(time)}
                    >
                      <Text style={[styles.timeOptionText, endTime === time && styles.selectedTimeOptionText]}>
                        {time}
                      </Text>
                    </AnimatedPressable>
                  ))}
                  
                  {/* Afternoon/Evening Times (PM) */}
                  <View style={styles.timeSectionHeader}>
                    <Text style={styles.timeSectionHeaderText}>Afternoon/Evening (PM)</Text>
                  </View>
                  {getGroupedTimes().pmTimes.map((time) => (
                    <AnimatedPressable
                      key={`end-${time}`}
                      style={[styles.timeOption, endTime === time && styles.selectedTimeOption]}
                      onPress={() => setEndTime(time)}
                    >
                      <Text style={[styles.timeOptionText, endTime === time && styles.selectedTimeOptionText]}>
                        {time}
                      </Text>
                    </AnimatedPressable>
                  ))}
                </ScrollView>
              </View>
            </View>

            <View style={styles.modalActions}>
              <AnimatedPressable
                style={styles.modalCancelButton}
                onPress={() => setShowTimeModal(false)}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </AnimatedPressable>
              <AnimatedPressable
                style={styles.modalConfirmButton}
                onPress={handleTimeConfirm}
              >
                <Text style={styles.modalConfirmText}>Confirm</Text>
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Shift Dropdown Modal */}
      <Modal
        visible={showShiftModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowShiftModal(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setShowShiftModal(false)}>
          <Pressable style={styles.dropdownContent} onPress={() => {}} accessible={false}>
            <Text style={styles.modalTitle}>Select Shift</Text>
            {shiftOptions.map((option) => (
              <AnimatedPressable
                key={option}
                style={[styles.dropdownOption, schoolForm.shift === option && styles.selectedDropdownOption]}
                onPress={() => handleShiftSelect(option)}
              >
                <Text style={[styles.dropdownOptionText, schoolForm.shift === option && styles.selectedDropdownOptionText]}>
                  {option}
                </Text>
                {schoolForm.shift === option && (
                  <Ionicons name="checkmark" size={20} color={colors.textPrimary} />
                )}
              </AnimatedPressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {/* School Dropdown Modal */}
      <Modal
        visible={showSchoolDropdown}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowSchoolDropdown(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setShowSchoolDropdown(false)}>
          <Pressable style={styles.dropdownContent} onPress={() => {}} accessible={false}>
            <Text style={styles.modalTitle}>Select School</Text>
            <ScrollView>
            {availableSchools.map((school) => (
              <AnimatedPressable
                key={school.id}
                style={[styles.dropdownOption, studentForm.schoolId === school.id && styles.selectedDropdownOption]}
                onPress={() => handleSchoolSelect(school)}
              >
                <View style={styles.dropdownOptionContent}>
                  <Text style={[styles.dropdownOptionText, studentForm.schoolId === school.id && styles.selectedDropdownOptionText]}>
                    {school.schoolName}
                  </Text>
                  <Text style={[styles.dropdownOptionSubText, studentForm.schoolId === school.id && styles.selectedDropdownOptionText]}>
                    {school.shift}
                  </Text>
                </View>
                {studentForm.schoolId === school.id && (
                  <Ionicons name="checkmark" size={20} color={colors.textPrimary} />
                )}
              </AnimatedPressable>
            ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Payment Mode Dropdown Modal */}
      <Modal
        visible={showPaymentModeDropdown}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowPaymentModeDropdown(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setShowPaymentModeDropdown(false)}>
          <Pressable style={styles.dropdownContent} onPress={() => {}} accessible={false}>
            <Text style={styles.modalTitle}>Select Payment Mode</Text>
            {paymentModeOptions.map((mode) => (
              <AnimatedPressable
                key={mode}
                style={[styles.dropdownOption, studentForm.paymentMode === mode && styles.selectedDropdownOption]}
                onPress={() => handlePaymentModeSelect(mode)}
              >
                <Text style={[styles.dropdownOptionText, studentForm.paymentMode === mode && styles.selectedDropdownOptionText]}>
                  {mode}
                </Text>
                {studentForm.paymentMode === mode && (
                  <Ionicons name="checkmark" size={20} color={colors.textPrimary} />
                )}
              </AnimatedPressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Payment Period Dropdown Modal */}
      <Modal
        visible={showPaymentPeriodDropdown}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowPaymentPeriodDropdown(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setShowPaymentPeriodDropdown(false)}>
          <Pressable style={styles.dropdownContent} onPress={() => {}} accessible={false}>
            <Text style={styles.modalTitle}>Select Payment Period</Text>
            {paymentPeriodOptions.map((period) => (
              <AnimatedPressable
                key={period}
                style={[styles.dropdownOption, studentForm.paymentPeriod === period && styles.selectedDropdownOption]}
                onPress={() => handlePaymentPeriodSelect(period)}
              >
                <Text style={[styles.dropdownOptionText, studentForm.paymentPeriod === period && styles.selectedDropdownOptionText]}>
                  {period}
                </Text>
                {studentForm.paymentPeriod === period && (
                  <Ionicons name="checkmark" size={20} color={colors.textPrimary} />
                )}
              </AnimatedPressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Bottom Navigation */}
      <BottomNavigation 
        activeTab={activeTab}
        onTabPress={handleTabPress}
      />
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 50,
    paddingBottom: 20,
    paddingHorizontal: 20,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  placeholder: {
    width: 40,
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 100,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: colors.textPrimary,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: colors.textSecondary,
    marginBottom: 30,
  },
  optionCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  disabledCard: {
    backgroundColor: colors.surfaceAlt,
    opacity: 0.7,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
  },
  cardContent: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  cardDescription: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  disabledText: {
    color: colors.textTertiary,
  },
  lockContainer: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.warningSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    marginTop: 12,
  },
  warningText: {
    fontSize: 12,
    color: colors.danger,
    marginLeft: 6,
    fontWeight: '500',
  },
  statusContainer: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 16,
    marginTop: 24,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  statusTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.textPrimary,
    marginLeft: 8,
  },
  statusDescription: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  loadingContainer: {
    padding: 20,
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  // New vs Existing Student toggle
  modeToggleRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  modeToggle: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
  },
  modeToggleActive: {
    backgroundColor: colors.primary,
  },
  modeToggleText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  modeToggleTextActive: {
    color: colors.onPrimary,
  },
  helperText: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
    marginTop: 8,
  },
  // Form Styles
  formContainer: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  inputGroup: {
    marginBottom: 20,
  },
  inputLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: 8,
  },
  textInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
  },
  inputWithButtonContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inputWithButton: {
    flex: 1,
  },
  importButton: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    padding: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  textArea: {
    height: 80,
    textAlignVertical: 'top',
  },
  formActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  submitButton: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
  },
  submitButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  disabledButton: {
    backgroundColor: colors.textTertiary,
  },
  // Selector Styles
  selectorInput: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceAlt,
    padding: 15,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 16,
  },
  selectorText: {
    fontSize: 16,
    color: colors.textPrimary,
    fontWeight: '500',
  },
  placeholderText: {
    fontSize: 16,
    color: colors.textTertiary,
  },
  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 24,
    width: '90%',
    maxHeight: '80%',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: 20,
  },
  // Time Picker Styles
  timePickerContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  timeSection: {
    flex: 1,
    marginHorizontal: 8,
  },
  timeLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: 12,
  },
  timeScroll: {
    maxHeight: 200,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 12,
    padding: 8,
  },
  timeOption: {
    padding: 12,
    borderRadius: 8,
    marginBottom: 4,
    backgroundColor: 'transparent',
  },
  selectedTimeOption: {
    backgroundColor: colors.primary,
  },
  timeOptionText: {
    fontSize: 16,
    color: colors.textPrimary,
    textAlign: 'center',
    fontWeight: '500',
  },
  selectedTimeOptionText: {
    color: colors.onPrimary,
    fontWeight: '600',
  },
  // Time Section Headers
  timeSectionHeader: {
    backgroundColor: colors.primarySoft,
    padding: 8,
    borderRadius: 6,
    marginVertical: 8,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
  },
  timeSectionHeaderText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
    textAlign: 'center',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  // Modal Actions
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 20,
  },
  modalCancelButton: {
    flex: 1,
    backgroundColor: colors.textTertiary,
    padding: 14,
    borderRadius: 12,
    marginRight: 8,
  },
  modalConfirmButton: {
    flex: 1,
    backgroundColor: colors.primary,
    padding: 14,
    borderRadius: 12,
    marginLeft: 8,
  },
  modalCancelText: {
    color: colors.onPrimary,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  modalConfirmText: {
    color: colors.onPrimary,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  // Dropdown Styles
  dropdownContent: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 20,
    width: '80%',
    maxHeight: '60%',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  dropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    backgroundColor: colors.surfaceAlt,
  },
  selectedDropdownOption: {
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  dropdownOptionContent: {
    flex: 1,
  },
  dropdownOptionText: {
    fontSize: 16,
    color: colors.textPrimary,
    fontWeight: '500',
  },
  dropdownOptionSubText: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 4,
  },
  selectedDropdownOptionText: {
    color: colors.textPrimary,
    fontWeight: '600',
  },
  // List View Styles
  listViewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  backButton2: {
    padding: 8,
  },
  addNewButton: {
    flexDirection: 'row',
    backgroundColor: colors.primary,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    gap: 10,
  },
  addNewButtonText: {
    color: colors.onPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  schoolCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    marginBottom: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  schoolCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    backgroundColor: colors.surfaceAlt,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  schoolInfo: {
    flex: 1,
  },
  schoolName: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  schoolShift: {
    fontSize: 14,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  schoolStats: {
    alignItems: 'flex-end',
    gap: 8,
  },
  studentCount: {
    fontSize: 14,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  schoolDetails: {
    padding: 16,
    backgroundColor: colors.surface,
  },
  detailRow: {
    marginBottom: 12,
  },
  detailLabel: {
    fontSize: 13,
    color: colors.textSecondary,
    fontWeight: '600',
    marginBottom: 4,
  },
  detailValue: {
    fontSize: 14,
    color: colors.textPrimary,
    fontWeight: '500',
  },
  studentsSection: {
    marginTop: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  schoolActions: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  schoolActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  schoolActionText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  addStudentBtn: {
    padding: 8,
    backgroundColor: colors.border,
    borderRadius: 8,
  },
  studentItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    borderRadius: 8,
    marginBottom: 4,
  },
  studentAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  studentAvatarText: {
    color: colors.onPrimary,
    fontWeight: '700',
    fontSize: 16,
  },
  studentDetails: {
    flex: 1,
  },
  studentName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: 2,
  },
  studentPhone: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  studentPayment: {
    backgroundColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 6,
  },
  paymentMode: {
    fontSize: 12,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  emptyStateText: {
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: 12,
    marginBottom: 16,
  },
  emptyStateButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  emptyStateButtonText: {
    color: colors.onPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  emptyListContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  emptyListText: {
    fontSize: 16,
    color: colors.textSecondary,
    marginTop: 16,
    marginBottom: 24,
  },
  emptyListButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  emptyListButtonText: {
    color: colors.onPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
});

export default CreateScreen;