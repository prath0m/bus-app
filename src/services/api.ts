import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';

// API Configuration
// By default the app talks to the Express server running on your computer
// (see backend/), so the phone must be on the same Wi-Fi network and
// backend/server.js must be running. The computer's LAN IP is taken from the
// Expo dev server's address so it follows Wi-Fi changes automatically.
//
// For a hosted backend or a release build, set EXPO_PUBLIC_API_URL (e.g. in a
// .env file at the project root): EXPO_PUBLIC_API_URL=https://api.example.com/api
// EXPO_PUBLIC_API_PORT changes the port used for the local server (default 3001,
// which must match PORT in backend/.env). FALLBACK_HOST is only used when the
// dev server address isn't available (e.g. tunnel mode) — update it with
// `ipconfig getifaddr en0` if needed.
const FALLBACK_HOST = '192.168.224.215';
const API_PORT = process.env.EXPO_PUBLIC_API_PORT || '3001';
const devServerHost = Constants.expoConfig?.hostUri?.split(':')[0];
const API_HOST = devServerHost && /^\d+\.\d+\.\d+\.\d+$/.test(devServerHost) ? devServerHost : FALLBACK_HOST;
export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL || `http://${API_HOST}:${API_PORT}/api`).replace(/\/+$/, '');

// Without a timeout, a request to an unreachable server hangs until the OS
// gives up (often a minute or more), which stalls app startup.
const REQUEST_TIMEOUT_MS = 10000;

// API Response Interface
interface ApiResponse<T> {
  success: boolean;
  message: string;
  data?: T;
  details?: string[];
}

// User Interfaces
export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber: string;
  busRoute?: string;
  role: 'owner' | 'parent' | 'admin';
  homeLocation?: HomeLocation;
  lastLogin?: string;
  createdAt: string;
}

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface HomeLocation extends LatLng {
  address?: string;
  updatedAt?: string;
}

export interface SignupData {
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber: string;
  password: string;
  confirmPassword: string;
  busRoute?: string;
}

