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
  LoginActivityEntry,
  UserFeedbackItem,
} from '../types';
import { OfflineStorageEngine } from './offlineStorage';
import { generateSmartChatbotReply } from '../utils/smartChatbotEngine';
import { verifyFacultyPasscodeDigest } from '../utils/security';

const API_BASE = '/api';

// Automatically latches true on static deployments (e.g. Vercel / GitHub Pages / unpublished URL)
// when /api/* returns non-JSON 404/405 or SPA index.html so subsequent calls skip network 404s.
let staticBackendUnavailable = false;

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

function isMissingApiBackendResponse(res: Response, contentType: string, rawText: string): boolean {
  const ct = contentType.toLowerCase();
  if (ct.includes('application/json')) return false;
  if (res.status === 404 || res.status === 405 || res.status === 502 || res.status === 503 || res.status === 504 || res.status >= 500) {
    return true;
  }
  const trimmed = rawText.trim().toLowerCase();
  const isHtml = ct.includes('text/html') || trimmed.startsWith('<!doctype') || trimmed.startsWith('<html');
  if (res.status === 403 && isHtml) {
    return true;
  }
  return isHtml || res.status === 200;
}

async function apiFetch(url: string, init?: RequestInit, timeoutMs?: number): Promise<Response> {
  if (staticBackendUnavailable) {
    throw new HttpError('Backend unavailable on static deployment (using local persistent storage).', 503, true);
  }
  if (timeoutMs && timeoutMs > 0) {
    return await fetchWithTimeout(url, init, timeoutMs);
  }
  return await fetch(url, init);
}

async function fetchJsonWithRetry<T>(
  url: string,
  init?: RequestInit,
  options?: { isAuthAttempt?: boolean }
): Promise<T> {
  const res = await apiFetch(url, init);
  const contentType = res.headers.get('content-type') || '';
  if (
    (!init?.method || init.method.toUpperCase() === 'GET') &&
    !contentType.includes('application/json') &&
    (res.status === 502 || res.status === 503 || res.status === 504)
  ) {
    await new Promise((r) => setTimeout(r, 350));
    const retryRes = await apiFetch(url, init);
    return await handleResponse<T>(retryRes, options);
  }
  return await handleResponse<T>(res, options);
}

