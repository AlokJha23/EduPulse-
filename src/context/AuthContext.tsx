import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { User, TeacherProfile, StudentProfile, Role } from '../types';
import { api } from '../services/api';
import { initPersistentBrowserStorage, OfflineStorageEngine } from '../services/offlineStorage';
import { SchoolFeatureKey, normalizeFeatureKeys } from '../utils/featureFlags';

interface AuthContextType {
  user: User | null;
  teacher: TeacherProfile | null;
  student: StudentProfile | null;
  role: Role | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  mustChangePassword: boolean;
  unreadNotifsCount: number;
  enabledFeatures: SchoolFeatureKey[];
  authError: string | null;
  clearAuthError: () => void;
  hasFeature: (feature: SchoolFeatureKey) => boolean;
  resetPassword: (email: string) => Promise<void>;
  loginTeacher: (identifier: string, pass: string) => Promise<void>;
  signupTeacher: (payload: any) => Promise<void>;
  loginStudent: (identifier: string, pass: string) => Promise<void>;
  logout: () => Promise<void>;
  logoutAllDevices: () => Promise<void>;
  changePassword: (payload: { current_password?: string; new_password: string; confirm_password?: string }) => Promise<void>;
  refreshAuth: () => Promise<void>;
  setMustChangePassword: (val: boolean) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [teacher, setTeacher] = useState<TeacherProfile | null>(null);
  const [student, setStudent] = useState<StudentProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [mustChangePassword, setMustChangePassword] = useState<boolean>(false);
  const [unreadNotifsCount, setUnreadNotifsCount] = useState<number>(0);
  const [enabledFeatures, setEnabledFeatures] = useState<SchoolFeatureKey[]>([]);
  const [authError, setAuthError] = useState<string | null>(null);
  const authSeqRef = useRef<number>(0);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  // Clears ONLY the active login session token — NEVER deletes school/student/teacher stored data
  const clearSessionState = useCallback(() => {
    try {
      localStorage.removeItem('edupulse_token');
      localStorage.removeItem('edupulse_auth_state');
    } catch {
      // ignore
    }
    setUser(null);
    setTeacher(null);
    setStudent(null);
    setMustChangePassword(false);
    setUnreadNotifsCount(0);
    setEnabledFeatures([]);
  }, []);

