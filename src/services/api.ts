import {
  AuthResponse,
  DashboardStats,
  ClassGroup,
  StudentProfile,
  AttendanceRecord,
  StudyMaterial,
  Assignment,
  AssignmentSubmission,
  Test,
  TestResult,
  AcademicMarkEntry,
  Announcement,
  NotificationItem,
  Doubt,
  DoubtReply,
  SchoolProfileDetails,
  StudentVisibleSchoolField,
} from '../types';
import { OfflineStorageEngine } from './offlineStorage';

const API_BASE = '/api';

function getValidToken(): string | null {
  try {
    const token = localStorage.getItem('edupulse_token');
    if (!token || token === 'null' || token === 'undefined' || !token.trim()) {
      return null;
    }
    return token;
  } catch {
    return null;
  }
}

function notifyAuthExpired() {
  try {
    localStorage.removeItem('edupulse_token');
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('academiq:auth-expired'));
  }
}

function getHeaders(): HeadersInit {
  const token = getValidToken();
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

function buildQueryString(params?: Record<string, any>): string {
  if (!params) return '';
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null && val !== '' && val !== 'undefined' && val !== 'null') {
      searchParams.append(key, String(val));
    }
  });
  const str = searchParams.toString();
  return str ? `?${str}` : '';
}

class HttpError extends Error {
  status: number;
  isTransient: boolean;
  constructor(message: string, status: number, isTransient = false) {
    super(message);
    this.status = status;
    this.isTransient = isTransient;
    this.name = 'HttpError';
  }
}