async function handleResponse<T>(res: Response, options?: { isAuthAttempt?: boolean }): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const rawText = await res.text();
    const trimmed = rawText.trim().toLowerCase();
    const isHtml =
      contentType.toLowerCase().includes('text/html') ||
      trimmed.startsWith('<!doctype') ||
      trimmed.startsWith('<html');

    const missingBackend =
      res.status !== 401 &&
      (res.status !== 403 || isHtml) &&
      isMissingApiBackendResponse(res, contentType, rawText);

    if (
      res.status === 404 ||
      res.status === 405 ||
      (res.status === 403 && isHtml) ||
      (res.status === 200 && isHtml)
    ) {
      staticBackendUnavailable = true;
    }

    if (!res.ok) {
      if (res.status === 401 && !options?.isAuthAttempt) {
        notifyAuthExpired();
      }
      throw new HttpError(
        `Server returned ${res.status}: ${res.statusText || 'Request failed'}`,
        res.status,
        missingBackend
      );
    }
    try {
      return JSON.parse(rawText) as T;
    } catch {
      if (isHtml) {
        staticBackendUnavailable = true;
      }
      throw new HttpError(
        `Invalid response format from server (expected JSON, received ${contentType || 'text'})`,
        res.status || 500,
        missingBackend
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
  staticBackendUnavailable = false;
  return data as T;
}

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 15000): Promise<Response> {
  if (staticBackendUnavailable) {
    throw new HttpError('Backend unavailable on static deployment (using local persistent storage).', 503, true);
  }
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
      if (verifyFacultyPasscodeDigest(passcode)) {
        return { valid: true };
      }
      throw new Error('Invalid Faculty Authorization Passcode. Please contact your institution administrator.');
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
      const result = await handleResponse<{ success: boolean; message: string }>(res);
      OfflineStorageEngine.syncPasswordChangeFromClient(payload.new_password);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('academiq:notifications-updated'));
      }
      return result;
    } catch (err) {
      if (!shouldUseOfflineFallback(err)) throw err;
      const result = OfflineStorageEngine.changePassword(payload);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('academiq:notifications-updated'));
      }
      return result;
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

  async getSecurityActivity(): Promise<{
    user_id: string;
    last_login_at: string | null;
    current_session_id: string | null;
    session_version: number;
    history: LoginActivityEntry[];
  }> {
    try {
      const res = await apiFetch(`${API_BASE}/auth/security-activity`, {
        headers: getHeaders(),
      });
      return await handleResponse<any>(res);
    } catch (err) {
      if (!shouldUseOfflineFallback(err)) throw err;
      return OfflineStorageEngine.getSecurityActivity();
    }
  },

  async logoutAllDevices(): Promise<{
    success: boolean;
    session_version: number;
    message: string;
  }> {
    try {
      const res = await apiFetch(`${API_BASE}/auth/logout-all`, {
        method: 'POST',
        headers: getHeaders(),
      });
      const data = await handleResponse<any>(res);
      OfflineStorageEngine.logoutAllDevices();
      return data;
    } catch (err) {
      if (!shouldUseOfflineFallback(err)) {
        OfflineStorageEngine.logoutAllDevices();
        throw err;
      }
      return OfflineStorageEngine.logoutAllDevices();
    }
  },

  async submitFeedback(payload: {
    category: 'bug' | 'feature' | 'ui_theme' | 'general';
    rating?: number;
    subject: string;
    message: string;
    current_view?: string;
  }): Promise<{ success: boolean; feedback: UserFeedbackItem; message: string }> {
    try {
      const res = await apiFetch(`${API_BASE}/feedback`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(payload),
      });
      return await handleResponse<any>(res);
    } catch (err) {
      if (!shouldUseOfflineFallback(err)) throw err;
      return OfflineStorageEngine.submitFeedback(payload);
    }
  },

  async getMyFeedback(): Promise<{ feedback: UserFeedbackItem[] }> {
    try {
      const res = await apiFetch(`${API_BASE}/feedback/my`, {
        headers: getHeaders(),
      });
      return await handleResponse<{ feedback: UserFeedbackItem[] }>(res);
    } catch (err) {
      if (!shouldUseOfflineFallback(err)) throw err;
      return OfflineStorageEngine.getMyFeedback();
    }
  },

  // Notifications
  async getNotifications(): Promise<NotificationItem[]> {
    try {
      const res = await apiFetch(`${API_BASE}/notifications`, {
        headers: getHeaders(),
      });
      const data = await handleResponse<NotificationItem[]>(res);
      OfflineStorageEngine.syncCollectionFromServer('notifications', data);
      return data;
    } catch (err) {
      if (!shouldUseOfflineFallback(err)) throw err;
      return OfflineStorageEngine.getNotifications();
    }
  },

  async markNotificationRead(id: string) {
    try {
      const res = await apiFetch(`${API_BASE}/notifications/${id}/read`, {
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
      const res = await apiFetch(`${API_BASE}/notifications/read-all`, {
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
      const res = await apiFetch(`${API_BASE}/search?q=${encodeURIComponent(query)}`, {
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
      const res = await apiFetch(`${API_BASE}/upload`, {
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
        const res = await apiFetch(`${API_BASE}/doubts${qs}`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<Doubt[]>(res);
        if (!params?.subject && !params?.status && !params?.student_id) {
          OfflineStorageEngine.syncCollectionFromServer('doubts', data);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getDoubts(params);
      }
    },

    async createDoubt(payload: Partial<Doubt>): Promise<Doubt> {
      try {
        const res = await apiFetch(`${API_BASE}/doubts`, {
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
        const res = await apiFetch(`${API_BASE}/doubts/${doubtId}/reply`, {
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
        const res = await apiFetch(`${API_BASE}/doubts/${doubtId}/upvote`, {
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
        const res = await apiFetch(`${API_BASE}/doubts/${doubtId}/status`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/classes`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/classes`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/classes/${id}`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/classes/${id}`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/students${qs}`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/students`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/students/${id}`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/students/${id}/reset-password`, {
          method: 'POST',
          headers: getHeaders(),
        });
        const data = await handleResponse<{ student_id: string; temporary_password: string; student_name: string }>(res);
        OfflineStorageEngine.clearStudentUpdatedPasswordLocal(id);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.resetStudentPassword(id);
      }
    },

    async toggleStudentStatus(id: string, is_active: boolean) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/students/${id}/status`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/students/${id}`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/students/${id}/detail`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/attendance${qs}`, { headers: getHeaders() });
        return await handleResponse<{ date: string; records: any[] }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAttendance(date, className, section);
      }
    },

    async saveAttendance(date: string, records: any[]) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/attendance`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/materials${qs}`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/materials`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/materials/${id}`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/assignments`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<Assignment[]>(res);
        OfflineStorageEngine.syncCollectionFromServer('assignments', data);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAssignments();
      }
    },

    async createAssignment(payload: any): Promise<Assignment> {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/assignments`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/assignments/${id}`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/assignments/${id}/submissions`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/assignments/${assignmentId}/grade`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/tests`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/tests`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/tests/${id}`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/tests/${id}/results`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/marks${qs}`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/marks`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/marks/${id}`, {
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
        const data = await fetchJsonWithRetry<Announcement[]>(`${API_BASE}/teacher/announcements`, {
          headers: getHeaders(),
        });
        OfflineStorageEngine.syncCollectionFromServer('announcements', data);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAnnouncements();
      }
    },

    async createAnnouncement(payload: any): Promise<Announcement> {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/announcements`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/announcements/${id}`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/reports/summary`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/profile`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/profile`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/school-profile`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/school-profile`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/staff`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/staff/invite`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/staff/join-academy`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/staff/switch-workspace`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/staff/leave-academy`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/staff/${id}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return { success: true };
      }
    },

    async setStaffGalleryPermission(id: string, can_upload_gallery: boolean) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/staff/${id}/gallery-permission`, {
          method: 'PATCH',
          headers: getHeaders(),
          body: JSON.stringify({ can_upload_gallery }),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.setFacultyGalleryPermission(id, can_upload_gallery);
      }
    },

    async updateAcademy(payload: { academy_name?: string; academy_logo?: string; regenerate_code?: boolean }) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/staff/academy`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/staff/memo`, {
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
      try {
        const res = await apiFetch(`${API_BASE}/teacher/students/bulk-import`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({ rows }),
        });
        return await handleResponse<{
          created: Array<{ student: StudentProfile; credentials: any }>;
          skipped: Array<{ row: number; name?: string; reason: string }>;
          message: string;
        }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.bulkImportStudents(rows);
      }
    },

    // Gated Module 2: Exam Admit Card Configuration
    async getAdmitCardConfigs() {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/admit-cards/config`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any[]>(res);
        OfflineStorageEngine.syncCollectionFromServer('admit_card_configs', data);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAdmitCardConfigs();
      }
    },

    async saveAdmitCardConfig(payload: {
      exam_name: string;
      class_name: string;
      center_name?: string;
      reporting_time?: string;
      instructions?: string;
      schedule: Array<{ subject: string; date: string; time: string }>;
    }) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/admit-cards/config`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.saveAdmitCardConfig(payload);
      }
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
        const res = await apiFetch(`${API_BASE}/teacher/question-bank${qs}`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any[]>(res);
        if (!params?.subject && !params?.chapter && !params?.difficulty && !params?.class_name && !params?.search) {
          OfflineStorageEngine.syncCollectionFromServer('question_bank', data);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getQuestionBank(params);
      }
    },

    async addQuestionBankItems(payload: any | any[]) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/question-bank`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/question-bank/${id}`, {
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
        const res = await apiFetch(`${API_BASE}/teacher/tests/ai-generate`, {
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
      try {
        const res = await apiFetch(`${API_BASE}/teacher/leaves`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any[]>(res);
        OfflineStorageEngine.syncCollectionFromServer('leave_requests', data);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getTeacherLeaves();
      }
    },

    async reviewLeave(id: string, payload: { status: 'approved' | 'rejected'; teacher_remarks?: string }) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/leaves/${id}`, {
          method: 'PATCH',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.reviewLeave(id, payload);
      }
    },

    async getPtmSchedules() {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/ptm`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any[]>(res);
        OfflineStorageEngine.syncCollectionFromServer('ptm_schedules', data);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getTeacherPtmSchedules();
      }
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
      try {
        const res = await apiFetch(`${API_BASE}/teacher/ptm`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.createPtmSchedule(payload);
      }
    },

    async deletePtmSchedule(id: string) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/ptm/${id}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deletePtmSchedule(id);
      }
    },

    // Gated Module 5: Parent Weekly Progress Report & Email Dispatch
    async getParentReports(class_name?: string) {
      try {
        const qs = buildQueryString(class_name ? { class_name } : undefined);
        const res = await apiFetch(`${API_BASE}/teacher/parent-reports${qs}`, {
          headers: getHeaders(),
        });
        return await handleResponse<{ reports: any[]; school: any }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getParentReports(class_name);
      }
    },

    async sendParentWeeklyEmail(
      studentId: string,
      payload?: { parent_email?: string; custom_note?: string }
    ) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/parent-reports/${studentId}/send-email`, {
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
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.sendParentWeeklyEmail(studentId, payload);
      }
    },

    // Gated Module 6: CBT Test Analytics & Leaderboard
    async getTestAnalytics(testId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/tests/${testId}/analytics`, {
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getTestAnalytics(testId);
      }
    },

    // PW-Style Peer Student Community Oversight & Participation
    async getCommunity(params?: { class_name?: string; category?: string; search?: string }) {
      try {
        const qs = buildQueryString(params);
        const res = await apiFetch(`${API_BASE}/teacher/community${qs}`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<{
          academy_id: string;
          academy_name: string;
          default_class: string;
          classes: string[];
          posts: any[];
        }>(res);
        if (!params?.class_name && !params?.category && !params?.search && Array.isArray(data.posts)) {
          OfflineStorageEngine.syncCommunityPostsFromServer(data.posts);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getCommunityFeed(params);
      }
    },

    async createCommunityPost(payload: any) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/community`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.createCommunityPost(payload);
      }
    },

    async replyCommunityPost(postId: string, payload: { content?: string; attachments?: any[] }) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/community/${postId}/reply`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.replyCommunityPost(postId, payload);
      }
    },

    async toggleCommunityHelpful(postId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/community/${postId}/helpful`, {
          method: 'POST',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.toggleCommunityHelpful(postId);
      }
    },

    async voteCommunityPoll(postId: string, optionId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/community/${postId}/vote`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({ optionId }),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.voteCommunityPoll(postId, optionId);
      }
    },

    async moderateCommunityPost(
      postId: string,
      patch: { is_pinned?: boolean; is_locked?: boolean; is_solved?: boolean }
    ) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/community/${postId}/moderate`, {
          method: 'PATCH',
          headers: getHeaders(),
          body: JSON.stringify(patch),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.moderateCommunityPost(postId, patch);
      }
    },

    async deleteCommunityPost(postId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/community/${postId}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteCommunityPost(postId);
      }
    },

    async deleteCommunityReply(postId: string, replyId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/community/${postId}/replies/${replyId}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteCommunityReply(postId, replyId);
      }
    },

    // Per-Class School Photo Gallery (Authorized Teacher Uploads)
    async getGallery(params?: { class_name?: string; category?: string; search?: string }) {
      try {
        const qs = buildQueryString(params);
        const res = await apiFetch(`${API_BASE}/teacher/gallery${qs}`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any>(res);
        if (!params?.class_name && !params?.category && !params?.search && Array.isArray(data.photos)) {
          OfflineStorageEngine.syncGalleryFromServer(data.photos);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getGalleryFeed(params);
      }
    },

    async uploadGalleryPhoto(payload: any) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/gallery`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.uploadGalleryPhotos(payload);
      }
    },

    async toggleGalleryLike(photoId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/gallery/${photoId}/like`, {
          method: 'POST',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.toggleGalleryLike(photoId);
      }
    },

    async toggleGalleryFeature(photoId: string, is_featured?: boolean) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/gallery/${photoId}/feature`, {
          method: 'PATCH',
          headers: getHeaders(),
          body: JSON.stringify({ is_featured }),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.toggleGalleryFeature(photoId, is_featured);
      }
    },

    async deleteGalleryPhoto(photoId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/gallery/${photoId}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteGalleryPhoto(photoId);
      }
    },

    // Streaks, Class-Wise Badges & School Leaderboard (Teacher Exclusive Control)
    async getLeaderboard(className?: string) {
      try {
        const qs = className ? buildQueryString({ class_name: className }) : '';
        const res = await apiFetch(`${API_BASE}/teacher/leaderboard${qs}`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any>(res);
        const allAwards = [
          ...(Array.isArray(data?.class_badge_history) ? data.class_badge_history : []),
          ...(Array.isArray(data?.school_badge_holders) ? data.school_badge_holders : []),
        ];
        if (allAwards.length > 0) {
          OfflineStorageEngine.syncBadgesFromServer(allAwards);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getLeaderboardData(className);
      }
    },

    async awardBadge(payload: any) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/badges`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        const data = await handleResponse<any>(res);
        OfflineStorageEngine.syncBadgesFromServer([data]);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.awardBadge(payload);
      }
    },

    async syncClassBadges(className?: string) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/badges/sync-class`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({ class_name: className }),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.syncClassBadges(className);
      }
    },

    async revokeBadge(badgeId: string, hard = false) {
      try {
        const res = await apiFetch(
          `${API_BASE}/teacher/badges/${badgeId}${hard ? '?hard=true' : ''}`,
          {
            method: 'DELETE',
            headers: getHeaders(),
          }
        );
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.revokeBadge(badgeId, hard);
      }
    },

    // Academic Year Promotion & Archive Engine
    async getPromotionPreview() {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/promotion/preview`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any>(res);
        if (Array.isArray(data?.archives)) {
          OfflineStorageEngine.syncArchivesFromServer(data.archives);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getPromotionPreview();
      }
    },

    async executePromotion(payload: {
      from_class: string;
      to_class?: string;
      closing_academic_year?: string;
      next_academic_year?: string;
      archive_and_reset_active?: boolean;
      deactivate_graduated?: boolean;
      decisions?: any[];
    }) {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/promotion/execute`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        const data = await handleResponse<any>(res);
        if (data?.batch) {
          OfflineStorageEngine.syncArchivesFromServer([data.batch]);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.executePromotion(payload);
      }
    },

    async getPromotionArchives() {
      try {
        const res = await apiFetch(`${API_BASE}/teacher/promotion/archives`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<{ archives: any[] }>(res);
        if (Array.isArray(data?.archives)) {
          OfflineStorageEngine.syncArchivesFromServer(data.archives);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAdminArchives();
      }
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
        const res = await apiFetch(`${API_BASE}/student/materials${qs}`, {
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
        const res = await apiFetch(`${API_BASE}/student/materials/${materialId}/bookmark`, {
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
        const res = await apiFetch(`${API_BASE}/student/assignments`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any[]>(res);
        OfflineStorageEngine.syncCollectionFromServer('assignments', data);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAssignments();
      }
    },

    async submitAssignment(id: string, payload: { content_text?: string; file_url?: string; file_name?: string }) {
      try {
        const res = await apiFetch(`${API_BASE}/student/assignments/${id}/submit`, {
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
        const res = await apiFetch(`${API_BASE}/student/tests`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any[]>(res);
        OfflineStorageEngine.syncCollectionFromServer('tests', data);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getTests();
      }
    },

    async getTestToTake(id: string) {
      try {
        const res = await apiFetch(`${API_BASE}/student/tests/${id}/take`, {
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
        const res = await apiFetch(`${API_BASE}/student/tests/${id}/submit`, {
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
        const res = await apiFetch(`${API_BASE}/student/attendance`, {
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
        const res = await apiFetch(`${API_BASE}/student/marks`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<AcademicMarkEntry[]>(res);
        OfflineStorageEngine.syncCollectionFromServer('marks', data);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getMarks();
      }
    },

    async getAnnouncements(): Promise<Announcement[]> {
      try {
        const res = await apiFetch(`${API_BASE}/student/announcements`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<Announcement[]>(res);
        OfflineStorageEngine.syncCollectionFromServer('announcements', data);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAnnouncements();
      }
    },

    async getProfile() {
      try {
        const res = await apiFetch(`${API_BASE}/student/profile`, {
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
        const res = await apiFetch(`${API_BASE}/student/profile`, {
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
        const res = await apiFetch(`${API_BASE}/student/school-profile`, {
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
      try {
        const res = await apiFetch(`${API_BASE}/student/admit-card`, {
          headers: getHeaders(),
        });
        return await handleResponse<{ student: any; school: any; admit_configs: any[] }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getStudentAdmitCard();
      }
    },

    // Gated Module 4: Student Leave & PTM
    async getLeaves() {
      try {
        const res = await apiFetch(`${API_BASE}/student/leaves`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any[]>(res);
        OfflineStorageEngine.syncCollectionFromServer('leave_requests', data);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getStudentLeaves();
      }
    },

    async submitLeave(payload: {
      from_date: string;
      to_date: string;
      leave_type: 'sick' | 'family' | 'academic' | 'other';
      reason: string;
    }) {
      try {
        const res = await apiFetch(`${API_BASE}/student/leaves`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.submitStudentLeave(payload);
      }
    },

    async getPtmSchedules() {
      try {
        const res = await apiFetch(`${API_BASE}/student/ptm`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any[]>(res);
        OfflineStorageEngine.syncCollectionFromServer('ptm_schedules', data);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getStudentPtmSchedules();
      }
    },

    // Gated Module 5: Parent Read-Only Weekly Summary
    async getParentSummary() {
      try {
        const res = await apiFetch(`${API_BASE}/student/parent-summary`, {
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getStudentParentSummary();
      }
    },

    // Gated Module 6: CBT Test Rank, Leaderboard & Weak Topics
    async getCbtAnalytics() {
      try {
        const res = await apiFetch(`${API_BASE}/student/cbt-analytics`, {
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getStudentCbtAnalytics();
      }
    },

    async getTestLeaderboard(testId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/student/tests/${testId}/leaderboard`, {
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getTestLeaderboard(testId);
      }
    },

    // PW-Style Peer Student Community Hub
    async getCommunity(params?: { class_name?: string; category?: string; search?: string }) {
      try {
        const qs = buildQueryString(params);
        const res = await apiFetch(`${API_BASE}/student/community${qs}`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<{
          academy_id: string;
          academy_name: string;
          default_class: string;
          classes: string[];
          posts: any[];
        }>(res);
        if (!params?.class_name && !params?.category && !params?.search && Array.isArray(data.posts)) {
          OfflineStorageEngine.syncCommunityPostsFromServer(data.posts);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getCommunityFeed(params);
      }
    },

    async createCommunityPost(payload: any) {
      try {
        const res = await apiFetch(`${API_BASE}/student/community`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.createCommunityPost(payload);
      }
    },

    async replyCommunityPost(postId: string, payload: { content?: string; attachments?: any[] }) {
      try {
        const res = await apiFetch(`${API_BASE}/student/community/${postId}/reply`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.replyCommunityPost(postId, payload);
      }
    },

    async toggleCommunityHelpful(postId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/student/community/${postId}/helpful`, {
          method: 'POST',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.toggleCommunityHelpful(postId);
      }
    },

    async voteCommunityPoll(postId: string, optionId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/student/community/${postId}/vote`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({ optionId }),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.voteCommunityPoll(postId, optionId);
      }
    },

    async deleteCommunityPost(postId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/student/community/${postId}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteCommunityPost(postId);
      }
    },

    // Per-Class School Photo Gallery (View-Only for Students)
    async getGallery(params?: { class_name?: string; category?: string; search?: string }) {
      try {
        const qs = buildQueryString(params);
        const res = await apiFetch(`${API_BASE}/student/gallery${qs}`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any>(res);
        if (!params?.class_name && !params?.category && !params?.search && Array.isArray(data.photos)) {
          OfflineStorageEngine.syncGalleryFromServer(data.photos);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getGalleryFeed(params);
      }
    },

    async toggleGalleryLike(photoId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/student/gallery/${photoId}/like`, {
          method: 'POST',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.toggleGalleryLike(photoId);
      }
    },

    // Streaks, Own-Class Badges/History, School Leaderboard & Strict Classmates Directory
    async getLeaderboard() {
      try {
        const res = await apiFetch(`${API_BASE}/student/leaderboard`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any>(res);
        const allAwards = [
          ...(Array.isArray(data?.class_badge_history) ? data.class_badge_history : []),
          ...(Array.isArray(data?.school_badge_holders) ? data.school_badge_holders : []),
        ];
        if (allAwards.length > 0) {
          OfflineStorageEngine.syncBadgesFromServer(allAwards);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getLeaderboardData();
      }
    },

    async getClassmates() {
      try {
        const res = await apiFetch(`${API_BASE}/student/classmates`, {
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getClassmatesDirectory();
      }
    },

    // Personal Study Planner & Pomodoro Focus Timer
    async getStudyPlanner() {
      try {
        const res = await apiFetch(`${API_BASE}/student/study-planner`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any>(res);
        OfflineStorageEngine.syncStudyPlannerFromServer(data);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getStudyPlannerData();
      }
    },

    async createStudyExam(payload: {
      exam_name: string;
      subject: string;
      exam_date: string;
      daily_goal_minutes?: number;
      notes?: string;
    }) {
      try {
        const res = await apiFetch(`${API_BASE}/student/study-planner/exams`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        const data = await handleResponse<any>(res);
        OfflineStorageEngine.syncStudyPlannerFromServer({ exams: [data] });
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.createStudyExam(payload);
      }
    },

    async deleteStudyExam(examId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/student/study-planner/exams/${examId}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteStudyExam(examId);
      }
    },

    async createStudyTask(payload: {
      title: string;
      subject?: string;
      chapter?: string;
      exam_id?: string;
      planned_date?: string;
      priority?: 'high' | 'normal';
      target_pomodoros?: number;
    }) {
      try {
        const res = await apiFetch(`${API_BASE}/student/study-planner/tasks`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        const data = await handleResponse<any>(res);
        OfflineStorageEngine.syncStudyPlannerFromServer({ tasks: [data] });
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.createStudyTask(payload);
      }
    },

    async autoPlanStudyTasks() {
      try {
        const res = await apiFetch(`${API_BASE}/student/study-planner/tasks/auto-plan`, {
          method: 'POST',
          headers: getHeaders(),
        });
        const data = await handleResponse<any>(res);
        if (Array.isArray(data?.created)) {
          OfflineStorageEngine.syncStudyPlannerFromServer({ tasks: data.created });
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.autoPlanDailyStudyChecklist();
      }
    },

    async updateStudyTask(
      taskId: string,
      patch: { completed?: boolean; title?: string; subject?: string; priority?: 'high' | 'normal' }
    ) {
      try {
        const res = await apiFetch(`${API_BASE}/student/study-planner/tasks/${taskId}`, {
          method: 'PATCH',
          headers: getHeaders(),
          body: JSON.stringify(patch),
        });
        const data = await handleResponse<any>(res);
        OfflineStorageEngine.syncStudyPlannerFromServer({ tasks: [data] });
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.updateStudyTask(taskId, patch);
      }
    },

    async deleteStudyTask(taskId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/student/study-planner/tasks/${taskId}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteStudyTask(taskId);
      }
    },

    async recordStudyFocusSession(payload: {
      task_id?: string;
      task_title?: string;
      subject?: string;
      mode?: 'focus' | 'short_break' | 'long_break';
      duration_minutes?: number;
      date?: string;
    }) {
      try {
        const res = await apiFetch(`${API_BASE}/student/study-planner/sessions`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        const data = await handleResponse<any>(res);
        if (data?.session) {
          OfflineStorageEngine.syncStudyPlannerFromServer({ sessions: [data.session] });
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.recordStudyFocusSession(payload);
      }
    },

    async getMyArchives() {
      try {
        const res = await apiFetch(`${API_BASE}/student/archives`, {
          headers: getHeaders(),
        });
        return await handleResponse<{ archives: import('../types').StudentArchiveRecord[] }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getStudentOwnArchives();
      }
    },
  },

  // Built-in Support & Academic Assistant
  chatbot: {
    async getStatus(): Promise<{ published: boolean; mode: 'ai' | 'manual' }> {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return { published: false, mode: 'manual' };
      }
      try {
        const res = await fetchWithTimeout(`${API_BASE}/chatbot/status`, {
          method: 'GET',
          cache: 'no-store',
          headers: getHeaders(),
        }, 4000).catch(async () => {
          // Probe directly even if staticBackendUnavailable had latched earlier
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 4000);
          return await fetch(`${API_BASE}/chatbot/status`, {
            method: 'GET',
            cache: 'no-store',
            headers: getHeaders(),
            signal: controller.signal,
          }).finally(() => clearTimeout(timer));
        });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.includes('application/json')) {
          const data = await res.json();
          if (data?.ok) {
            staticBackendUnavailable = false;
            return {
              published: Boolean(data.published),
              mode: data.mode === 'ai' ? 'ai' : 'manual',
            };
          }
        }
      } catch {
        // Offline or unreachable
      }
      return { published: false, mode: 'manual' };
    },

    async trackOpen(payload: {
      sessionId: string;
      visitorName?: string;
      visitorEmail?: string;
      visitorPhone?: string;
      visitorStatus?: string;
    }): Promise<void> {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        const res = await fetch(`${API_BASE}/chatbot/open`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
          signal: controller.signal,
        }).finally(() => clearTimeout(timer));
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.includes('application/json')) {
          staticBackendUnavailable = false;
        }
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
      try {
        const res = await apiFetch(
          `${API_BASE}/chatbot/contact`,
          {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify(payload),
          },
          10000
        );
        return await handleResponse<{ success: boolean; contact: any }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.saveChatbotContact(payload);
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
      forceManual?: boolean;
    }): Promise<{ reply: string; timestamp: string; mode?: 'ai' | 'manual' }> {
      const buildManualResponse = () => {
        const me = OfflineStorageEngine.getMe();
        const db = OfflineStorageEngine.getDB();
        const role: 'TEACHER' | 'STUDENT' | 'GUEST' =
          me?.user?.role === 'TEACHER' ? 'TEACHER' : me?.user?.role === 'STUDENT' ? 'STUDENT' : 'GUEST';

        const reply = generateSmartChatbotReply({
          message: payload.message,
          history: payload.history,
          context: {
            role,
            name: me?.user?.name || payload.visitorName,
            academyName: me?.teacher?.academy_name || me?.student?.academy_name || 'Academiq',
            academyCode: me?.teacher?.academy_code || me?.student?.academy_code,
            className: me?.student?.class_name,
            visitorStatus: payload.visitorStatus,
            liveStats: {
              studentCount: db.students.length,
              classCount: db.classes.length,
              teacherCount: db.teachers.length,
              testCount: db.tests.length,
              materialCount: db.materials.length,
            },
          },
        });
        return { reply, timestamp: new Date().toISOString(), mode: 'manual' as const };
      };

      const isOfflineBrowser = typeof navigator !== 'undefined' && !navigator.onLine;
      if (isOfflineBrowser || payload.forceManual) {
        return buildManualResponse();
      }

      // Always attempt live server request directly (bypassing any stale staticBackendUnavailable latch)
      // so published apps never get trapped in Manual Mode.
      try {
        const res = await fetchWithTimeout(
          `${API_BASE}/chatbot/message`,
          {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify(payload),
          },
          28000
        ).catch(async (err) => {
          if (staticBackendUnavailable) {
            // Reset and retry direct fetch once in case staticBackendUnavailable latched earlier
            staticBackendUnavailable = false;
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 28000);
            return await fetch(`${API_BASE}/chatbot/message`, {
              method: 'POST',
              headers: getHeaders(),
              body: JSON.stringify(payload),
              signal: controller.signal,
            }).finally(() => clearTimeout(timer));
          }
          throw err;
        });
        const data = await handleResponse<{ reply: string; timestamp: string; mode?: 'ai' | 'manual' }>(res);
        return data;
      } catch (err: any) {
        // When offline, timed out, or backend unreachable/unpublished -> smoothly use Manual Mode
        if (err?.name === 'AbortError' || shouldUseOfflineFallback(err)) {
          return buildManualResponse();
        }
        throw err;
      }
    },
  },

  // Exclusive Platform Owner Admin Endpoints
  superAdmin: {
    async getOverview() {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/overview`, {
          headers: getHeaders(),
        });
        return await handleResponse<{ stats: any; recent_activity: any[] }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        const db = OfflineStorageEngine.getDB();
        const pwList = Array.isArray(db.password_updates) ? db.password_updates : [];
        return {
          stats: {
            total_schools: new Set(db.teachers.map((t) => t.academy_id || t.id)).size,
            total_teachers: db.teachers.length,
            total_students: db.students.length,
            total_classes: db.classes.length,
            total_tests: db.tests.length,
            total_materials: db.materials.length,
            password_updates_count: pwList.length,
            unread_password_updates_count: pwList.filter((p) => !p.seen_by_admin).length,
          },
          recent_activity: pwList.slice(0, 10).map((pu) => ({
            id: `act-pwupd-${pu.id}`,
            type: 'student',
            title: `Password Updated: ${pu.student_name} (${pu.class_name} - Sec ${pu.section})`,
            subtitle: `${pu.academy_name || 'School'} • ID: ${pu.student_id} • Updated Password: ${pu.updated_password}`,
            timestamp: pu.updated_at,
          })),
        };
      }
    },

    async getChatbotSessions() {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/chatbot-sessions`, {
          headers: getHeaders(),
        });
        return await handleResponse<{ sessions: any[]; contacts: any[] }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        let contacts: any[] = [];
        try {
          contacts = JSON.parse(localStorage.getItem('academiq_chatbot_contacts_v1') || '[]');
        } catch {
          contacts = [];
        }
        return { sessions: [], contacts };
      }
    },

    async markSessionReviewed(id: string, reviewed: boolean) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/chatbot-sessions/${id}/review`, {
          method: 'PATCH',
          headers: getHeaders(),
          body: JSON.stringify({ reviewed }),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return { success: true, id, reviewed };
      }
    },

    async deleteChatSession(id: string) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/chatbot-sessions/${id}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return { success: true };
      }
    },

    async getSchools() {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/schools`, {
          headers: getHeaders(),
        });
        return await handleResponse<{ schools: any[] }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        const db = OfflineStorageEngine.getDB();
        const suspended = new Set(db.suspended_academies || []);
        const byAcademy = new Map<string, any>();
        db.teachers.forEach((t) => {
          const aid = t.academy_id || t.id;
          if (!byAcademy.has(aid)) {
            byAcademy.set(aid, {
              academy_id: aid,
              academy_name: t.academy_name || t.institution || 'Academiq School',
              academy_code: t.academy_code || '',
              academy_logo: t.academy_logo || '',
              owner_name: t.name || 'Principal',
              owner_email: t.email || '',
              principal_name: t.school_profile?.principal_name || '',
              is_active: !suspended.has(aid),
              enabled_features: db.academy_features?.[aid] || [],
              teacher_ids: new Set<string>([aid]),
              counts: { teachers: 0, students: 0, materials: 0, tests: 0 },
            });
          }
          const grp = byAcademy.get(aid);
          grp.teacher_ids.add(t.id);
          grp.counts.teachers += 1;
        });
        return {
          schools: Array.from(byAcademy.values()).map((grp) => {
            const tIds = grp.teacher_ids as Set<string>;
            return {
              ...grp,
              teacher_ids: undefined,
              counts: {
                teachers: grp.counts.teachers,
                students: db.students.filter((s) => tIds.has(s.teacher_id)).length,
                materials: db.materials.filter((m) => tIds.has(m.teacher_id)).length,
                tests: db.tests.filter((tst) => tIds.has(tst.teacher_id)).length,
              },
            };
          }),
        };
      }
    },

    async getSchoolDetail(academyId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/schools/${academyId}`, {
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        const db = OfflineStorageEngine.getDB();
        const schoolTeachers = db.teachers.filter((t) => (t.academy_id || t.id) === academyId);
        const owner =
          schoolTeachers.find((t) => t.id === academyId) ||
          schoolTeachers.find((t) => t.role_in_academy === 'HEAD_TEACHER') ||
          schoolTeachers[0];
        const tIds = new Set([academyId, ...schoolTeachers.map((t) => t.id)]);
        const students = db.students.filter((s) => tIds.has(s.teacher_id));
        const suspended = new Set(db.suspended_academies || []);
        const enabledFeatures = db.academy_features?.[academyId] || [];

        return {
          school: {
            academy_id: academyId,
            academy_name: owner?.academy_name || owner?.institution || 'Academiq School',
            academy_code: owner?.academy_code || '',
            academy_logo: owner?.academy_logo || '',
            owner_name: owner?.name || '',
            owner_email: owner?.email || '',
            owner_phone: owner?.phone || '',
            is_active: !suspended.has(academyId),
            school_profile: owner?.school_profile || {},
            enabled_features: enabledFeatures,
          },
          enabled_features: enabledFeatures,
          teachers: schoolTeachers,
          students,
          classes: db.classes.filter((c) => tIds.has(c.teacher_id)),
          materials: db.materials.filter((m) => tIds.has(m.teacher_id)),
          assignments: db.assignments.filter((a) => tIds.has(a.teacher_id)),
          tests: db.tests.filter((tst) => tIds.has(tst.teacher_id)),
          announcements: db.announcements.filter((an) => tIds.has(an.teacher_id)),
          stats: {
            attendance_count: db.attendance.filter((at) => tIds.has(at.teacher_id)).length,
            marks_count: db.marks.filter((mk) => tIds.has(mk.teacher_id)).length,
            test_results_count: db.test_results.filter((tr) => tIds.has(tr.teacher_id)).length,
          },
        };
      }
    },

    async toggleSchoolStatus(academyId: string, is_active: boolean) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/schools/${academyId}/status`, {
          method: 'PATCH',
          headers: getHeaders(),
          body: JSON.stringify({ is_active }),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return { success: true, is_active };
      }
    },

    async updateSchoolFeatures(academyId: string, enabled_features: string[]) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/schools/${academyId}/features`, {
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
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return {
          success: true,
          academy_id: academyId,
          enabled_features,
          message: 'Features updated locally.',
        };
      }
    },

    async getUsers() {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/users`, {
          headers: getHeaders(),
        });
        return await handleResponse<{ members: any[] }>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        const db = OfflineStorageEngine.getDB();
        return { members: db.users.map(({ password_hash, ...u }) => u) };
      }
    },

    async toggleUserStatus(userId: string, is_active: boolean) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/users/${userId}/status`, {
          method: 'PATCH',
          headers: getHeaders(),
          body: JSON.stringify({ is_active }),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return { success: true, is_active };
      }
    },

    async getSchoolPreview(academyId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/schools/${academyId}/preview`, {
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return { academy_id: academyId };
      }
    },

    async resetUserPassword(userId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/users/${encodeURIComponent(userId)}/reset-password`, {
          method: 'POST',
          headers: getHeaders(),
        });
        const data = await handleResponse<{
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
        OfflineStorageEngine.clearStudentUpdatedPasswordLocal(userId);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.resetStudentPassword(userId) as any;
      }
    },

    async broadcast(payload: {
      target: 'all_users' | 'all_teachers' | 'all_students' | 'academy';
      academy_id?: string;
      title: string;
      message: string;
    }) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/broadcast`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return { success: true, message: 'Broadcast recorded locally.' };
      }
    },

    async updateSchoolBranding(academyId: string, payload: {
      principal_name?: string;
      branding_accent_color?: string;
      principal_signature_png?: string;
      official_stamp_png?: string;
      watermark_text?: string;
      stamp_label?: string;
    }) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/schools/${encodeURIComponent(academyId)}/branding`, {
          method: 'PUT',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        const data = await handleResponse<any>(res);
        OfflineStorageEngine.updateSchoolBranding(academyId, data?.school_profile || payload);
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.updateSchoolBranding(academyId, payload);
      }
    },

    async getHealthRadar() {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/health-radar`, {
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getPlatformHealthRadar();
      }
    },

    async exportVaultSnapshot() {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/vault/export`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any>(res);
        const offlineSnapshot = OfflineStorageEngine.exportVaultSnapshot();
        return {
          ...data,
          local_extras: offlineSnapshot.local_extras,
        };
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.exportVaultSnapshot();
      }
    },

    async restoreVaultSnapshot(payload: { db: any; local_extras?: Record<string, string> }, mode: 'replace' | 'merge' = 'replace') {
      const localRes = OfflineStorageEngine.restoreVaultSnapshot(payload, mode);
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/vault/restore`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({ db: payload.db, mode }),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return localRes;
      }
    },

    // Cross-School Peer Community Oversight & Moderation
    async getCommunities(params?: {
      academy_id?: string;
      class_name?: string;
      category?: string;
      search?: string;
    }) {
      try {
        const qs = buildQueryString(params);
        const res = await apiFetch(`${API_BASE}/super-admin/communities${qs}`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<{
          schools: Array<{ academy_id: string; academy_name: string; academy_code: string; post_count: number }>;
          classes: string[];
          posts: any[];
        }>(res);
        if (!params?.academy_id && !params?.class_name && !params?.category && !params?.search && Array.isArray(data.posts)) {
          OfflineStorageEngine.syncCommunityPostsFromServer(data.posts);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAdminCommunitiesFeed(params);
      }
    },

    async createCommunityPost(payload: any) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/communities`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.createCommunityPost(payload);
      }
    },

    async replyCommunityPost(postId: string, payload: { content?: string; attachments?: any[] }) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/communities/${postId}/reply`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.replyCommunityPost(postId, payload, true);
      }
    },

    async moderateCommunityPost(
      postId: string,
      patch: { is_pinned?: boolean; is_locked?: boolean; is_solved?: boolean }
    ) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/communities/${postId}/moderate`, {
          method: 'PATCH',
          headers: getHeaders(),
          body: JSON.stringify(patch),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.moderateCommunityPost(postId, patch);
      }
    },

    async deleteCommunityPost(postId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/communities/${postId}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteCommunityPost(postId);
      }
    },

    async deleteCommunityReply(postId: string, replyId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/communities/${postId}/replies/${replyId}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteCommunityReply(postId, replyId);
      }
    },

    async getGallery(params?: { academy_id?: string; class_name?: string; category?: string; search?: string }) {
      try {
        const qs = buildQueryString(params);
        const res = await apiFetch(`${API_BASE}/super-admin/gallery${qs}`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any>(res);
        if (!params?.academy_id && !params?.class_name && !params?.category && !params?.search && Array.isArray(data.photos)) {
          OfflineStorageEngine.syncGalleryFromServer(data.photos);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAdminGalleryFeed(params);
      }
    },

    async uploadGalleryPhoto(payload: any) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/gallery`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.uploadGalleryPhotos(payload, true);
      }
    },

    async deleteGalleryPhoto(photoId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/gallery/${photoId}`, {
          method: 'DELETE',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.deleteGalleryPhoto(photoId);
      }
    },

    // Super Admin Cross-School Academic Year Promotion & Archives
    async getPromotionPreview(academyId: string) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/schools/${encodeURIComponent(academyId)}/promotion/preview`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<any>(res);
        if (Array.isArray(data?.archives)) {
          OfflineStorageEngine.syncArchivesFromServer(data.archives);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getPromotionPreview(academyId);
      }
    },

    async executePromotion(
      academyId: string,
      payload: {
        from_class: string;
        to_class?: string;
        closing_academic_year?: string;
        next_academic_year?: string;
        archive_and_reset_active?: boolean;
        deactivate_graduated?: boolean;
        decisions?: any[];
      }
    ) {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/schools/${encodeURIComponent(academyId)}/promotion/execute`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        const data = await handleResponse<any>(res);
        if (data?.batch) {
          OfflineStorageEngine.syncArchivesFromServer([data.batch]);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.executePromotion(payload, academyId);
      }
    },

    async getPromotionArchives(academyId?: string) {
      try {
        const qs = academyId && academyId !== 'all' ? buildQueryString({ academy_id: academyId }) : '';
        const res = await apiFetch(`${API_BASE}/super-admin/promotion/archives${qs}`, {
          headers: getHeaders(),
        });
        const data = await handleResponse<{ archives: any[] }>(res);
        if (Array.isArray(data?.archives)) {
          OfflineStorageEngine.syncArchivesFromServer(data.archives);
        }
        return data;
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAdminArchives(academyId);
      }
    },

    // Super Admin Security & Feedback Oversight
    async getSecurityActivity(): Promise<{ user_summaries: any[]; history: LoginActivityEntry[] }> {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/security-activity`, {
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAdminSecurityActivity();
      }
    },

    async logoutAllUser(userId: string): Promise<{ success: boolean; user_id: string; session_version: number; message: string }> {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/users/${encodeURIComponent(userId)}/logout-all`, {
          method: 'POST',
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.adminLogoutAllUser(userId);
      }
    },

    async getFeedback(): Promise<{
      feedback: UserFeedbackItem[];
      counts: { total: number; open: number; reviewed: number; resolved: number };
    }> {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/feedback`, {
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAdminFeedback();
      }
    },

    async updateFeedback(
      id: string,
      payload: { status?: 'open' | 'reviewed' | 'resolved'; admin_note?: string }
    ): Promise<{ success: boolean; feedback: UserFeedbackItem }> {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/feedback/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: getHeaders(),
          body: JSON.stringify(payload),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.updateAdminFeedback(id, payload);
      }
    },

    async getPasswordUpdates(): Promise<{ updates: any[]; unread_count: number }> {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/password-updates`, {
          headers: getHeaders(),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.getAdminPasswordUpdates();
      }
    },

    async markPasswordUpdatesSeen(id?: string): Promise<{ success: boolean; unread_count: number }> {
      try {
        const res = await apiFetch(`${API_BASE}/super-admin/password-updates/mark-seen`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(id ? { id } : {}),
        });
        return await handleResponse<any>(res);
      } catch (err) {
        if (!shouldUseOfflineFallback(err)) throw err;
        return OfflineStorageEngine.markAdminPasswordUpdatesSeen(id);
      }
    },
  },
};