  const refreshAuth = useCallback(async () => {
    const token = localStorage.getItem('edupulse_token');
    if (!token || token === 'null' || token === 'undefined') {
      clearSessionState();
      setIsLoading(false);
      return;
    }

    const seq = ++authSeqRef.current;
    try {
      const data = await api.getMe();
      if (seq !== authSeqRef.current) return;
      if (data?.user) {
        OfflineStorageEngine.upsertAuthenticatedSnapshot(data);
        setUser(data.user);
        setTeacher(data.teacher || null);
        setStudent(data.student || null);
        setMustChangePassword(!!data.must_change_password);
        setUnreadNotifsCount(data.unreadNotifications || 0);
        setEnabledFeatures(normalizeFeatureKeys(data.enabled_features));
      } else {
        clearSessionState();
      }
    } catch (err: any) {
      if (seq !== authSeqRef.current) return;
      console.warn('Session expired or invalid:', err);
      const status = err?.status;
      if (!status || status === 401 || status === 403 || status === 404) {
        clearSessionState();
      }
    } finally {
      if (seq === authSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [clearSessionState]);

  const syncUnreadNotifications = useCallback(async () => {
    const token = localStorage.getItem('edupulse_token');
    if (!token || token === 'null' || token === 'undefined') return;
    try {
      const list = await api.getNotifications();
      if (Array.isArray(list)) {
        setUnreadNotifsCount(list.filter((n: any) => !n.is_read).length);
      }
    } catch {
      // Ignore background sync errors
    }
  }, []);

  // Listen for auth expiration events & cross-tab token removal
  useEffect(() => {
    const handleAuthExpired = () => {
      authSeqRef.current += 1;
      clearSessionState();
      setIsLoading(false);
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'edupulse_token' && !e.newValue) {
        handleAuthExpired();
      }
    };
    window.addEventListener('academiq:auth-expired', handleAuthExpired);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('academiq:auth-expired', handleAuthExpired);
      window.removeEventListener('storage', handleStorage);
    };
  }, [clearSessionState]);

  useEffect(() => {
    if (!user) return;
    const handleNotifEvent = () => {
      syncUnreadNotifications();
    };
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncUnreadNotifications();
        refreshAuth();
      }
    };
    window.addEventListener('academiq:notifications-updated', handleNotifEvent);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncUnreadNotifications();
      }
    }, 15000);

    return () => {
      window.removeEventListener('academiq:notifications-updated', handleNotifEvent);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(interval);
    };
  }, [user, syncUnreadNotifications, refreshAuth]);

  // Hydrate durable IndexedDB storage first, then restore active JWT session if signed in
  useEffect(() => {
    let active = true;
    (async () => {
      await initPersistentBrowserStorage().catch(() => {});
      if (!active) return;
      await refreshAuth();
    })();
    return () => {
      active = false;
    };
  }, [refreshAuth]);

  const resetPassword = async (_email: string) => {
    throw new Error(
      'External email reset is disabled in API-free mode. Please ask your School Principal or Platform Administrator to reset your temporary password.'
    );
  };

  const loginTeacher = async (identifier: string, pass: string) => {
    setAuthError(null);
    authSeqRef.current += 1;
    const res = await api.teacherLogin(identifier.trim(), pass);
    if (!res?.token) {
      throw new Error('Authentication token missing from server response.');
    }
    authSeqRef.current += 1;
    localStorage.setItem('edupulse_token', res.token);
    try {
      localStorage.setItem('edupulse_auth_state', JSON.stringify(res));
    } catch {
      // ignore
    }
    setUser(res.user);
    setTeacher(res.teacher || null);
    setStudent(null);
    setMustChangePassword(!!res.must_change_password);
    setEnabledFeatures(normalizeFeatureKeys(res.enabled_features));
    syncUnreadNotifications();
  };

  const signupTeacher = async (payload: any) => {
    setAuthError(null);
    if (!payload.faculty_passcode) {
      throw new Error('Security Gate: Faculty Authorization Passcode is required to register as a Teacher.');
    }
    await api.verifyTeacherPasscode(payload.faculty_passcode);

    authSeqRef.current += 1;
    const res = await api.teacherSignup(payload);
    if (!res?.token) {
      throw new Error('Authentication token missing from server response.');
    }
    authSeqRef.current += 1;
    localStorage.setItem('edupulse_token', res.token);
    try {
      localStorage.setItem('edupulse_auth_state', JSON.stringify(res));
    } catch {
      // ignore
    }
    setUser(res.user);
    setTeacher(res.teacher || null);
    setStudent(null);
    setMustChangePassword(false);
    setEnabledFeatures(normalizeFeatureKeys(res.enabled_features));
    syncUnreadNotifications();
  };

  const loginStudent = async (identifier: string, pass: string) => {
    setAuthError(null);
    authSeqRef.current += 1;
    const res = await api.studentLogin(identifier.trim(), pass);
    if (!res?.token) {
      throw new Error('Authentication token missing from server response.');
    }
    authSeqRef.current += 1;
    localStorage.setItem('edupulse_token', res.token);
    try {
      localStorage.setItem('edupulse_auth_state', JSON.stringify(res));
    } catch {
      // ignore
    }
    setUser(res.user);
    setStudent(res.student || null);
    setTeacher(null);
    setMustChangePassword(!!res.must_change_password);
    setEnabledFeatures(normalizeFeatureKeys(res.enabled_features));
    syncUnreadNotifications();
  };

  // Sign out ends the current session cleanly while keeping all saved database records permanently intact
  const logout = async () => {
    authSeqRef.current += 1;
    clearSessionState();
  };

  // Sign out from all active devices & browsers by bumping server/local session_version
  const logoutAllDevices = async () => {
    authSeqRef.current += 1;
    try {
      await api.logoutAllDevices();
    } catch {
      // Even if network call fails cleanly after revoking local token, ensure session clears
    } finally {
      clearSessionState();
    }
  };

  const changePassword = async (payload: {
    current_password?: string;
    new_password: string;
    confirm_password?: string;
  }) => {
    await api.changePassword(payload);
    setMustChangePassword(false);
    if (user) {
      setUser({ ...user, must_change_password: false });
    }
  };

  const role = user ? user.role : null;
  const isAuthenticated = !!user;
  const hasFeature = useCallback(
    (feature: SchoolFeatureKey) => enabledFeatures.includes(feature),
    [enabledFeatures]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        teacher,
        student,
        role,
        isAuthenticated,
        isLoading,
        mustChangePassword,
        unreadNotifsCount,
        enabledFeatures,
        authError,
        clearAuthError,
        hasFeature,
        resetPassword,
        loginTeacher,
        signupTeacher,
        loginStudent,
        logout,
        logoutAllDevices,
        changePassword,
        refreshAuth,
        setMustChangePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