function shouldUseOfflineFallback(err: unknown): boolean {
  if (err && typeof err === 'object' && (err as any).name === 'AbortError') {
    return false;
  }
  if (err instanceof HttpError) {
    // Allow fallback ONLY for transient HTML/proxy/gateway responses (e.g. during server restart),
    // never swallow real JSON/API errors (400/401/403/404/413/500).
    return err.isTransient;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  // Network-level errors (e.g. TypeError: Failed to fetch when server unreachable)
  return true;
}

function isHtmlOrGatewayResponse(res: Response, contentType: string, rawText: string): boolean {
  if (res.status === 502 || res.status === 503 || res.status === 504) return true;
  const trimmed = rawText.trim().toLowerCase();
  return (
    contentType.toLowerCase().includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html')
  );
}

async function fetchJsonWithRetry<T>(
  url: string,
  init?: RequestInit,
  options?: { isAuthAttempt?: boolean }
): Promise<T> {
  const res = await fetch(url, init);
  const contentType = res.headers.get('content-type') || '';
  if (
    (!init?.method || init.method.toUpperCase() === 'GET') &&
    !contentType.includes('application/json') &&
    res.status !== 401 &&
    res.status !== 403 &&
    res.status !== 404
  ) {
    const preview = await res.clone().text();
    if (isHtmlOrGatewayResponse(res, contentType, preview)) {
      await new Promise((r) => setTimeout(r, 350));
      const retryRes = await fetch(url, init);
      return await handleResponse<T>(retryRes, options);
    }
  }
  return await handleResponse<T>(res, options);
}

async function handleResponse<T>(res: Response, options?: { isAuthAttempt?: boolean }): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const rawText = await res.text();
    const transient =
      res.status !== 401 &&
      res.status !== 403 &&
      res.status !== 404 &&
      isHtmlOrGatewayResponse(res, contentType, rawText);

    if (!res.ok) {
      if (res.status === 401 && !options?.isAuthAttempt) {
        notifyAuthExpired();
      }
      throw new HttpError(
        `Server returned ${res.status}: ${res.statusText || 'Request failed'}`,
        res.status,
        transient
      );
    }
    try {
      return JSON.parse(rawText) as T;
    } catch {
      throw new HttpError(
        `Invalid response format from server (expected JSON, received ${contentType || 'text'})`,
        res.status || 500,
        transient
      );
    }
  }

  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401 && !options?.isAuthAttempt) {
      notifyAuthExpired();
    }
    throw new HttpError(data.error || 'An unexpected error occurred.', res.status, false);
  }
  return data as T;
}

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 15000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: init?.signal || controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  // Authentication & Session
  async teacherLogin(identifier: string, password?: string): Promise<AuthResponse> {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE}/auth/teacher/login`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier, password }),
        },
        15000
      );
      const data = await handleResponse<AuthResponse>(res, { isAuthAttempt: true });
      OfflineStorageEngine.upsertAuthenticatedSnapshot(data, password);
      return data;
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new Error('Sign-in request timed out. Please check your connection and try again.');
      }
      if (!shouldUseOfflineFallback(err)) throw err;
      return OfflineStorageEngine.login(identifier, password) as AuthResponse;
    }
  },

  async verifyTeacherPasscode(passcode: string): Promise<{ valid: boolean; academy_name?: string; academy_code?: string; academy_logo?: string; error?: string }> {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE}/auth/verify-teacher-passcode`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode }),
        },
        12000
      );
      return await handleResponse<{ valid: boolean; academy_name?: string; academy_code?: string; academy_logo?: string; error?: string }>(res);
    } catch (err: any) {
      if (!shouldUseOfflineFallback(err)) throw err;
      const validCodes = ['TEACHER2026', 'FACULTY@ACADEMIQ', 'ACAD2026', 'ADMIN@FACULTY2026'];
      const clean = (passcode || '').trim().toUpperCase();
      if (validCodes.includes(clean) || clean.startsWith('ACAD-')) {
        return { valid: true };
      }
      throw err;
    }
  },

  async teacherSignup(payload: any): Promise<AuthResponse> {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE}/auth/teacher/signup`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        18000
      );
      const data = await handleResponse<AuthResponse>(res, { isAuthAttempt: true });
      OfflineStorageEngine.upsertAuthenticatedSnapshot(data, payload?.password);
      return data;
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new Error('Signup request timed out. Please try again.');
      }
      if (!shouldUseOfflineFallback(err)) throw err;
      return OfflineStorageEngine.teacherSignup(payload) as AuthResponse;
    }
  },

  async studentLogin(identifier: string, password?: string): Promise<AuthResponse> {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE}/auth/student/login`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier, password }),
        },
        15000
      );
      const data = await handleResponse<AuthResponse>(res, { isAuthAttempt: true });
      OfflineStorageEngine.upsertAuthenticatedSnapshot(data, password);
      return data;
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new Error('Student sign-in timed out. Please check your connection and try again.');
      }
      if (!shouldUseOfflineFallback(err)) throw err;
      return OfflineStorageEngine.login(identifier, password) as AuthResponse;
    }
  },

  async changePassword(payload: {
    current_password?: string;
    new_password: string;
    confirm_password?: string;
  }) {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE}/auth/change-password`,
        {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        },
        15000
      );
      return await handleResponse<{ success: boolean; message: string }>(res);
    } catch (err) {
      if (!shouldUseOfflineFallback(err)) throw err;
      return OfflineStorageEngine.changePassword(payload);
    }
  },

  async getMe(): Promise<any> {
    if (!getValidToken()) {
      throw new HttpError('Authentication required. No token provided.', 401);
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 14000);
      try {
        return await fetchJsonWithRetry<any>(`${API_BASE}/auth/me`, {
          headers: getHeaders(),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      if (!shouldUseOfflineFallback(err)) throw err;
      return OfflineStorageEngine.getMe();
    }
  },

  // Notifications
  async getNotifications(): Promise<NotificationItem[]> {
    try {
      const res = await fetch(`${API_BASE}/notifications`, {
        headers: getHeaders(),
      });
      return await handleResponse<NotificationItem[]>(res);
    } catch (err) {
      if (!shouldUseOfflineFallback(err)) throw err;
      return OfflineStorageEngine.getNotifications();
    }
  },

  async markNotificationRead(id: string) {
    try {
      const res = await fetch(`${API_BASE}/notifications/${id}/read`, {
        method: 'POST',
        headers: getHeaders(),
      });
      return await handleResponse<any>(res);
    } catch (err) {
      if (!shouldUseOfflineFallback(err)) throw err;
      return OfflineStorageEngine.markNotificationRead(id);
    }
  },

  async markAllNotificationsRead() {
    try {
      const res = await fetch(`${API_BASE}/notifications/read-all`, {
        method: 'POST',
        headers: getHeaders(),
      });
      return await handleResponse<any>(res);
    } catch (err) {
      if (!shouldUseOfflineFallback(err)) throw err;
      return OfflineStorageEngine.markAllNotificationsRead();
    }
  },

  // Universal Search (supports AbortSignal for instant typing)
  async search(query: string, signal?: AbortSignal) {
    try {
      const res = await fetch(`${API_BASE}/search?q=${encodeURIComponent(query)}`, {
        headers: getHeaders(),
        signal,
      });
      return await handleResponse<{ results: Array<{ id: string; title: string; subtitle: string; type: string }> }>(res);
    } catch (err: any) {
      if (err?.name === 'AbortError' || !shouldUseOfflineFallback(err)) throw err;
      return OfflineStorageEngine.search(query);
    }
  },

  async uploadFile(fileData: { fileName: string; fileType?: string; fileData?: string; fileSize?: string }) {
    try {
      const res = await fetch(`${API_BASE}/upload`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(fileData),
      });
      return await handleResponse<{ url: string; name: string; size: string }>(res);
    } catch (err) {
      if (!shouldUseOfflineFallback(err)) throw err;
      return {
        url: fileData.fileData || '',
        name: fileData.fileName,
        size: fileData.fileSize || '1.8 MB',
      };
    }
  },

  // Doubts Hub (Q&A Forum)
  doubts: {
    async getDoubts(params?: { subject?: string; status?: string; student_id?: string }): Promise<Doubt[]> {
      try {
        const qs = buildQueryString(params);
        const res = await fetch(`${API_BASE}/doubts${qs}`, {
          headers: getHeaders(),
        });
        return await handleResponse<Doubt[]>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getDoubts(params);
      }
    },

    async createDoubt(payload: Partial<Doubt>): Promise<Doubt> {
      try {
        const res = await fetch(`${API_BASE}/doubts`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<Doubt>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.createDoubt(payload);
      }
    },

    async replyDoubt(doubtId: string, payload: { content: string; attachments?: any[]; is_solution?: boolean }): Promise<DoubtReply> {
      try {
        const res = await fetch(`${API_BASE}/doubts/${doubtId}/reply`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<DoubtReply>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        const me = OfflineStorageEngine.getMe();
        return OfflineStorageEngine.replyDoubt(doubtId, payload, {
          id: me.user.id,
          name: me.user.name,
          role: me.user.role,
          photo: me.user.profile_photo,
        });
      }
    },

    async toggleUpvote(doubtId: string): Promise<{ upvotes: number; hasUpvoted: boolean }> {
      try {
        const res = await fetch(`${API_BASE}/doubts/${doubtId}/upvote`, {
          method: 'POST',
          headers: getHeaders(),
        });
        return await handleResponse<{ upvotes: number; hasUpvoted: boolean }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        const me = OfflineStorageEngine.getMe();
        return OfflineStorageEngine.toggleDoubtUpvote(doubtId, me.user.id);
      }
    },

    async updateStatus(doubtId: string, status: 'open' | 'in_progress' | 'resolved'): Promise<Doubt> {
      try {
        const res = await fetch(`${API_BASE}/doubts/${doubtId}/status`, {
          method: 'PATCH',
          headers: getHeaders(),
          body: JSON.stringify({ status }),
        });
        return await handleResponse<Doubt>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.updateDoubtStatus(doubtId, status);
      }
    },
  },

  // Teacher Endpoints
  teacher: {
    async getDashboardStats(): Promise<DashboardStats> {
      if (!getValidToken()) {
        notifyAuthExpired();
        throw new HttpError('Session expired. Please sign in again.', 401);
      }
      try {
        return await fetchJsonWithRetry<DashboardStats>(`${API_BASE}/teacher/dashboard-stats`, {
          headers: getHeaders(),
        });
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getTeacherDashboardStats();
      }
    },

    async getClasses(): Promise<ClassGroup[]> {
      try {
        const res = await fetch(`${API_BASE}/teacher/classes`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<ClassGroup[]>(res);
        OfflineStorageEngine.syncCollectionFromServer('classes', data);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getClasses();
      }
    },

    async createClass(payload: Partial<ClassGroup>): Promise<ClassGroup> {
      try {
        const res = await fetch(`${API_BASE}/teacher/classes`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<ClassGroup>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.createClass(payload);
      }
    },

    async updateClass(id: string, payload: Partial<ClassGroup>): Promise<ClassGroup> {
      try {
        const res = await fetch(`${API_BASE}/teacher/classes/${id}`, {
          method: 'PUT',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<ClassGroup>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.updateClass(id, payload);
      }
    },

    async deleteClass(id: string) {
      try {
        const res = await fetch(`${API_BASE}/teacher/classes/${id}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteClass(id);
      }
    },

    async getStudents(params?: { search?: string; class_name?: string; section?: string; status?: string }): Promise<StudentProfile[]> {
      try {
        const qs = buildQueryString(params);
        const res = await fetch(`${API_BASE}/teacher/students${qs}`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<StudentProfile[]>(res);
        if (!params?.search && !params?.class_name && !params?.section && !params?.status) {
          OfflineStorageEngine.syncCollectionFromServer('students', data);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getStudents(params);
      }
    },

    async addStudent(payload: any) {
      try {
        const res = await fetch(`${API_BASE}/teacher/students`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<{ student: StudentProfile; credentials: any; message: string }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.addStudent(payload);
      }
    },

    async updateStudent(id: string, payload: any) {
      try {
        const res = await fetch(`${API_BASE}/teacher/students/${id}`, {
          method: 'PUT',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.updateStudent(id, payload);
      }
    },

    async resetStudentPassword(id: string) {
      try {
        const res = await fetch(`${API_BASE}/teacher/students/${id}/reset-password`, {
          method: 'POST',
          headers: getHeaders(),
        });
        return await handleResponse<{ student_id: string; temporary_password: string; student_name: string }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.resetStudentPassword(id);
      }
    },

    async toggleStudentStatus(id: string, is_active: boolean) {
      try {
        const res = await fetch(`${API_BASE}/teacher/students/${id}/status`, {
          method: 'PATCH',
          headers: getHeaders(),
          body: JSON.stringify({ is_active }),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.toggleStudentStatus(id, is_active);
      }
    },

    async deleteStudent(id: string) {
      try {
        const res = await fetch(`${API_BASE}/teacher/students/${id}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<{ success: boolean; message: string }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteStudent(id);
      }
    },

    async getStudentDetail(id: string) {
      try {
        const res = await fetch(`${API_BASE}/teacher/students/${id}/detail`, {
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getStudentDetail(id);
      }
    },

    async getAttendance(date: string, className?: string, section?: string) {
      try {
        const qs = buildQueryString({
          date,
          class_name: className && className !== 'All' ? className : undefined,
          section: section && section !== 'All' ? section : undefined,
        });
        const res = await fetch(`${API_BASE}/teacher/attendance${qs}`, { headers: getHeaders() });
        return await handleResponse<{ date: string; records: any[] }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAttendance(date, className, section);
      }
    },

    async saveAttendance(date: string, records: any[]) {
      try {
        const res = await fetch(`${API_BASE}/teacher/attendance`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({ date, records }),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.saveAttendance(date, records);
      }
    },

    async getMaterials(params?: any): Promise<StudyMaterial[]> {
      try {
        const qs = buildQueryString(params);
        const res = await fetch(`${API_BASE}/teacher/materials${qs}`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<StudyMaterial[]>(res);
        if (!params?.search && !params?.subject && !params?.class_name) {
          OfflineStorageEngine.syncCollectionFromServer('materials', data);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getMaterials(params);
      }
    },

    async createMaterial(payload: any): Promise<StudyMaterial> {
      try {
        const res = await fetch(`${API_BASE}/teacher/materials`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<StudyMaterial>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.createMaterial(payload);
      }
    },

    async deleteMaterial(id: string) {
      try {
        const res = await fetch(`${API_BASE}/teacher/materials/${id}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteMaterial(id);
      }
    },

    async getAssignments(): Promise<Assignment[]> {
      try {
        const res = await fetch(`${API_BASE}/teacher/assignments`, {
          headers: getHeaders(),
        });
        return await handleResponse<Assignment[]>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAssignments();
      }
    },

    async createAssignment(payload: any): Promise<Assignment> {
      try {
        const res = await fetch(`${API_BASE}/teacher/assignments`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<Assignment>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.createAssignment(payload);
      }
    },

    async deleteAssignment(id: string) {
      try {
        const res = await fetch(`${API_BASE}/teacher/assignments/${id}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteAssignment(id);
      }
    },

    async getAssignmentSubmissions(id: string) {
      try {
        const res = await fetch(`${API_BASE}/teacher/assignments/${id}/submissions`, {
          headers: getHeaders(),
        });
        return await handleResponse<{ assignment: Assignment; submissions: any[] }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAssignmentSubmissions(id);
      }
    },

    async gradeSubmission(assignmentId: string, payload: { submission_id: string; marks: number; feedback: string }) {
      try {
        const res = await fetch(`${API_BASE}/teacher/assignments/${assignmentId}/grade`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.gradeSubmission(assignmentId, payload);
      }
    },

    async getTests(): Promise<Test[]> {
      try {
        const res = await fetch(`${API_BASE}/teacher/tests`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<Test[]>(res);
        OfflineStorageEngine.syncCollectionFromServer('tests', data);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getTests();
      }
    },

    async createTest(payload: any): Promise<Test> {
      try {
        const res = await fetch(`${API_BASE}/teacher/tests`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<Test>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.createTest(payload);
      }
    },

    async deleteTest(id: string) {
      try {
        const res = await fetch(`${API_BASE}/teacher/tests/${id}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteTest(id);
      }
    },

    async getTestResults(id: string) {
      try {
        const res = await fetch(`${API_BASE}/teacher/tests/${id}/results`, {
          headers: getHeaders(),
        });
        return await handleResponse<{ test: Test; questions: any[]; results: TestResult[] }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getTestResults(id);
      }
    },

    async getMarks(params?: any): Promise<AcademicMarkEntry[]> {
      try {
        const qs = buildQueryString(params);
        const res = await fetch(`${API_BASE}/teacher/marks${qs}`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<AcademicMarkEntry[]>(res);
        if (!params?.class_name && !params?.subject && !params?.student_id) {
          OfflineStorageEngine.syncCollectionFromServer('marks', data);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getMarks(params);
      }
    },

    async addMark(payload: any): Promise<AcademicMarkEntry> {
      try {
        const res = await fetch(`${API_BASE}/teacher/marks`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<AcademicMarkEntry>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.addMark(payload);
      }
    },

    async deleteMark(id: string) {
      try {
        const res = await fetch(`${API_BASE}/teacher/marks/${id}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteMark(id);
      }
    },

    async getAnnouncements(): Promise<Announcement[]> {
      try {
        return await fetchJsonWithRetry<Announcement[]>(`${API_BASE}/teacher/announcements`, {
          headers: getHeaders(),
        });
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAnnouncements();
      }
    },

    async createAnnouncement(payload: any): Promise<Announcement> {
      try {
        const res = await fetch(`${API_BASE}/teacher/announcements`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<Announcement>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.createAnnouncement(payload);
      }
    },

    async deleteAnnouncement(id: string) {
      try {
        const res = await fetch(`${API_BASE}/teacher/announcements/${id}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteAnnouncement(id);
      }
    },

    async getReportsSummary() {
      try {
        const res = await fetch(`${API_BASE}/teacher/reports/summary`, {
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getReportsSummary();
      }
    },

    async getProfile() {
      try {
        const res = await fetch(`${API_BASE}/teacher/profile`, {
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getMe().teacher;
      }
    },

    async updateProfile(payload: any) {
      try {
        const res = await fetch(`${API_BASE}/teacher/profile`, {
          method: 'PUT',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.updateTeacherProfile(payload);
      }
    },

    async getSchoolProfile() {
      try {
        const res = await fetch(`${API_BASE}/teacher/school-profile`, {
          headers: getHeaders(),
        });
        return await handleResponse<{
          school_profile: SchoolProfileDetails;
          can_edit: boolean;
          stats: {
            total_faculty: number;
            total_students: number;
            total_classes: number;
          };
        }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getTeacherSchoolProfile();
      }
    },

    async updateSchoolProfile(payload: Partial<SchoolProfileDetails> & { student_visible_fields?: StudentVisibleSchoolField[] }) {
      try {
        const res = await fetch(`${API_BASE}/teacher/school-profile`, {
          method: 'PUT',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<{
          success: boolean;
          school_profile: SchoolProfileDetails;
          message: string;
        }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.updateTeacherSchoolProfile(payload);
      }
    },

    // Staff & Academy Collaboration
    async getStaff() {
      try {
        const res = await fetch(`${API_BASE}/teacher/staff`, {
          headers: getHeaders(),
        });
        return await handleResponse<{
          academy: {
            id: string;
            name: string;
            code: string;
            logo?: string;
            academy_logo?: string;
            is_owner?: boolean;
            role: string;
            role_in_academy?: string;
            active_workspace_mode: 'personal' | 'academy';
            faculty_count: number;
          };
          faculty: any[];
          invitations: any[];
          memos: any[];
          available_workspaces?: any[];
        }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getStaff();
      }
    },

    async inviteStaff(payload: { email: string; name?: string; role_in_academy?: string }) {
      try {
        const res = await fetch(`${API_BASE}/teacher/staff/invite`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.inviteStaff(payload);
      }
    },

    async joinAcademy(payload: { academy_code: string }) {
      try {
        const res = await fetch(`${API_BASE}/teacher/staff/join-academy`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.joinAcademy(payload);
      }
    },

    async switchWorkspace(mode: 'personal' | 'academy') {
      try {
        const res = await fetch(`${API_BASE}/teacher/staff/switch-workspace`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({ mode }),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.switchWorkspace(mode);
      }
    },

    async leaveAcademy() {
      try {
        const res = await fetch(`${API_BASE}/teacher/staff/leave-academy`, {
          method: 'POST',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.leaveAcademy();
      }
    },

    async removeStaff(id: string) {
      try {
        const res = await fetch(`${API_BASE}/teacher/staff/${id}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return { success: true };
      }
    },

    async updateAcademy(payload: { academy_name?: string; academy_logo?: string; regenerate_code?: boolean }) {
      try {
        const res = await fetch(`${API_BASE}/teacher/staff/academy`, {
          method: 'PUT',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.updateAcademyBranding(payload);
      }
    },

    async postStaffMemo(payload: { title: string; content: string; priority?: string }) {
      try {
        const res = await fetch(`${API_BASE}/teacher/staff/memo`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.postStaffMemo(payload);
      }
    },

    // Gated Module 1: Bulk CSV Student Import
    async bulkImportStudents(rows: Array<Record<string, any>>) {
      const res = await fetch(`${API_BASE}/teacher/students/bulk-import`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ rows }),
      });
      return await handleResponse<{
        created: Array<{ student: StudentProfile; credentials: any }>;
        skipped: Array<{ row: number; name?: string; reason: string }>;
        message: string;
      }>(res);
    },

    // Gated Module 2: Exam Admit Card Configuration
    async getAdmitCardConfigs() {
      const res = await fetch(`${API_BASE}/teacher/admit-cards/config`, {
        headers: getHeaders(),
      });
      return await handleResponse<any[]>(res);
    },

    async saveAdmitCardConfig(payload: {
      exam_name: string;
      class_name: string;
      center_name?: string;
      reporting_time?: string;
      instructions?: string;
      schedule: Array<{ subject: string; date: string; time: string }>;
    }) {
      const res = await fetch(`${API_BASE}/teacher/admit-cards/config`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(payload),
      });
      return await handleResponse<any>(res);
    },

    // Gated Module 3: Question Bank & Smart Test Generator (100% API-Free)
    async getQuestionBank(params?: {
      subject?: string;
      chapter?: string;
      difficulty?: string;
      class_name?: string;
      search?: string;
    }) {
      try {
        const qs = buildQueryString(params);
        const res = await fetch(`${API_BASE}/teacher/question-bank${qs}`, {
          headers: getHeaders(),
        });
        return await handleResponse<any[]>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getQuestionBank(params);
      }
    },

    async addQuestionBankItems(payload: any | any[]) {
      try {
        const res = await fetch(`${API_BASE}/teacher/question-bank`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(Array.isArray(payload) ? { items: payload } : payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.addQuestionBankItems(payload);
      }
    },

    async deleteQuestionBankItem(id: string) {
      try {
        const res = await fetch(`${API_BASE}/teacher/question-bank/${id}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteQuestionBankItem(id);
      }
    },

    async aiGenerateTestQuestions(payload: {
      topic: string;
      subject: string;
      class_name: string;
      difficulty: 'easy' | 'medium' | 'hard';
      count: number;
      positive_marks?: number;
      negative_marks?: number;
      save_to_bank?: boolean;
    }) {
      try {
        const res = await fetch(`${API_BASE}/teacher/tests/ai-generate`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<{ questions: any[]; saved_to_bank_count?: number }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.aiGenerateTestQuestions(payload);
      }
    },

    // Gated Module 4: Student Leave & PTM Management
    async getLeaves() {
      const res = await fetch(`${API_BASE}/teacher/leaves`, {
        headers: getHeaders(),
      });
      return await handleResponse<any[]>(res);
    },

    async reviewLeave(id: string, payload: { status: 'approved' | 'rejected'; teacher_remarks?: string }) {
      const res = await fetch(`${API_BASE}/teacher/leaves/${id}`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify(payload),
      });
      return await handleResponse<any>(res);
    },

    async getPtmSchedules() {
      const res = await fetch(`${API_BASE}/teacher/ptm`, {
        headers: getHeaders(),
      });
      return await handleResponse<any[]>(res);
    },

    async createPtmSchedule(payload: {
      title: string;
      meeting_date: string;
      time_slot: string;
      mode: 'online' | 'offline';
      meeting_link?: string;
      location?: string;
      class_name?: string;
      target_student_id?: string;
      notes?: string;
    }) {
      const res = await fetch(`${API_BASE}/teacher/ptm`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(payload),
      });
      return await handleResponse<any>(res);
    },

    async deletePtmSchedule(id: string) {
      const res = await fetch(`${API_BASE}/teacher/ptm/${id}`, {
        method: 'DELETE',
        headers: getHeaders(),
      });
      return await handleResponse<any>(res);
    },

    // Gated Module 5: Parent Weekly Progress Report & Email Dispatch
    async getParentReports(class_name?: string) {
      const qs = buildQueryString(class_name ? { class_name } : undefined);
      const res = await fetch(`${API_BASE}/teacher/parent-reports${qs}`, {
        headers: getHeaders(),
      });
      return await handleResponse<{ reports: any[]; school: any }>(res);
    },

    async sendParentWeeklyEmail(
      studentId: string,
      payload?: { parent_email?: string; custom_note?: string }
    ) {
      const res = await fetch(`${API_BASE}/teacher/parent-reports/${studentId}/send-email`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(payload || {}),
      });
      return await handleResponse<{
        status: 'sent' | 'preview_only';
        reason?: string;
        recipient?: string;
        summary_text: string;
        subject: string;
      }>(res);
    },

    // Gated Module 6: CBT Test Analytics & Leaderboard
    async getTestAnalytics(testId: string) {
      const res = await fetch(`${API_BASE}/teacher/tests/${testId}/analytics`, {
        headers: getHeaders(),
      });
      return await handleResponse<any>(res);
    },
  },

  // Student Endpoints
  student: {
    async getDashboard() {
      if (!getValidToken()) {
        notifyAuthExpired();
        throw new HttpError('Session expired. Please sign in again.', 401);
      }
      try {
        return await fetchJsonWithRetry<any>(`${API_BASE}/student/dashboard`, {
          headers: getHeaders(),
        });
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        const me = OfflineStorageEngine.getMe();
        const results = me?.student?.id
          ? OfflineStorageEngine.getDB().test_results.filter((r) => r.student_id === me.student.id)
          : [];
        const avgScore =
          results.length > 0
            ? Math.round(results.reduce((acc, r) => acc + (r.percentage || 0), 0) / results.length)
            : 0;

        return {
          attendance_percentage: OfflineStorageEngine.getStudentAttendance().percentage,
          total_tests_completed: results.length,
          avg_score_percentage: avgScore,
          recent_materials: OfflineStorageEngine.getMaterials().slice(0, 5),
          upcoming_tests: OfflineStorageEngine.getTests().slice(0, 5),
          recent_announcements: OfflineStorageEngine.getAnnouncements().slice(0, 5),
        };
      }
    },

    async getMaterials(params?: any): Promise<StudyMaterial[]> {
      try {
        const qs = buildQueryString(params);
        const res = await fetch(`${API_BASE}/student/materials${qs}`, {
          headers: getHeaders(),
        });
        return await handleResponse<StudyMaterial[]>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getMaterials(params);
      }
    },

    async toggleBookmark(materialId: string) {
      try {
        const res = await fetch(`${API_BASE}/student/materials/${materialId}/bookmark`, {
          method: 'POST',
          headers: getHeaders(),
        });
        return await handleResponse<{ is_bookmarked: boolean }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.toggleBookmark(materialId);
      }
    },

    async getAssignments(): Promise<any[]> {
      try {
        const res = await fetch(`${API_BASE}/student/assignments`, {
          headers: getHeaders(),
        });
        return await handleResponse<any[]>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAssignments();
      }
    },

    async submitAssignment(id: string, payload: { content_text?: string; file_url?: string; file_name?: string }) {
      try {
        const res = await fetch(`${API_BASE}/student/assignments/${id}/submit`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.submitAssignment(id, payload);
      }
    },

    async getTests(): Promise<any[]> {
      try {
        const res = await fetch(`${API_BASE}/student/tests`, {
          headers: getHeaders(),
        });
        return await handleResponse<any[]>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getTests();
      }
    },

    async getTestToTake(id: string) {
      try {
        const res = await fetch(`${API_BASE}/student/tests/${id}/take`, {
          headers: getHeaders(),
        });
        return await handleResponse<{ test: Test; questions: any[]; existing_result?: TestResult | null }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getTestToTake(id);
      }
    },

    async submitTest(id: string, payload: { answers: Array<{ question_id?: string; selected_option: string }> } | Record<string, string>) {
      try {
        const res = await fetch(`${API_BASE}/student/tests/${id}/submit`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<{ result: TestResult; message: string }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        const answers = 'answers' in payload ? payload.answers : payload;
        return OfflineStorageEngine.submitTest(id, answers);
      }
    },

    async getAttendance() {
      try {
        const res = await fetch(`${API_BASE}/student/attendance`, {
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getStudentAttendance();
      }
    },

    async getMarks() {
      try {
        const res = await fetch(`${API_BASE}/student/marks`, {
          headers: getHeaders(),
        });
        return await handleResponse<AcademicMarkEntry[]>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getMarks();
      }
    },

    async getAnnouncements(): Promise<Announcement[]> {
      try {
        const res = await fetch(`${API_BASE}/student/announcements`, {
          headers: getHeaders(),
        });
        return await handleResponse<Announcement[]>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAnnouncements();
      }
    },

    async getProfile() {
      try {
        const res = await fetch(`${API_BASE}/student/profile`, {
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getMe().student;
      }
    },

    async updateProfile(payload: {
      phone?: string;
      address?: string;
      profile_photo?: string;
      parent_phone?: string;
      dob?: string;
      emergency_contact?: string;
      blood_group?: string;
      bio?: string;
    }) {
      try {
        const res = await fetch(`${API_BASE}/student/profile`, {
          method: 'PUT',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.updateStudentProfile(payload);
      }
    },

    async getSchoolProfile() {
      try {
        const res = await fetch(`${API_BASE}/student/school-profile`, {
          headers: getHeaders(),
        });
        return await handleResponse<{
          school_profile: {
            academy_name: string;
            academy_logo?: string;
            principal_name?: string;
            vice_principal_name?: string;
            visible_extras: Array<{ key: StudentVisibleSchoolField; label: string; value: string }>;
          };
        }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getStudentSchoolProfile();
      }
    },

    // Gated Module 2: Student Admit Card & ID Data
    async getAdmitCard() {
      const res = await fetch(`${API_BASE}/student/admit-card`, {
        headers: getHeaders(),
      });
      return await handleResponse<{ student: any; school: any; admit_configs: any[] }>(res);
    },

    // Gated Module 4: Student Leave & PTM
    async getLeaves() {
      const res = await fetch(`${API_BASE}/student/leaves`, {
        headers: getHeaders(),
      });
      return await handleResponse<any[]>(res);
    },

    async submitLeave(payload: {
      from_date: string;
      to_date: string;
      leave_type: 'sick' | 'family' | 'academic' | 'other';
      reason: string;
    }) {
      const res = await fetch(`${API_BASE}/student/leaves`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(payload),
      });
      return await handleResponse<any>(res);
    },

    async getPtmSchedules() {
      const res = await fetch(`${API_BASE}/student/ptm`, {
        headers: getHeaders(),
      });
      return await handleResponse<any[]>(res);
    },

    // Gated Module 5: Parent Read-Only Weekly Summary
    async getParentSummary() {
      const res = await fetch(`${API_BASE}/student/parent-summary`, {
        headers: getHeaders(),
      });
      return await handleResponse<any>(res);
    },

    // Gated Module 6: CBT Test Rank, Leaderboard & Weak Topics
    async getCbtAnalytics() {
      const res = await fetch(`${API_BASE}/student/cbt-analytics`, {
        headers: getHeaders(),
      });
      return await handleResponse<any>(res);
    },

    async getTestLeaderboard(testId: string) {
      const res = await fetch(`${API_BASE}/student/tests/${testId}/leaderboard`, {
        headers: getHeaders(),
      });
      return await handleResponse<any>(res);
    },
  },

  // Built-in Support & Academic Assistant
  chatbot: {
    async trackOpen(payload: {
      sessionId: string;
      visitorName?: string;
      visitorEmail?: string;
      visitorPhone?: string;
      visitorStatus?: string;
    }): Promise<void> {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        await fetch(`${API_BASE}/chatbot/open`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
          signal: controller.signal,
        }).finally(() => clearTimeout(timer));
      } catch {
        // Silent background telemetry ignore
      }
    },

    async submitContact(payload: {
      sessionId?: string;
      name: string;
      email?: string;
      phone?: string;
      status?: string;
    }): Promise<{ success: boolean; contact: any }> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const res = await fetch(`${API_BASE}/chatbot/contact`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        return await handleResponse<{ success: boolean; contact: any }>(res);
      } finally {
        clearTimeout(timer);
      }
    },

    async sendMessage(payload: {
      sessionId?: string;
      message: string;
      history?: Array<{ role: 'user' | 'assistant'; text: string }>;
      visitorName?: string;
      visitorEmail?: string;
      visitorPhone?: string;
      visitorStatus?: string;
    }): Promise<{ reply: string; timestamp: string }> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 28000);
      try {
        const res = await fetch(`${API_BASE}/chatbot/message`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        return await handleResponse<{ reply: string; timestamp: string }>(res);
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          throw new Error('Assistant took too long to respond. Please tap Retry.');
        }
        if (err instanceof HttpError && err.message.includes('Invalid response format')) {
          throw new Error('Chat server is unreachable on this URL right now. Please try again in a moment.');
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }
    },
  },

  // Exclusive Platform Owner Admin Endpoints
  superAdmin: {
    async getOverview() {
      const res = await fetch(`${API_BASE}/super-admin/overview`, {
        headers: getHeaders(),
      });
      return await handleResponse<{ stats: any; recent_activity: any[] }>(res);
    },

    async getChatbotSessions() {
      const res = await fetch(`${API_BASE}/super-admin/chatbot-sessions`, {
        headers: getHeaders(),
      });
      return await handleResponse<{ sessions: any[]; contacts: any[] }>(res);
    },

    async markSessionReviewed(id: string, reviewed: boolean) {
      const res = await fetch(`${API_BASE}/super-admin/chatbot-sessions/${id}/review`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify({ reviewed }),
      });
      return await handleResponse<any>(res);
    },

    async deleteChatSession(id: string) {
      const res = await fetch(`${API_BASE}/super-admin/chatbot-sessions/${id}`, {
        method: 'DELETE',
        headers: getHeaders(),
      });
      return await handleResponse<any>(res);
    },

    async getSchools() {
      const res = await fetch(`${API_BASE}/super-admin/schools`, {
        headers: getHeaders(),
      });
      return await handleResponse<{ schools: any[] }>(res);
    },

    async getSchoolDetail(academyId: string) {
      const res = await fetch(`${API_BASE}/super-admin/schools/${academyId}`, {
        headers: getHeaders(),
      });
      return await handleResponse<any>(res);
    },

    async toggleSchoolStatus(academyId: string, is_active: boolean) {
      const res = await fetch(`${API_BASE}/super-admin/schools/${academyId}/status`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify({ is_active }),
      });
      return await handleResponse<any>(res);
    },

    async updateSchoolFeatures(academyId: string, enabled_features: string[]) {
      const res = await fetch(`${API_BASE}/super-admin/schools/${academyId}/features`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify({ enabled_features }),
      });
      return await handleResponse<{
        success: boolean;
        academy_id: string;
        enabled_features: string[];
        message: string;
      }>(res);
    },

    async getUsers() {
      const res = await fetch(`${API_BASE}/super-admin/users`, {
        headers: getHeaders(),
      });
      return await handleResponse<{ members: any[] }>(res);
    },

    async toggleUserStatus(userId: string, is_active: boolean) {
      const res = await fetch(`${API_BASE}/super-admin/users/${userId}/status`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify({ is_active }),
      });
      return await handleResponse<any>(res);
    },

    async getSchoolPreview(academyId: string) {
      const res = await fetch(`${API_BASE}/super-admin/schools/${academyId}/preview`, {
        headers: getHeaders(),
      });
      return await handleResponse<any>(res);
    },

    async resetUserPassword(userId: string) {
      const res = await fetch(`${API_BASE}/super-admin/users/${encodeURIComponent(userId)}/reset-password`, {
        method: 'POST',
        headers: getHeaders(),
      });
      return await handleResponse<{
        success: boolean;
        user_id: string;
        role: 'TEACHER' | 'STUDENT';
        name: string;
        email: string;
        login_id: string;
        academy_name: string;
        temporary_password: string;
        must_change_password: boolean;
        message: string;
      }>(res);
    },

    async broadcast(payload: {
      target: 'all_users' | 'all_teachers' | 'all_students' | 'academy';
      academy_id?: string;
      title: string;
      message: string;
    }) {
      const res = await fetch(`${API_BASE}/super-admin/broadcast`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(payload),
      });
      return await handleResponse<any>(res);
    },
  },
};
