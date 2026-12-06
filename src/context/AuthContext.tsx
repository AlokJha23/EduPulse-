import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { User, TeacherProfile, StudentProfile, Role } from '../types';
import { api } from '../services/api';
import { auth, googleAuthProvider } from '../lib/firebase';
import { SchoolFeatureKey, normalizeFeatureKeys } from '../utils/featureFlags';
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  User as FirebaseUser,
} from 'firebase/auth';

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
  hasFeature: (feature: SchoolFeatureKey) => boolean;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signupWithEmail: (payload: {
    email: string;
    pass: string;
    name: string;
    subject?: string;
    institution?: string;
  }) => Promise<void>;
  loginTeacher: (identifier: string, pass: string) => Promise<void>;
  signupTeacher: (payload: any) => Promise<void>;
  loginStudent: (identifier: string, pass: string) => Promise<void>;
  logout: () => Promise<void>;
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
  const authSeqRef = useRef<number>(0);

  const clearSessionState = useCallback(() => {
    try {
      localStorage.removeItem('edupulse_token');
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
      setUser(data.user);
      setTeacher(data.teacher || null);
      setStudent(data.student || null);
      setMustChangePassword(!!data.must_change_password);
      setUnreadNotifsCount(data.unreadNotifications || 0);
      setEnabledFeatures(normalizeFeatureKeys(data.enabled_features));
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

  // Listen to Firebase auth state changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser: FirebaseUser | null) => {
      if (firebaseUser) {
        const seq = ++authSeqRef.current;
        try {
          const idToken = await firebaseUser.getIdToken();
          if (seq !== authSeqRef.current) return;
          localStorage.setItem('edupulse_token', idToken);
          const data = await api.getMe();
          if (seq !== authSeqRef.current) return;
          const resolvedUser = data.user
            ? { ...data.user, email: data.user.email || firebaseUser.email || '' }
            : null;
          setUser(resolvedUser);
          setTeacher(data.teacher || null);
          setStudent(data.student || null);
          setMustChangePassword(!!data.must_change_password);
          setUnreadNotifsCount(data.unreadNotifications || 0);
          setEnabledFeatures(normalizeFeatureKeys(data.enabled_features));
        } catch (err) {
          console.warn('Error fetching profile with Firebase token:', err);
        } finally {
          if (seq === authSeqRef.current) {
            setIsLoading(false);
          }
        }
      } else {
        // If not logged in via Firebase, check if custom token exists (e.g. student session)
        refreshAuth();
      }
    });

    return () => unsubscribe();
  }, [refreshAuth]);

  // 1. Google Sign-In (Firebase Auth)
  const loginWithGoogle = async () => {
    setIsLoading(true);
    authSeqRef.current += 1;
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const token = await cred.user.getIdToken();
      authSeqRef.current += 1;
      localStorage.setItem('edupulse_token', token);
      const data = await api.getMe();
      const resolvedUser = data.user
        ? { ...data.user, email: data.user.email || cred.user.email || '' }
        : null;
      setUser(resolvedUser);
      setTeacher(data.teacher || null);
      setStudent(data.student || null);
      setMustChangePassword(false);
      setUnreadNotifsCount(data.unreadNotifications || 0);
      setEnabledFeatures(normalizeFeatureKeys(data.enabled_features));
    } catch (err: any) {
      console.error('Google sign-in error:', err);
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  // 2. Email & Password Sign-In (Firebase Auth with database fallback)
  const loginWithEmail = async (email: string, pass: string) => {
    setIsLoading(true);
    authSeqRef.current += 1;
    try {
      const cred = await signInWithEmailAndPassword(auth, email, pass);
      const token = await cred.user.getIdToken();
      authSeqRef.current += 1;
      localStorage.setItem('edupulse_token', token);
      const data = await api.getMe();
      const resolvedUser = data.user
        ? { ...data.user, email: data.user.email || cred.user.email || email.trim().toLowerCase() }
        : null;
      setUser(resolvedUser);
      setTeacher(data.teacher || null);
      setStudent(data.student || null);
      setMustChangePassword(false);
      setUnreadNotifsCount(data.unreadNotifications || 0);
      setEnabledFeatures(normalizeFeatureKeys(data.enabled_features));
    } catch (firebaseErr: any) {
      // If user was created via traditional credentials, fallback to teacher login API
      console.info('Trying database credentials fallback for teacher login...');
      try {
        const res = await api.teacherLogin(email, pass);
        authSeqRef.current += 1;
        localStorage.setItem('edupulse_token', res.token);
        setUser(res.user);
        setTeacher(res.teacher || null);
        setStudent(null);
        setMustChangePassword(!!res.must_change_password);
        setEnabledFeatures(normalizeFeatureKeys(res.enabled_features));
        syncUnreadNotifications();
      } catch (dbErr: any) {
        if (dbErr?.message && (dbErr.message.includes('Incorrect password') || dbErr.message.includes('deactivated'))) {
          throw dbErr;
        }
        throw firebaseErr;
      }
    } finally {
      setIsLoading(false);
    }
  };

  const resetPassword = async (email: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Please enter a valid registered email address.');
    }
    await sendPasswordResetEmail(auth, cleanEmail);
  };

  // 3. Email & Password Sign-Up (Firebase Auth + Cloud SQL Teacher Record)
  const signupWithEmail = async (payload: {
    email: string;
    pass: string;
    name: string;
    subject?: string;
    institution?: string;
  }) => {
    setIsLoading(true);
    authSeqRef.current += 1;
    try {
      const cred = await createUserWithEmailAndPassword(auth, payload.email, payload.pass);
      if (payload.name && cred.user) {
        await updateProfile(cred.user, { displayName: payload.name });
      }
      const token = await cred.user.getIdToken();
      authSeqRef.current += 1;
      localStorage.setItem('edupulse_token', token);

      // Register profile details on backend
      const data = await api.getMe();
      setUser(data.user);
      setTeacher(data.teacher || null);
      setStudent(null);
      setMustChangePassword(false);
      setEnabledFeatures(normalizeFeatureKeys(data.enabled_features));
    } catch (firebaseErr: any) {
      console.info('Firebase signup note, trying backend registration fallback...', firebaseErr);
      try {
        const res = await api.teacherSignup({
          teacher_id: payload.email.split('@')[0].replace(/[^a-zA-Z0-9]/g, ''),
          name: payload.name,
          email: payload.email,
          password: payload.pass,
          confirm_password: payload.pass,
          subject: payload.subject || 'General Academics',
          institution: payload.institution || 'Academiq Academy',
        });
        authSeqRef.current += 1;
        localStorage.setItem('edupulse_token', res.token);
        setUser(res.user);
        setTeacher(res.teacher || null);
        setStudent(null);
        setMustChangePassword(false);
        setEnabledFeatures(normalizeFeatureKeys(res.enabled_features));
      } catch (dbErr) {
        throw firebaseErr;
      }
    } finally {
      setIsLoading(false);
    }
  };

  const loginTeacher = async (identifier: string, pass: string) => {
    // If identifier is an email, try Firebase first
    if (identifier.includes('@')) {
      return loginWithEmail(identifier, pass);
    }
    authSeqRef.current += 1;
    const res = await api.teacherLogin(identifier, pass);
    if (!res?.token) {
      throw new Error('Authentication token missing from server response.');
    }
    authSeqRef.current += 1;
    localStorage.setItem('edupulse_token', res.token);
    setUser(res.user);
    setTeacher(res.teacher || null);
    setStudent(null);
    setMustChangePassword(!!res.must_change_password);
    setEnabledFeatures(normalizeFeatureKeys(res.enabled_features));
    syncUnreadNotifications();
  };

  const signupTeacher = async (payload: any) => {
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
    setUser(res.user);
    setTeacher(res.teacher || null);
    setStudent(null);
    setMustChangePassword(false);
    setEnabledFeatures(normalizeFeatureKeys(res.enabled_features));
    syncUnreadNotifications();
  };

  const loginStudent = async (identifier: string, pass: string) => {
    authSeqRef.current += 1;
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch {
        // Ignore Firebase sign-out warning
      }
      authSeqRef.current += 1;
    }
    const res = await api.studentLogin(identifier, pass);
    if (!res?.token) {
      throw new Error('Authentication token missing from server response.');
    }
    authSeqRef.current += 1;
    localStorage.setItem('edupulse_token', res.token);
    setUser(res.user);
    setStudent(res.student || null);
    setTeacher(null);
    setMustChangePassword(!!res.must_change_password);
    setEnabledFeatures(normalizeFeatureKeys(res.enabled_features));
    syncUnreadNotifications();
  };

  const logout = async () => {
    authSeqRef.current += 1;
    clearSessionState();
    try {
      await signOut(auth);
    } catch {
      // Ignore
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
        hasFeature,
        loginWithGoogle,
        loginWithEmail,
        resetPassword,
        signupWithEmail,
        loginTeacher,
        signupTeacher,
        loginStudent,
        logout,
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