export interface LoginData {
  email: string;
  password: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

// School Interfaces
export interface School {
  id: string;
  schoolName: string;
  schoolAddress: string;
  timing: string;
  shift: 'Morning' | 'Afternoon' | 'Evening' | 'Full Day';
  formattedTiming?: string;
  studentCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSchoolData {
  schoolName: string;
  schoolAddress: string;
  timing: string;
  shift: string;
  /** Ignored by the server (it uses the logged-in owner); kept for older callers */
  userId?: string;
}

export interface SchoolResponse {
  school: School;
}

export interface SchoolsResponse {
  count: number;
  schools: School[];
}

export interface CheckSchoolsResponse {
  hasSchools: boolean;
  schoolCount: number;
}

// Student Interfaces
export type PaymentMode = 'Cash' | 'Online';
export type PaymentPeriod = 'Monthly' | 'Quarterly' | 'Half Yearly' | 'Yearly' | 'Custom';

export interface Student {
  id: string;
  name: string;
  dateOfJoining: string;
  formattedJoiningDate?: string;
  school: Pick<School, 'id' | 'schoolName' | 'schoolAddress' | 'timing' | 'shift'> | null;
  contactNumber: string;
  paymentMode: PaymentMode;
  paymentPeriod: PaymentPeriod;
  totalYearlyPayment: number;
  paymentAmount?: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateStudentData {
  name: string;
  dateOfJoining?: string;
  schoolId: string;
  contactNumber: string;
  paymentMode: string;
  paymentPeriod: string;
  totalYearlyPayment: number;
  /** Ignored by the server (it uses the logged-in owner); kept for older callers */
  userId?: string;
}

export interface StudentResponse {
  student: Student;
}

export interface StudentsResponse {
  count: number;
  students: Student[];
}

export interface CheckStudentsResponse {
  hasStudents: boolean;
  studentCount: number;
}

// Payment Interfaces
export type PaymentStatus = 'Paid' | 'Due' | 'Overdue';

export interface Payment {
  id: string;
  studentId: string;
  student?: {
    id: string;
    name: string;
    contactNumber: string;
    paymentMode?: PaymentMode;
    school?: { id: string; schoolName: string };
  };
  year: number;
  month: number;
  monthName: string;
  amountDue: number;
  amountPaid: number;
  status: PaymentStatus;
  dueDate: string;
  paidDate?: string;
  paymentMode?: 'Cash' | 'Online';
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentDashboard {
  year: number;
  month: number;
  monthName: string;
  totalStudents: number;
  paidCount: number;
  dueCount: number;
  overdueCount: number;
  totalCollected: number;
  totalPending: number;
  students: Payment[];
}

export interface MarkPaidData {
  /** Amount received now, added to what's already paid. Omit to pay off the rest. */
  amount?: number;
  paymentMode?: PaymentMode;
  paidDate?: string;
  notes?: string;
}

export interface TrendMonth {
  year: number;
  month: number;
  monthName: string;
  billed: number;
  collected: number;
}

// Parent / Map Interfaces
export interface ParentChild {
  id: string;
  name: string;
  dateOfJoining: string;
  paymentPeriod: Student['paymentPeriod'];
  paymentAmount: number;
  school: { id: string; schoolName: string; schoolAddress: string; timing: string; shift: string } | null;
  owner: { id: string; name: string; mobileNumber: string } | null;
  currentPayment: Payment | null;
  /** Set when nothing is billed this month: the next bill on their schedule */
  nextPayment: { year: number; month: number; amount: number } | null;
  outstanding: number;
}

export interface BusLocation extends LatLng {
  heading?: number;
  speed?: number;
  isLive: boolean;
  updatedAt: string;
}

export interface BusInfo {
  owner: { id: string; name: string; mobileNumber: string };
  location: BusLocation | null;
}

export interface ParentHome extends HomeLocation {
  parentId: string;
  parentName: string;
  mobileNumber: string;
  students: { id: string; name: string; schoolName?: string }[];
}

export interface StudentWithoutHome {
  id: string;
  name: string;
  contactNumber: string;
  parentRegistered: boolean;
}

// Storage helpers for token management
const TOKEN_KEY = 'auth_token';

export const setAuthToken = async (token: string): Promise<void> => {
  try {
    await AsyncStorage.setItem(TOKEN_KEY, token);
  } catch (error) {
    console.error('Error storing auth token:', error);
  }
};

export const getAuthToken = async (): Promise<string | null> => {
  try {
    return await AsyncStorage.getItem(TOKEN_KEY);
  } catch (error) {
    console.error('Error retrieving auth token:', error);
    return null;
  }
};

export const removeAuthToken = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch (error) {
    console.error('Error removing auth token:', error);
  }
};

// Called when a logged-in request comes back 401 (token expired or the
// account was deactivated), so the app can return to the login screen
// instead of showing broken, empty screens.
let unauthorizedHandler: (() => void) | null = null;
export const setUnauthorizedHandler = (handler: (() => void) | null) => {
  unauthorizedHandler = handler;
};

export class ApiError extends Error {
  status: number;
  details: string[];
  constructor(message: string, status: number, details: string[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

// Server errors carry string details; older responses sent objects
const formatDetails = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((d) => (typeof d === 'string' ? d : d && typeof d === 'object' ? (d as any).msg || (d as any).message : ''))
    .filter(Boolean);
};

// HTTP helper function
const apiRequest = async <T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> => {
  const token = await getAuthToken();
  const url = `${API_BASE_URL}${endpoint}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      // Merge after spreading options, so passing headers can't drop the token
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers as Record<string, string> | undefined),
      },
      signal: options.signal ?? controller.signal,
    });
  } catch (error) {
    throw new ApiError(
      controller.signal.aborted
        ? `Could not reach the server at ${API_BASE_URL}. Make sure the backend is running and you're on the same Wi-Fi.`
        : 'Network error. Please check your internet connection and try again.',
      0
    );
  } finally {
    clearTimeout(timeoutId);
  }

  // A proxy or a crashed server can answer with HTML; don't fail with a JSON
  // parse error the user can't make sense of
  const text = await response.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: response.ok ? 'Unexpected response from the server' : `Server error (${response.status})` };
  }

  if (!response.ok) {
    const isAuthAttempt = endpoint.startsWith('/auth/login') || endpoint.startsWith('/auth/signup');
    if (response.status === 401 && token && !isAuthAttempt) {
      await removeAuthToken();
      unauthorizedHandler?.();
    }
    const details = formatDetails(data.details ?? data.errors);
    const message = data.message || data.error || 'Something went wrong';
    throw new ApiError(
      details.length > 0 && !details.includes(message) ? `${message}: ${details.join(', ')}` : message,
      response.status,
      details
    );
  }

  return data;
};

// Auth API functions
export const authAPI = {
  // Sign up new user
  signup: async (userData: SignupData): Promise<AuthResponse> => {
    const response = await apiRequest<AuthResponse>('/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        firstName: userData.firstName,
        lastName: userData.lastName,
        email: userData.email,
        mobileNumber: userData.mobileNumber,
        password: userData.password,
        busRoute: userData.busRoute,
      }),
    });

    if (response.success && response.data) {
      // Store token automatically
      await setAuthToken(response.data.token);
      return response.data;
    }

    throw new Error(response.message || 'Signup failed');
  },

  // Login user
  login: async (credentials: LoginData): Promise<AuthResponse> => {
    const response = await apiRequest<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });

    if (response.success && response.data) {
      // Store token automatically
      await setAuthToken(response.data.token);
      return response.data;
    }

    throw new Error(response.message || 'Login failed');
  },

  // Verify token
  verifyToken: async (): Promise<User> => {
    // Skip the network round-trip entirely when nobody is logged in
    if (!(await getAuthToken())) {
      throw new Error('Not logged in');
    }

    const response = await apiRequest<{ user: User }>('/auth/verify', {
      method: 'POST',
    });

    if (response.success && response.data) {
      return response.data.user;
    }

    throw new Error(response.message || 'Token verification failed');
  },

  // Logout user
  logout: async (): Promise<void> => {
    await removeAuthToken();
  },
};

// User API functions
export const userAPI = {
  // Get user profile
  getProfile: async (): Promise<User> => {
    const response = await apiRequest<{ user: User }>('/users/profile');

    if (response.success && response.data) {
      return response.data.user;
    }

    throw new Error(response.message || 'Failed to get profile');
  },

  // Update user profile
  updateProfile: async (userData: Partial<Pick<User, 'firstName' | 'lastName' | 'email' | 'mobileNumber' | 'busRoute'>>): Promise<User> => {
    const response = await apiRequest<{ user: User }>('/users/profile', {
      method: 'PUT',
      body: JSON.stringify(userData),
    });

    if (response.success && response.data) {
      return response.data.user;
    }

    throw new Error(response.message || 'Failed to update profile');
  },

  // Change password (needs the current one)
  changePassword: async (currentPassword: string, newPassword: string): Promise<void> => {
    await apiRequest('/users/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },
};

// School API functions
export const schoolAPI = {
  // Create a new school
  createSchool: async (schoolData: CreateSchoolData): Promise<School> => {
    const response = await apiRequest<{school: School}>('/schools/create', {
      method: 'POST',
      body: JSON.stringify(schoolData),
    });

    if (response.success && response.data) {
      return response.data.school;
    }

    throw new Error(response.message || 'Failed to create school');
  },

  // Get all schools for a user
  getUserSchools: async (userId: string): Promise<School[]> => {
    const response = await apiRequest<{count: number, schools: School[]}>(`/schools/user/${userId}`);

    if (response.success && response.data) {
      return response.data.schools;
    }

    throw new Error(response.message || 'Failed to fetch schools');
  },

  // Get a specific school by ID
  getSchool: async (schoolId: string): Promise<School> => {
    const response = await apiRequest<{school: School}>(`/schools/${schoolId}`);

    if (response.success && response.data) {
      return response.data.school;
    }

    throw new Error(response.message || 'Failed to fetch school');
  },

  // Update a school
  updateSchool: async (schoolId: string, schoolData: Partial<CreateSchoolData>): Promise<School> => {
    const response = await apiRequest<{school: School}>(`/schools/${schoolId}`, {
      method: 'PUT',
      body: JSON.stringify(schoolData),
    });

    if (response.success && response.data) {
      return response.data.school;
    }

    throw new Error(response.message || 'Failed to update school');
  },

  // Delete a school
  deleteSchool: async (schoolId: string): Promise<void> => {
    const response = await apiRequest(`/schools/${schoolId}`, {
      method: 'DELETE',
    });

    if (!response.success) {
      throw new Error(response.message || 'Failed to delete school');
    }
  },

  // Check if user has any schools
  checkUserSchools: async (userId: string): Promise<CheckSchoolsResponse> => {
    const response = await apiRequest<CheckSchoolsResponse>(`/schools/check/${userId}`);

    if (response.success && response.data) {
      return response.data;
    }

    throw new Error(response.message || 'Failed to check schools');
  },
};

// Student API functions
export const studentAPI = {
  // Create a new student
  createStudent: async (studentData: CreateStudentData): Promise<Student> => {
    const response = await apiRequest<{student: Student}>('/students/create', {
      method: 'POST',
      body: JSON.stringify(studentData),
    });

    if (response.success && response.data) {
      return response.data.student;
    }

    throw new Error(response.message || 'Failed to create student');
  },

  // Get all students for a user
  getUserStudents: async (userId: string): Promise<Student[]> => {
    const response = await apiRequest<{count: number, students: Student[]}>(`/students/user/${userId}`);

    if (response.success && response.data) {
      return response.data.students;
    }

    throw new Error(response.message || 'Failed to fetch students');
  },

  // Get students by school
  getSchoolStudents: async (schoolId: string): Promise<Student[]> => {
    const response = await apiRequest<{count: number, students: Student[]}>(`/students/school/${schoolId}`);

    if (response.success && response.data) {
      return response.data.students;
    }

    throw new Error(response.message || 'Failed to fetch school students');
  },

  // Get a specific student by ID
  getStudent: async (studentId: string): Promise<Student> => {
    const response = await apiRequest<{student: Student}>(`/students/${studentId}`);

    if (response.success && response.data) {
      return response.data.student;
    }

    throw new Error(response.message || 'Failed to fetch student');
  },

  // Update a student
  updateStudent: async (studentId: string, studentData: Partial<Omit<CreateStudentData, 'userId'>>): Promise<Student> => {
    const response = await apiRequest<{student: Student}>(`/students/${studentId}`, {
      method: 'PUT',
      body: JSON.stringify(studentData),
    });

    if (response.success && response.data) {
      return response.data.student;
    }

    throw new Error(response.message || 'Failed to update student');
  },

  // Delete a student (soft delete)
  deleteStudent: async (studentId: string): Promise<void> => {
    const response = await apiRequest(`/students/${studentId}`, {
      method: 'DELETE',
    });

    if (!response.success) {
      throw new Error(response.message || 'Failed to delete student');
    }
  },

  // Check if user has any students
  checkUserStudents: async (userId: string): Promise<CheckStudentsResponse> => {
    const response = await apiRequest<CheckStudentsResponse>(`/students/check/${userId}`);

    if (response.success && response.data) {
      return response.data;
    }

    throw new Error(response.message || 'Failed to check user students');
  },
};

// Payment API functions
export const paymentAPI = {
  // Get the payment dashboard summary for a given month (defaults to current month)
  getDashboard: async (userId: string, year?: number, month?: number): Promise<PaymentDashboard> => {
    const query = year && month ? `?year=${year}&month=${month}` : '';
    const response = await apiRequest<PaymentDashboard>(`/payments/dashboard/${userId}${query}`);

    if (response.success && response.data) {
      return response.data;
    }

    throw new Error(response.message || 'Failed to fetch payment dashboard');
  },

  // Get the most recently paid payments across all students (recent activity feed)
  getRecent: async (userId: string, limit = 5): Promise<Payment[]> => {
    const response = await apiRequest<{ payments: Payment[] }>(`/payments/recent/${userId}?limit=${limit}`);

    if (response.success && response.data) {
      return response.data.payments;
    }

    throw new Error(response.message || 'Failed to fetch recent payments');
  },

  // Get the full monthly payment ledger for a student
  getStudentHistory: async (studentId: string): Promise<Payment[]> => {
    const response = await apiRequest<{ count: number; payments: Payment[] }>(`/payments/student/${studentId}`);

    if (response.success && response.data) {
      return response.data.payments;
    }

    throw new Error(response.message || 'Failed to fetch payment history');
  },

  // Record a payment for one month: `amount` for a partial payment, or
  // nothing to pay off whatever is still owed
  markPaid: async (paymentId: string, data: MarkPaidData = {}): Promise<Payment> => {
    const response = await apiRequest<{ payment: Payment }>(`/payments/${paymentId}/mark-paid`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });

    if (response.success && response.data) {
      return response.data.payment;
    }

    throw new Error(response.message || 'Failed to mark payment as paid');
  },

  // Undo a payment recorded by mistake
  markUnpaid: async (paymentId: string): Promise<Payment> => {
    const response = await apiRequest<{ payment: Payment }>(`/payments/${paymentId}/mark-unpaid`, {
      method: 'PUT',
    });

    if (response.success && response.data) {
      return response.data.payment;
    }

    throw new Error(response.message || 'Failed to undo payment');
  },

  // Billed vs collected for each of the last `months` months
  getTrend: async (userId: string, months = 6): Promise<TrendMonth[]> => {
    const response = await apiRequest<{ months: TrendMonth[] }>(`/payments/trend/${userId}?months=${months}`);

    if (response.success && response.data) {
      return response.data.months;
    }

    throw new Error(response.message || 'Failed to fetch collection trend');
  },

  // Mark several months as paid at once (advance / lump-sum payments)
  bulkMarkPaid: async (paymentIds: string[], data: MarkPaidData = {}): Promise<number> => {
    const response = await apiRequest<{ updatedCount: number }>('/payments/bulk-mark-paid', {
      method: 'POST',
      body: JSON.stringify({ paymentIds, ...data }),
    });

    if (response.success && response.data) {
      return response.data.updatedCount;
    }

    throw new Error(response.message || 'Failed to mark payments as paid');
  },

  // Create (or update) a run of monthly payment rows for a student, splitting
  // one total amount evenly across them — for a custom enrollment period
  // (e.g. joining mid-year for just a few months).
  createTerm: async (data: {
    studentId: string;
    startYear: number;
    startMonth: number;
    durationMonths: number;
    totalAmount: number;
  }): Promise<number> => {
    const response = await apiRequest<{ count: number }>('/payments/create-term', {
      method: 'POST',
      body: JSON.stringify(data),
    });

    if (response.success && response.data) {
      return response.data.count;
    }

    throw new Error(response.message || 'Failed to create payment term');
  },
};

// Parent API functions (parent role only)
export const parentAPI = {
  getChildren: async (): Promise<{ children: ParentChild[]; homeLocation: HomeLocation | null }> => {
    const response = await apiRequest<{ children: ParentChild[]; homeLocation: HomeLocation | null }>('/parent/children');

    if (response.success && response.data) {
      return response.data;
    }

    throw new Error(response.message || 'Failed to fetch children');
  },

  getChildPayments: async (studentId: string): Promise<Payment[]> => {
    const response = await apiRequest<{ payments: Payment[] }>(`/parent/children/${studentId}/payments`);

    if (response.success && response.data) {
      return response.data.payments;
    }

    throw new Error(response.message || 'Failed to fetch payment history');
  },

  getBusLocations: async (): Promise<BusInfo[]> => {
    const response = await apiRequest<{ buses: BusInfo[] }>('/parent/bus-locations');

    if (response.success && response.data) {
      return response.data.buses;
    }

    throw new Error(response.message || 'Failed to fetch bus location');
  },

  setHomeLocation: async (location: HomeLocation): Promise<HomeLocation> => {
    const response = await apiRequest<{ homeLocation: HomeLocation }>('/parent/home-location', {
      method: 'PUT',
      body: JSON.stringify(location),
    });

    if (response.success && response.data) {
      return response.data.homeLocation;
    }

    throw new Error(response.message || 'Failed to save home location');
  },
};

// Live location API functions (owner role only)
export const locationAPI = {
  updateBusLocation: async (location: LatLng & { heading?: number | null; speed?: number | null }): Promise<void> => {
    await apiRequest('/location/bus', {
      method: 'PUT',
      body: JSON.stringify(location),
    });
  },

  stopSharing: async (): Promise<void> => {
    await apiRequest('/location/bus/stop', { method: 'POST' });
  },

  getBusLocation: async (): Promise<BusLocation | null> => {
    const response = await apiRequest<{ location: BusLocation | null }>('/location/bus');
    return response.data?.location ?? null;
  },

  getParentHomes: async (): Promise<{ homes: ParentHome[]; missing: StudentWithoutHome[] }> => {
    const response = await apiRequest<{ homes: ParentHome[]; missing: StudentWithoutHome[] }>('/location/homes');

    if (response.success && response.data) {
      return response.data;
    }

    throw new Error(response.message || 'Failed to fetch home locations');
  },
};

export default {
  authAPI,
  userAPI,
  schoolAPI,
  studentAPI,
  paymentAPI,
  parentAPI,
  locationAPI,
};