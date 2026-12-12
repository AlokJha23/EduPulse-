import {
  User,
  TeacherProfile,
  StudentProfile,
  ClassGroup,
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
  DashboardStats,
  QuestionBankItem,
  LeaveRequest,
  PtmSchedule,
  AdmitCardConfig,
  CommunityPost,
  CommunityReply,
  GalleryPhoto,
  StudentBadgeAward,
  BadgeCategory,
  StudyExamTarget,
  StudyChecklistTask,
  StudyFocusSession,
  AcademicArchiveBatch,
  LoginActivityEntry,
  UserFeedbackItem,
  StudentPasswordUpdateLog,
} from '../types';
import { isSuperAdminEmail } from '../utils/rbac';
import {
  archivePreviousHoldersIfNeeded,
  BADGE_PRESETS,
  buildClassmatesDirectory,
  buildStudentLeaderboardEntries,
  isSameClassName,
  rankClassEntries,
  syncClassMilestoneBadges,
} from '../utils/gamificationEngine';
import {
  buildStudyPlannerPayload,
  generateSmartDailyStudyPlan,
  getLocalDateKey,
} from '../utils/studyPlannerEngine';
import {
  buildPromotionPreviewData,
  executeAcademicPromotion,
} from '../utils/promotionEngine';
import { generateSmartQuestionsOffline } from '../utils/smartQuestionGenerator';
import { ALL_SCHOOL_FEATURE_KEYS } from '../utils/featureFlags';
import { computePlatformHealthRadar } from '../utils/healthRadarEngine';
import { verifyFacultyPasscodeDigest } from '../utils/security';

const STORAGE_KEY = 'edupulse_db_clean_v6';
const IDB_NAME = 'academiq_persistent_db_v1';
const IDB_STORE = 'kv';
const IDB_KEY = 'main_database';

export interface LocalDatabase {
  users: User[];
  teachers: TeacherProfile[];
  students: StudentProfile[];
  classes: ClassGroup[];
  materials: StudyMaterial[];
  assignments: Assignment[];
  submissions: AssignmentSubmission[];
  tests: Test[];
  test_results: TestResult[];
  marks: AcademicMarkEntry[];
  announcements: Announcement[];
  notifications: NotificationItem[];
  doubts: Doubt[];
  bookmarks: { id: string; student_id: string; material_id: string }[];
  attendance: AttendanceRecord[];
  question_bank: QuestionBankItem[];
  leave_requests: LeaveRequest[];
  ptm_schedules: PtmSchedule[];
  admit_card_configs: AdmitCardConfig[];
  faculty_memos?: any[];
  test_questions?: any[];
  chat_contacts?: any[];
  chat_sessions?: any[];
  community_posts?: CommunityPost[];
  gallery_photos?: GalleryPhoto[];
  badge_awards?: StudentBadgeAward[];
  study_exams?: StudyExamTarget[];
  study_tasks?: StudyChecklistTask[];
  study_sessions?: StudyFocusSession[];
  academic_archives?: AcademicArchiveBatch[];
  suspended_academies?: string[];
  academy_features?: Record<string, string[]>;
  login_activities?: LoginActivityEntry[];
  feedback_reports?: UserFeedbackItem[];
  password_updates?: StudentPasswordUpdateLog[];
}

export const DEFAULT_DB: LocalDatabase = {
  users: [],
  teachers: [],
  students: [],
  classes: [],
  materials: [],
  assignments: [],
  submissions: [],
  tests: [],
  test_results: [],
  marks: [],
  announcements: [],
  notifications: [],
  doubts: [],
  bookmarks: [],
  attendance: [],
  question_bank: [],
  leave_requests: [],
  ptm_schedules: [],
  admit_card_configs: [],
  faculty_memos: [],
  test_questions: [],
  chat_contacts: [],
  chat_sessions: [],
  community_posts: [],
  gallery_photos: [],
  badge_awards: [],
  study_exams: [],
  study_tasks: [],
  study_sessions: [],
  academic_archives: [],
  suspended_academies: [],
  academy_features: {},
  login_activities: [],
  feedback_reports: [],
  password_updates: [],
};

function normalizeLocalDB(parsed: any): LocalDatabase {
  const subs = Array.isArray(parsed?.submissions)
    ? parsed.submissions
    : Array.isArray(parsed?.assignment_submissions)
    ? parsed.assignment_submissions
    : [];
  return {
    users: Array.isArray(parsed?.users) ? parsed.users : [],
    teachers: Array.isArray(parsed?.teachers) ? parsed.teachers : [],
    students: Array.isArray(parsed?.students) ? parsed.students : [],
    classes: Array.isArray(parsed?.classes) ? parsed.classes : [],
    materials: Array.isArray(parsed?.materials) ? parsed.materials : [],
    assignments: Array.isArray(parsed?.assignments) ? parsed.assignments : [],
    submissions: subs,
    tests: Array.isArray(parsed?.tests) ? parsed.tests : [],
    test_results: Array.isArray(parsed?.test_results) ? parsed.test_results : [],
    marks: Array.isArray(parsed?.marks) ? parsed.marks : [],
    announcements: Array.isArray(parsed?.announcements) ? parsed.announcements : [],
    notifications: Array.isArray(parsed?.notifications) ? parsed.notifications : [],
    doubts: Array.isArray(parsed?.doubts) ? parsed.doubts : [],
    bookmarks: Array.isArray(parsed?.bookmarks) ? parsed.bookmarks : [],
    attendance: Array.isArray(parsed?.attendance) ? parsed.attendance : [],
    question_bank: Array.isArray(parsed?.question_bank) ? parsed.question_bank : [],
    leave_requests: Array.isArray(parsed?.leave_requests) ? parsed.leave_requests : [],
    ptm_schedules: Array.isArray(parsed?.ptm_schedules) ? parsed.ptm_schedules : [],
    admit_card_configs: Array.isArray(parsed?.admit_card_configs) ? parsed.admit_card_configs : [],
    faculty_memos: Array.isArray(parsed?.faculty_memos) ? parsed.faculty_memos : [],
    test_questions: Array.isArray(parsed?.test_questions) ? parsed.test_questions : [],
    chat_contacts: Array.isArray(parsed?.chat_contacts) ? parsed.chat_contacts : [],
    chat_sessions: Array.isArray(parsed?.chat_sessions) ? parsed.chat_sessions : [],
    community_posts: Array.isArray(parsed?.community_posts) ? parsed.community_posts : [],
    gallery_photos: Array.isArray(parsed?.gallery_photos) ? parsed.gallery_photos : [],
    badge_awards: Array.isArray(parsed?.badge_awards) ? parsed.badge_awards : [],
    study_exams: Array.isArray(parsed?.study_exams) ? parsed.study_exams : [],
    study_tasks: Array.isArray(parsed?.study_tasks) ? parsed.study_tasks : [],
    study_sessions: Array.isArray(parsed?.study_sessions) ? parsed.study_sessions : [],
    academic_archives: Array.isArray(parsed?.academic_archives) ? parsed.academic_archives : [],
    suspended_academies: Array.isArray(parsed?.suspended_academies) ? parsed.suspended_academies : [],
    academy_features:
      parsed?.academy_features && typeof parsed.academy_features === 'object' ? parsed.academy_features : {},
    login_activities: Array.isArray(parsed?.login_activities) ? parsed.login_activities : [],
    feedback_reports: Array.isArray(parsed?.feedback_reports) ? parsed.feedback_reports : [],
    password_updates: Array.isArray(parsed?.password_updates) ? parsed.password_updates : [],
  };
}

let memoryDB: LocalDatabase | null = null;
let idbHydrated = false;

function openPersistentIDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetDatabase(): Promise<LocalDatabase | null> {
  const idb = await openPersistentIDB();
  if (!idb) return null;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const getReq = store.get(IDB_KEY);
      getReq.onsuccess = () => {
        idb.close();
        if (getReq.result && typeof getReq.result === 'object') {
          resolve(normalizeLocalDB(getReq.result));
        } else {
          resolve(null);
        }
      };
      getReq.onerror = () => {
        idb.close();
        resolve(null);
      };
    } catch {
      idb.close();
      resolve(null);
    }
  });
}

async function idbPutDatabase(data: LocalDatabase): Promise<void> {
  const idb = await openPersistentIDB();
  if (!idb) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(data, IDB_KEY);
      tx.oncomplete = () => {
        idb.close();
        resolve();
      };
      tx.onerror = () => {
        idb.close();
        resolve();
      };
    } catch {
      idb.close();
      resolve();
    }
  });
}

function hasAnyRecords(d: LocalDatabase): boolean {
  return (
    d.users.length > 0 ||
    d.teachers.length > 0 ||
    d.students.length > 0 ||
    d.classes.length > 0 ||
    d.materials.length > 0 ||
    d.tests.length > 0 ||
    d.marks.length > 0
  );
}

// Request durable browser storage & hydrate memory cache from IndexedDB on boot
export async function initPersistentBrowserStorage(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      void navigator.storage.persist().catch(() => {});
    }
  } catch {
    // ignore
  }
  if (idbHydrated) return;
  idbHydrated = true;

  const idbData = await idbGetDatabase();
  const lsData = readFromLocalStorageOnly();

  if (idbData && hasAnyRecords(idbData)) {
    if (!hasAnyRecords(lsData) || idbData.users.length >= lsData.users.length) {
      memoryDB = idbData;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(idbData));
      } catch {
        // Ignore 5MB localStorage quota overflow — IndexedDB holds the full dataset
      }
      return;
    }
  }

  if (hasAnyRecords(lsData)) {
    memoryDB = lsData;
    await idbPutDatabase(lsData);
  }
}

function readFromLocalStorageOnly(): LocalDatabase {
  if (typeof window === 'undefined') return normalizeLocalDB({});
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return normalizeLocalDB({});
    return normalizeLocalDB(JSON.parse(raw));
  } catch {
    return normalizeLocalDB({});
  }
}

function hashLocalSecret(plain: string): string {
  // Deterministic non-plaintext local verifier (two independent 32-bit FNV-1a passes)
  const salt = 'academiq_local_v1:';
  const input = salt + plain;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `localhash_v1:${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}

function verifyLocalSecret(plain: string, storedHash?: string): boolean {
  if (!storedHash) return true;
  if (storedHash.startsWith('localhash_v1:')) {
    return hashLocalSecret(plain) === storedHash;
  }
  return storedHash === plain;
}

// Clean legacy sample storage keys once
(function cleanupLegacyStorage() {
  if (typeof window === 'undefined') return;
  try {
    const legacyKeys = [
      'edupulse_local_db',
      'edupulse_local_db_v2',
      'edupulse_db_v1',
      'edupulse_db_v2',
      'edupulse_db_v3',
      'edupulse_db_clean_v4',
      'edupulse_db_clean_v5',
    ];
    legacyKeys.forEach((k) => localStorage.removeItem(k));
    void initPersistentBrowserStorage();
  } catch {
    // Ignore
  }
})();

function getStorageDB(): LocalDatabase {
  if (typeof window === 'undefined') return normalizeLocalDB({});
  if (memoryDB) return memoryDB;
  const loaded = readFromLocalStorageOnly();
  memoryDB = loaded;
  return loaded;
}

function saveStorageDB(db: LocalDatabase) {
  if (typeof window === 'undefined') return;
  const normalized = normalizeLocalDB(db);
  memoryDB = normalized;
  void idbPutDatabase(normalized);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch (e) {
    // If localStorage hits 5MB quota due to large attachments, IndexedDB already persisted it safely
    console.warn('LocalStorage quota notice (data safely persisted in IndexedDB):', e);
  }
}

function normStr(val?: string | null): string {
  return typeof val === 'string' ? val.trim().toLowerCase().replace(/\s+/g, ' ') : '';
}

function normSec(val?: string | null): string {
  return normStr(val).replace(/^section\s+/i, '');
}

function isAllVal(val?: string | null): boolean {
  const n = normStr(val);
  return n === '' || n === 'all' || n === 'all classes' || n === 'all sections' || n === 'all_classes';
}

function getClientDeviceSummary(): {
  browser: string;
  os: string;
  device_type: 'Mobile' | 'Tablet' | 'Desktop';
  device_label: string;
  ip_address: string;
} {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const low = ua.toLowerCase();
  let browser = 'Web Browser';
  if (low.includes('edg/')) browser = 'Edge';
  else if (low.includes('opr/') || low.includes('opera')) browser = 'Opera';
  else if (low.includes('chrome/') && !low.includes('edg/')) browser = 'Chrome';
  else if (low.includes('firefox/')) browser = 'Firefox';
  else if (low.includes('safari/') && !low.includes('chrome/')) browser = 'Safari';

  let os = 'Unknown OS';
  if (low.includes('iphone') || low.includes('ipad') || low.includes('ipod')) os = 'iOS';
  else if (low.includes('android')) os = 'Android';
  else if (low.includes('windows')) os = 'Windows';
  else if (low.includes('mac os') || low.includes('macintosh')) os = 'macOS';
  else if (low.includes('linux')) os = 'Linux';

  let device_type: 'Mobile' | 'Tablet' | 'Desktop' = 'Desktop';
  if (low.includes('ipad') || low.includes('tablet')) device_type = 'Tablet';
  else if (low.includes('mobile') || low.includes('iphone') || low.includes('android')) device_type = 'Mobile';

  return {
    browser,
    os,
    device_type,
    device_label: `${browser} on ${os} (${device_type})`,
    ip_address: 'Local Device',
  };
}

export const OfflineStorageEngine = {
  getDB(): LocalDatabase {
    return getStorageDB();
  },

  saveDB(db: LocalDatabase) {
    saveStorageDB(db);
  },

  // Mirror authenticated server user/profile into durable local storage so it works offline & survives logout
  upsertAuthenticatedSnapshot(authRes: any, plainPassword?: string) {
    if (!authRes?.user) return;
    const db = getStorageDB();
    const u = authRes.user as User;
    const existingUIdx = db.users.findIndex((item) => item.id === u.id || (u.email && item.email?.toLowerCase() === u.email.toLowerCase()));
    const passwordHash = plainPassword ? hashLocalSecret(plainPassword) : (existingUIdx >= 0 ? db.users[existingUIdx].password_hash : '');
    const storedUser: User = {
      ...u,
      password_hash: passwordHash,
    };
    if (existingUIdx >= 0) {
      db.users[existingUIdx] = { ...db.users[existingUIdx], ...storedUser };
    } else {
      db.users.push(storedUser);
    }

    if (authRes.teacher) {
      const t = authRes.teacher as TeacherProfile;
      const tIdx = db.teachers.findIndex((item) => item.id === t.id || item.user_id === t.user_id);
      if (tIdx >= 0) {
        db.teachers[tIdx] = { ...db.teachers[tIdx], ...t };
      } else {
        db.teachers.push(t);
      }
    }

    if (authRes.student) {
      const s = authRes.student as StudentProfile;
      const sIdx = db.students.findIndex((item) => item.id === s.id || item.user_id === s.user_id);
      if (sIdx >= 0) {
        db.students[sIdx] = { ...db.students[sIdx], ...s };
      } else {
        db.students.push(s);
      }
    }

    if (authRes.last_login_at || authRes.session_id) {
      if (!Array.isArray(db.login_activities)) db.login_activities = [];
      const dev = getClientDeviceSummary();
      const entryId = authRes.session_id || `sess-sync-${Date.now()}`;
      if (!db.login_activities.some((a) => a.id === entryId)) {
        const upperRole = String(u.role || '').toUpperCase();
        db.login_activities.unshift({
          id: entryId,
          user_id: u.id,
          role: isSuperAdminEmail(u.email) ? 'ADMIN' : upperRole === 'TEACHER' ? 'TEACHER' : 'STUDENT',
          user_name: u.name,
          user_email: u.email,
          login_id: authRes.teacher?.teacher_id || authRes.student?.student_id || u.email,
          academy_id: authRes.teacher?.academy_id || authRes.teacher?.id || authRes.student?.teacher_id,
          academy_name: authRes.teacher?.academy_name || authRes.teacher?.institution || authRes.student?.academy_name,
          device_label: dev.device_label,
          browser: dev.browser,
          os: dev.os,
          device_type: dev.device_type,
          ip_address: 'Synced Session',
          auth_method: 'password',
          session_version: u.session_version || 1,
          revoked: false,
          logged_in_at: authRes.last_login_at || u.last_login_at || new Date().toISOString(),
        });
        db.login_activities = db.login_activities.slice(0, 400);
      }
    }

    saveStorageDB(db);
  },

  syncCollectionFromServer<K extends keyof LocalDatabase>(key: K, items: LocalDatabase[K]) {
    if (!Array.isArray(items)) return;
    const db = getStorageDB();
    const existing = Array.isArray(db[key]) ? (db[key] as any[]) : [];
    const byId = new Map<string, any>();
    existing.forEach((item) => {
      if (item && item.id) byId.set(String(item.id), item);
    });
    (items as any[]).forEach((item) => {
      if (item && item.id) {
        const merged = { ...(byId.get(String(item.id)) || {}), ...item };
        if (key === 'students' && !('student_updated_password' in item)) {
          delete merged.student_updated_password;
          delete merged.password_updated_at;
        }
        byId.set(String(item.id), merged);
      }
    });
    (db as any)[key] = Array.from(byId.values());
    saveStorageDB(db);
  },

  exportBackupJSON(): string {
    return JSON.stringify(getStorageDB(), null, 2);
  },

  importBackupJSON(jsonString: string) {
    const parsed = JSON.parse(jsonString);
    const normalized = normalizeLocalDB(parsed);
    saveStorageDB(normalized);
    return normalized;
  },

  // Auth Operations
  login(identifier: string, password?: string) {
    const db = getStorageDB();
    const idClean = identifier.trim().toLowerCase();

    // Check teacher
    const teacher = db.teachers.find(
      (t) =>
        t.teacher_id.toLowerCase() === idClean ||
        t.email.toLowerCase() === idClean
    );

    if (teacher) {
      const user = db.users.find((u) => u.id === teacher.user_id);
      if (user) {
        if (password && user.password_hash && !verifyLocalSecret(password, user.password_hash)) {
          throw new Error('Incorrect password. Please try again.');
        }
        const now = new Date().toISOString();
        const dev = getClientDeviceSummary();
        const sessionId = `sess-local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        user.last_login_at = now;
        user.session_version = user.session_version || 1;
        if (!Array.isArray(db.login_activities)) db.login_activities = [];
        db.login_activities.unshift({
          id: sessionId,
          user_id: user.id,
          role: isSuperAdminEmail(user.email) ? 'ADMIN' : 'TEACHER',
          user_name: teacher.name || user.name,
          user_email: user.email,
          login_id: teacher.teacher_id,
          academy_id: teacher.academy_id || teacher.id,
          academy_name: teacher.academy_name || teacher.institution,
          device_label: dev.device_label,
          browser: dev.browser,
          os: dev.os,
          device_type: dev.device_type,
          ip_address: dev.ip_address,
          auth_method: 'password',
          session_version: user.session_version,
          revoked: false,
          logged_in_at: now,
        });
        saveStorageDB(db);

        const { password_hash, ...safeUser } = user;
        const authData = {
          token: `token-tch-${Date.now()}-sv${user.session_version}`,
          user: safeUser,
          teacher,
          must_change_password: !!user.must_change_password,
          enabled_features: [...ALL_SCHOOL_FEATURE_KEYS],
          session_id: sessionId,
          last_login_at: now,
          message: 'Teacher authenticated successfully',
        };
        localStorage.setItem('edupulse_token', authData.token);
        localStorage.setItem('edupulse_auth_state', JSON.stringify(authData));
        return authData;
      }
    }

    // Check student
    const student = db.students.find(
      (s) =>
        s.student_id.toLowerCase() === idClean ||
        s.email.toLowerCase() === idClean ||
        (s.phone && s.phone.toLowerCase() === idClean)
    );

    if (student) {
      const user = db.users.find((u) => u.id === student.user_id);
      if (user) {
        if (password && user.password_hash && !verifyLocalSecret(password, user.password_hash)) {
          throw new Error('Incorrect password. Please try again.');
        }
        const now = new Date().toISOString();
        const dev = getClientDeviceSummary();
        const sessionId = `sess-local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        user.last_login_at = now;
        user.session_version = user.session_version || 1;
        if (!Array.isArray(db.login_activities)) db.login_activities = [];
        db.login_activities.unshift({
          id: sessionId,
          user_id: user.id,
          role: 'STUDENT',
          user_name: student.name || user.name,
          user_email: user.email,
          login_id: student.student_id,
          academy_id: student.teacher_id,
          academy_name: student.academy_name || 'Academiq Campus',
          device_label: dev.device_label,
          browser: dev.browser,
          os: dev.os,
          device_type: dev.device_type,
          ip_address: dev.ip_address,
          auth_method: 'password',
          session_version: user.session_version,
          revoked: false,
          logged_in_at: now,
        });
        saveStorageDB(db);

        const { password_hash, ...safeUser } = user;
        const authData = {
          token: `token-stu-${Date.now()}-sv${user.session_version}`,
          user: safeUser,
          student,
          must_change_password: !!user.must_change_password,
          enabled_features: [...ALL_SCHOOL_FEATURE_KEYS],
          session_id: sessionId,
          last_login_at: now,
          message: 'Student authenticated successfully',
        };
        localStorage.setItem('edupulse_token', authData.token);
        localStorage.setItem('edupulse_auth_state', JSON.stringify(authData));
        return authData;
      }
    }

    throw new Error('Account not found. Please verify your credentials or register a new teacher account.');
  },

  teacherSignup(payload: any) {
    if (!verifyFacultyPasscodeDigest(payload.faculty_passcode)) {
      throw new Error('Access Denied: Valid Faculty Security Passcode is required to register a Teacher account.');
    }

    const db = getStorageDB();
    const now = new Date().toISOString();
    const userId = `usr-tch-${Date.now()}`;
    const teacherId = `prof-tch-${Date.now()}`;

    if (db.teachers.some((t) => t.email.toLowerCase() === payload.email.toLowerCase() || t.teacher_id.toLowerCase() === payload.teacher_id.toLowerCase())) {
      throw new Error('A teacher account with this Email or Teacher ID already exists.');
    }

    const newUser: User = {
      id: userId,
      role: 'TEACHER',
      name: payload.name,
      email: payload.email,
      phone: payload.phone || '',
      password_hash: hashLocalSecret(payload.password),
      profile_photo: '',
      is_active: true,
      created_at: now,
      updated_at: now,
    };

    const requestedCode = String(payload.school_code || '').trim().toUpperCase();
    const matchedSchool =
      payload.registration_type === 'join_school' && requestedCode
        ? db.teachers.find((t) => t.academy_code && t.academy_code.trim().toUpperCase() === requestedCode)
        : null;

    if (payload.registration_type === 'join_school' && !matchedSchool) {
      throw new Error(`School code "${requestedCode}" not found on this device. Register as a New School or verify the code.`);
    }

    const schoolName = matchedSchool?.academy_name || matchedSchool?.institution || payload.institution || 'Academic Institute';
    const schoolCode = matchedSchool?.academy_code || `SCH-${Math.floor(1000 + Math.random() * 9000)}`;
    const schoolLogo = matchedSchool?.academy_logo || payload.academy_logo || payload.school_logo || payload.logo || '';
    const targetAcademyId = matchedSchool ? (matchedSchool.academy_id || matchedSchool.id) : teacherId;
    const defaultClassesTaught = Array.from({ length: 12 }, (_, i) => `Class ${i + 1} - Section A`);

    const newTeacher: TeacherProfile = {
      id: teacherId,
      user_id: userId,
      teacher_id: payload.teacher_id,
      name: payload.name,
      email: payload.email,
      phone: payload.phone || '',
      subject: payload.subject || 'General Academics',
      institution: schoolName,
      academy_id: targetAcademyId,
      academy_name: schoolName,
      academy_code: schoolCode,
      academy_logo: schoolLogo,
      school_profile: matchedSchool?.school_profile || {
        academy_id: targetAcademyId,
        academy_name: schoolName,
        academy_code: schoolCode,
        academy_logo: schoolLogo,
        institute_type: payload.institute_type || 'School',
        board: payload.board || '',
        principal_name: payload.principal_name || '',
        vice_principal_name: payload.vice_principal_name || '',
        tagline: payload.tagline || '',
        affiliation_number: payload.affiliation_number || '',
        established_year: payload.established_year || '',
        timings: payload.timings || '',
        contact_phone: payload.contact_phone || payload.phone || '',
        contact_email: payload.contact_email || payload.email || '',
        website: payload.website || '',
        address: payload.address || '',
        city_state: payload.city_state || '',
        about: payload.about || '',
        student_visible_fields: Array.isArray(payload.student_visible_fields)
          ? payload.student_visible_fields.slice(0, 3)
          : ['board', 'timings'],
        updated_at: now,
      },
      role_in_academy: matchedSchool ? 'FACULTY' : 'HEAD_TEACHER',
      active_workspace_mode: 'academy',
      is_owner: !matchedSchool,
      classes_taught: Array.isArray(payload.classes_taught) && payload.classes_taught.length > 0
        ? payload.classes_taught
        : defaultClassesTaught,
      bio: payload.bio || 'Educator & Faculty Member',
      profile_photo: '',
    };

    const starterClasses: ClassGroup[] = matchedSchool
      ? []
      : Array.from({ length: 12 }, (_, i) => {
          const classNum = i + 1;
          return {
            id: `cls-${teacherId}-${classNum}`,
            teacher_id: teacherId,
            name: `Class ${classNum}`,
            section: 'Section A',
            subject: payload.subject || 'General Academics',
            batch: 'Regular Batch',
            academic_year: '2026-2027',
            description: `Classroom for Class ${classNum} Section A at ${schoolName}`,
            student_count: 0,
          };
        });

    db.users.push({
      ...newUser,
      session_version: 1,
      last_login_at: now,
    });
    db.teachers.push(newTeacher);
    if (starterClasses.length > 0) {
      db.classes.push(...starterClasses);
    }

    const dev = getClientDeviceSummary();
    const sessionId = `sess-local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (!Array.isArray(db.login_activities)) db.login_activities = [];
    db.login_activities.unshift({
      id: sessionId,
      user_id: userId,
      role: isSuperAdminEmail(newUser.email) ? 'ADMIN' : 'TEACHER',
      user_name: newTeacher.name,
      user_email: newUser.email,
      login_id: newTeacher.teacher_id,
      academy_id: targetAcademyId,
      academy_name: schoolName,
      device_label: dev.device_label,
      browser: dev.browser,
      os: dev.os,
      device_type: dev.device_type,
      ip_address: dev.ip_address,
      auth_method: 'signup',
      session_version: 1,
      revoked: false,
      logged_in_at: now,
    });
    saveStorageDB(db);

    const { password_hash, ...safeUser } = { ...newUser, session_version: 1, last_login_at: now };
    const authData = {
      token: `token-tch-${Date.now()}-sv1`,
      user: safeUser,
      teacher: newTeacher,
      must_change_password: false,
      enabled_features: [...ALL_SCHOOL_FEATURE_KEYS],
      session_id: sessionId,
      last_login_at: now,
      message: 'Teacher account created successfully',
    };
    localStorage.setItem('edupulse_token', authData.token);
    localStorage.setItem('edupulse_auth_state', JSON.stringify(authData));
    return authData;
  },

  changePassword(payload: { current_password?: string; new_password: string }) {
    const me = this.getMe();
    if (!me?.user) throw new Error('Not authenticated');
    if (!payload.new_password || payload.new_password.length < 6) {
      throw new Error('New password must be at least 6 characters long.');
    }
    const db = getStorageDB();
    const user = db.users.find((u) => u.id === me.user.id);
    if (!user) throw new Error('User not found');

    if (!user.must_change_password) {
      if (!payload.current_password || (user.password_hash && !verifyLocalSecret(payload.current_password, user.password_hash))) {
        throw new Error('Current password is incorrect');
      }
    } else if (payload.current_password && user.password_hash && !verifyLocalSecret(payload.current_password, user.password_hash)) {
      throw new Error('Current password is incorrect');
    }

    const wasForced = !!user.must_change_password;
    const now = new Date().toISOString();
    user.password_hash = hashLocalSecret(payload.new_password);
    user.must_change_password = false;
    user.updated_at = now;

    if (user.role?.toUpperCase() === 'STUDENT') {
      const student = db.students.find((s) => s.user_id === user.id);
      if (student) {
        student.student_updated_password = payload.new_password;
        student.password_updated_at = now;

        const directTeacher = db.teachers.find(
          (t) => t.id === student.teacher_id || t.academy_id === student.teacher_id
        );
        const resolvedAcademyId = directTeacher?.academy_id || directTeacher?.id || student.teacher_id;
        const resolvedSchoolName =
          student.academy_name ||
          directTeacher?.academy_name ||
          directTeacher?.institution ||
          'Academiq Campus';

        if (!Array.isArray(db.password_updates)) db.password_updates = [];
        const logEntry: StudentPasswordUpdateLog = {
          id: `pwupd-local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          user_id: user.id,
          student_doc_id: student.id,
          student_id: student.student_id,
          student_name: student.name,
          roll_number: student.roll_number,
          class_name: student.class_name,
          section: student.section,
          academy_id: resolvedAcademyId,
          academy_name: resolvedSchoolName,
          updated_password: payload.new_password,
          change_source: wasForced ? 'first_login' : 'profile_settings',
          seen_by_admin: false,
          updated_at: now,
        };
        db.password_updates.unshift(logEntry);
        db.password_updates = db.password_updates.slice(0, 500);

        if (!Array.isArray(db.notifications)) db.notifications = [];
        const adminUsers = db.users.filter((u) => isSuperAdminEmail(u.email));
        const notifTargets =
          adminUsers.length > 0 ? adminUsers.map((adm) => adm.id) : ['super-admin'];
        notifTargets.forEach((targetUserId, idx) => {
          db.notifications.unshift({
            id: `notif-pwd-local-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
            user_id: targetUserId,
            title: `Student Password Updated: ${student.name}`,
            message: `${student.name} (${student.student_id} • ${student.class_name} - Sec ${student.section}, ${resolvedSchoolName}) updated their password to: ${payload.new_password}`,
            type: 'security',
            reference_id: logEntry.id,
            is_read: false,
            created_at: now,
          });
        });
      }
    }

    saveStorageDB(db);

    try {
      const storedAuth = JSON.parse(localStorage.getItem('edupulse_auth_state') || '{}');
      storedAuth.must_change_password = false;
      if (storedAuth.user) {
        storedAuth.user.must_change_password = false;
      }
      localStorage.setItem('edupulse_auth_state', JSON.stringify(storedAuth));
    } catch {
      // ignore
    }

    return { success: true, message: 'Password updated successfully' };
  },

  syncPasswordChangeFromClient(newPassword: string) {
    try {
      const me = this.getMe();
      if (!me?.user) return;
      const db = getStorageDB();
      const user = db.users.find((u) => u.id === me.user.id);
      const now = new Date().toISOString();
      if (user) {
        user.password_hash = hashLocalSecret(newPassword);
        user.must_change_password = false;
        user.updated_at = now;
      }
      if (String(me.user.role || '').toUpperCase() === 'STUDENT') {
        const student = db.students.find((s) => s.user_id === me.user.id);
        if (student) {
          student.student_updated_password = newPassword;
          student.password_updated_at = now;
        }
      }
      saveStorageDB(db);
      const storedAuth = JSON.parse(localStorage.getItem('edupulse_auth_state') || '{}');
      storedAuth.must_change_password = false;
      if (storedAuth.user) {
        storedAuth.user.must_change_password = false;
      }
      localStorage.setItem('edupulse_auth_state', JSON.stringify(storedAuth));
    } catch {
      // ignore
    }
  },

  clearStudentUpdatedPasswordLocal(studentId: string) {
    try {
      const db = getStorageDB();
      const student = db.students.find((s) => s.id === studentId || s.user_id === studentId);
      if (student) {
        student.student_updated_password = undefined;
        student.password_updated_at = undefined;
        saveStorageDB(db);
      }
    } catch {
      // ignore
    }
  },

  getMe() {
    try {
      const stored = localStorage.getItem('edupulse_auth_state');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && parsed.user) {
          return {
            ...parsed,
            enabled_features:
              Array.isArray(parsed.enabled_features) && parsed.enabled_features.length > 0
                ? parsed.enabled_features
                : [...ALL_SCHOOL_FEATURE_KEYS],
          };
        }
        return parsed;
      }
    } catch {
      // Fallback
    }
    return {
      user: null,
      teacher: null,
      student: null,
      enabled_features: [...ALL_SCHOOL_FEATURE_KEYS],
    };
  },

  // Classes
  getClasses(): ClassGroup[] {
    const db = getStorageDB();
    return db.classes;
  },

  createClass(payload: Partial<ClassGroup>): ClassGroup {
    const db = getStorageDB();
    const me = this.getMe();
    const teacherId = me?.teacher?.id || 'prof-tch-main';

    const newClass: ClassGroup = {
      id: `cls-${Date.now()}`,
      teacher_id: teacherId,
      name: payload.name || 'New Class',
      section: payload.section || 'A',
      subject: payload.subject || 'All Subjects',
      batch: payload.batch || 'Regular Batch',
      academic_year: payload.academic_year || '2026-2027',
      description: payload.description || '',
      student_count: 0,
    };

    db.classes.push(newClass);
    saveStorageDB(db);
    return newClass;
  },

  updateClass(id: string, payload: Partial<ClassGroup>): ClassGroup {
    const db = getStorageDB();
    const idx = db.classes.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Class not found');

    db.classes[idx] = { ...db.classes[idx], ...payload };
    saveStorageDB(db);
    return db.classes[idx];
  },

  deleteClass(id: string) {
    const db = getStorageDB();
    db.classes = db.classes.filter((c) => c.id !== id);
    saveStorageDB(db);
    return { success: true, message: 'Class deleted successfully' };
  },

  // Students
  getStudents(params?: { search?: string; class_name?: string; section?: string; status?: string }): StudentProfile[] {
    const db = getStorageDB();
    let list = db.students.map((s) => {
      const u = db.users.find((user) => user.id === s.user_id);
      return {
        ...s,
        phone: s.phone || u?.phone || '',
        profile_photo: s.profile_photo || u?.profile_photo || '',
      };
    });

    if (params?.search) {
      const q = params.search.toLowerCase();
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.student_id.toLowerCase().includes(q) ||
          s.roll_number.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q)
      );
    }
    if (params?.class_name && !isAllVal(params.class_name)) {
      list = list.filter((s) => normStr(s.class_name) === normStr(params.class_name));
    }
    if (params?.section && !isAllVal(params.section)) {
      list = list.filter((s) => normSec(s.section) === normSec(params.section));
    }
    if (params?.status) {
      const isActive = params.status === 'active';
      list = list.filter((s) => s.is_active === isActive);
    }

    return list;
  },

  addStudent(payload: any) {
    const db = getStorageDB();
    const me = this.getMe();
    const now = new Date().toISOString();
    const userId = `usr-stu-${Date.now()}`;
    const studentProfId = `stu-${Date.now()}`;
    const studentIdCode = payload.student_id || `STU-2026-${String(db.students.length + 101).padStart(5, '0')}`;
    const tempPassword = payload.password || `Pass@${Math.floor(1000 + Math.random() * 9000)}`;

    const newUser: User = {
      id: userId,
      role: 'STUDENT',
      name: payload.name,
      email: payload.email || `${studentIdCode.toLowerCase()}@school.edu`,
      phone: payload.phone || '',
      password_hash: hashLocalSecret(tempPassword),
      profile_photo: payload.profile_photo || '',
      must_change_password: true,
      is_active: true,
      created_at: now,
      updated_at: now,
    };

    const newStudent: StudentProfile = {
      id: studentProfId,
      user_id: userId,
      teacher_id: me?.teacher?.id || 'prof-tch-main',
      student_id: studentIdCode,
      roll_number: payload.roll_number || `${db.students.length + 1}`,
      name: payload.name,
      email: payload.email || `${studentIdCode.toLowerCase()}@school.edu`,
      phone: payload.phone || '',
      class_name: payload.class_name || 'Class 1',
      section: payload.section || 'A',
      parent_name: payload.parent_name || '',
      parent_phone: payload.parent_phone || '',
      dob: payload.dob || '',
      profile_photo: payload.profile_photo || '',
      academy_name: me?.teacher?.academy_name || me?.teacher?.institution || 'Academiq Campus',
      academy_code: me?.teacher?.academy_code || '',
      academy_logo: me?.teacher?.academy_logo || '',
      is_active: true,
      created_at: now,
    };

    db.users.push(newUser);
    db.students.push(newStudent);

    // Update class student count
    const cls = db.classes.find((c) => c.name === newStudent.class_name && c.section === newStudent.section);
    if (cls) {
      cls.student_count = (cls.student_count || 0) + 1;
    }

    saveStorageDB(db);

    return {
      student: newStudent,
      credentials: {
        student_id: studentIdCode,
        name: newStudent.name,
        temporary_password: tempPassword,
      },
      message: 'Student enrolled successfully',
    };
  },

  updateStudent(id: string, payload: any) {
    const db = getStorageDB();
    const idx = db.students.findIndex((s) => s.id === id);
    if (idx === -1) throw new Error('Student not found');

    db.students[idx] = { ...db.students[idx], ...payload };
    const user = db.users.find((u) => u.id === db.students[idx].user_id);
    if (user) {
      if (payload.name) user.name = payload.name;
      if (payload.email) user.email = payload.email;
      if (payload.phone) user.phone = payload.phone;
    }
    saveStorageDB(db);
    return { success: true, student: db.students[idx] };
  },

  resetStudentPassword(id: string) {
    const db = getStorageDB();
    const student = db.students.find((s) => s.id === id || s.user_id === id);
    if (!student) throw new Error('Student not found');

    const user = db.users.find((u) => u.id === student.user_id);
    const tempPassword = `Reset@${Math.floor(1000 + Math.random() * 9000)}`;

    student.student_updated_password = undefined;
    student.password_updated_at = undefined;
    if (user) {
      user.password_hash = hashLocalSecret(tempPassword);
      user.must_change_password = true;
    }
    saveStorageDB(db);

    return {
      student_id: student.student_id,
      student_name: student.name,
      temporary_password: tempPassword,
    };
  },

  toggleStudentStatus(id: string, is_active: boolean) {
    const db = getStorageDB();
    const student = db.students.find((s) => s.id === id);
    if (!student) throw new Error('Student not found');

    student.is_active = is_active;
    const user = db.users.find((u) => u.id === student.user_id);
    if (user) {
      user.is_active = is_active;
    }
    saveStorageDB(db);
    return { success: true, is_active };
  },

  deleteStudent(id: string) {
    const db = getStorageDB();
    const student = db.students.find((s) => s.id === id);
    if (student) {
      db.users = db.users.filter((u) => u.id !== student.user_id);
      db.students = db.students.filter((s) => s.id !== id);
      saveStorageDB(db);
    }
    return { success: true, message: 'Student removed successfully' };
  },

  getStudentDetail(id: string) {
    const db = getStorageDB();
    const rawStudent = db.students.find((s) => s.id === id);
    if (!rawStudent) throw new Error('Student profile not found');

    const user = db.users.find((u) => u.id === rawStudent.user_id);
    const student = {
      ...rawStudent,
      phone: rawStudent.phone || user?.phone || '',
      email: rawStudent.email || user?.email || '',
      profile_photo: rawStudent.profile_photo || user?.profile_photo || '',
    };

    const attendanceRecords = db.attendance.filter((a) => a.student_id === student.id);
    const totalAttendance = attendanceRecords.length;
    const presentCount = attendanceRecords.filter((a) => a.status === 'present').length;
    const attendancePercentage = totalAttendance > 0 ? Math.round((presentCount / totalAttendance) * 100) : 100;

    const studentMarks = db.marks.filter((m) => m.student_id === student.id);
    const testResults = db.test_results.filter((r) => r.student_id === student.id);
    const submissions = db.submissions.filter((s) => s.student_id === student.id);

    return {
      student,
      attendance: attendanceRecords,
      attendance_stats: {
        total_days: totalAttendance,
        present_days: presentCount,
        percentage: attendancePercentage,
      },
      attendancePercentage,
      marks: studentMarks,
      academicMarks: studentMarks,
      test_results: testResults,
      submissions,
    };
  },

  // Attendance
  getAttendance(date: string, className?: string, section?: string) {
    const db = getStorageDB();
    let activeStudents = db.students.filter((s) => s.is_active);
    if (className && !isAllVal(className)) {
      activeStudents = activeStudents.filter((s) => normStr(s.class_name) === normStr(className));
    }
    if (section && !isAllVal(section)) {
      activeStudents = activeStudents.filter((s) => normSec(s.section) === normSec(section));
    }

    const existingAttendance = db.attendance.filter((a) => a.date === date);

    const records = activeStudents.map((s) => {
      const existing = existingAttendance.find((a) => a.student_id === s.id);
      const user = db.users.find((u) => u.id === s.user_id);
      return {
        student_id: s.id,
        student_code: s.student_id,
        student_name: s.name,
        roll_number: s.roll_number,
        class_name: s.class_name,
        section: s.section,
        profile_photo: s.profile_photo || user?.profile_photo || '',
        date,
        status: existing ? existing.status : 'present',
        remarks: existing ? existing.remarks : '',
        attendance_id: existing ? existing.id : undefined,
      };
    });

    return { date, records };
  },

  saveAttendance(date: string, records: any[]) {
    const db = getStorageDB();
    const me = this.getMe();
    const teacherId = me?.teacher?.id || 'prof-tch-main';
    const now = new Date().toISOString();

    const studentIds = new Set(records.map((r) => r.student_id));
    db.attendance = db.attendance.filter((a) => !(a.date === date && studentIds.has(a.student_id)));

    records.forEach((r) => {
      const student = db.students.find((s) => s.id === r.student_id);
      db.attendance.push({
        id: `att-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        student_id: r.student_id,
        student_name: student?.name || r.student_name || 'Student',
        roll_number: student?.roll_number || r.roll_number || '',
        teacher_id: teacherId,
        class_name: student?.class_name || r.class_name || 'Class 1',
        section: student?.section || r.section || 'A',
        date,
        status: r.status || 'present',
        remarks: r.remarks || r.notes || '',
        created_at: now,
      });
    });

    saveStorageDB(db);
    return { success: true, message: 'Attendance recorded successfully' };
  },

  getStudentAttendance() {
    const me = this.getMe();
    const db = getStorageDB();
    const studentId = me?.student?.id;
    const records = studentId ? db.attendance.filter((a) => a.student_id === studentId) : [];

    const total = records.length;
    const present = records.filter((a) => a.status === 'present').length;
    const absent = records.filter((a) => a.status === 'absent').length;
    const late = records.filter((a) => a.status === 'late').length;
    const percentage = total > 0 ? Math.round((present / total) * 100) : 0;

    return {
      percentage,
      present_days: present,
      absent_days: absent,
      late_days: late,
      total_days: total,
      records,
    };
  },

  // Study Materials
  getMaterials(params?: { subject?: string; class_name?: string; chapter?: string; search?: string; bookmarked?: string; bookmarked_only?: string }): StudyMaterial[] {
    const db = getStorageDB();
    let list = [...db.materials];
    const me = this.getMe();

    if (me?.student) {
      list = list.filter(
        (m) =>
          m.visibility === 'all' ||
          isAllVal(m.class_name) ||
          normStr(m.class_name) === normStr(me.student.class_name)
      );
    }

    if (params?.subject && !isAllVal(params.subject) && normStr(params.subject) !== 'all subjects') {
      list = list.filter((m) => normStr(m.subject) === normStr(params.subject));
    }
    if (params?.class_name && !isAllVal(params.class_name)) {
      list = list.filter((m) => isAllVal(m.class_name) || normStr(m.class_name) === normStr(params.class_name));
    }
    if (params?.chapter) {
      list = list.filter((m) => normStr(m.chapter) === normStr(params.chapter));
    }
    if (params?.search) {
      const q = params.search.toLowerCase();
      list = list.filter(
        (m) =>
          m.title.toLowerCase().includes(q) ||
          (m.chapter && m.chapter.toLowerCase().includes(q)) ||
          (m.topic && m.topic.toLowerCase().includes(q)) ||
          (m.subject && m.subject.toLowerCase().includes(q))
      );
    }

    if (me?.student?.id) {
      const bookmarkedIds = new Set(
        db.bookmarks.filter((b) => b.student_id === me.student.id).map((b) => b.material_id)
      );
      list = list.map((m) => ({
        ...m,
        is_bookmarked: bookmarkedIds.has(m.id),
      }));
      if (params?.bookmarked === 'true' || params?.bookmarked_only === 'true') {
        list = list.filter((m) => m.is_bookmarked);
      }
    }

    return list;
  },

  createMaterial(payload: any): StudyMaterial {
    const db = getStorageDB();
    const me = this.getMe();

    const newMaterial: StudyMaterial = {
      id: `mat-${Date.now()}`,
      teacher_id: me?.teacher?.id || 'prof-tch-main',
      teacher_name: me?.teacher?.name || me?.user?.name || 'Faculty',
      title: payload.title || 'Untitled Material',
      subject: payload.subject || 'All Subjects',
      class_name: payload.class_name || 'All Classes',
      chapter: payload.chapter || 'General',
      topic: payload.topic || 'General',
      material_type: payload.material_type || 'notes',
      description: payload.description || '',
      content_text: payload.content_text || '',
      file_name: payload.file_name || undefined,
      file_url: payload.file_url || payload.external_url || undefined,
      file_size: payload.file_size || '1.5 MB',
      external_url: payload.external_url || payload.file_url || undefined,
      preview_images: Array.isArray(payload.preview_images) ? payload.preview_images : [],
      attachments: Array.isArray(payload.attachments) ? payload.attachments : [],
      allow_download: payload.allow_download !== false,
      bookmarks_count: 0,
      created_at: new Date().toISOString(),
    };

    db.materials.unshift(newMaterial);
    saveStorageDB(db);
    return newMaterial;
  },

  deleteMaterial(id: string) {
    const db = getStorageDB();
    db.materials = db.materials.filter((m) => m.id !== id);
    saveStorageDB(db);
    return { success: true, message: 'Study material deleted' };
  },

  toggleBookmark(materialId: string) {
    const db = getStorageDB();
    const me = this.getMe();
    const studentId = me?.student?.id || 'stu-clean';

    const existingIdx = db.bookmarks.findIndex(
      (b) => b.student_id === studentId && b.material_id === materialId
    );

    let is_bookmarked = false;
    if (existingIdx >= 0) {
      db.bookmarks.splice(existingIdx, 1);
      is_bookmarked = false;
    } else {
      db.bookmarks.push({
        id: `bmk-${Date.now()}`,
        student_id: studentId,
        material_id: materialId,
      });
      is_bookmarked = true;
    }

    saveStorageDB(db);
    return { is_bookmarked };
  },

  // Assignments
  getAssignments(): Assignment[] {
    const db = getStorageDB();
    const me = this.getMe();
    if (me?.student?.id) {
      return db.assignments.map((a) => {
        const sub = db.submissions.find((s) => s.assignment_id === a.id && s.student_id === me.student.id) || null;
        return {
          ...a,
          submission: sub,
          my_submission: sub,
        } as any;
      });
    }
    return db.assignments;
  },

  createAssignment(payload: any): Assignment {
    const db = getStorageDB();
    const me = this.getMe();

    const newAssignment: Assignment = {
      id: `asg-${Date.now()}`,
      teacher_id: me?.teacher?.id || 'prof-tch-main',
      teacher_name: me?.teacher?.name || me?.user?.name || 'Faculty',
      title: payload.title || 'Untitled Assignment',
      subject: payload.subject || 'All Subjects',
      class_name: payload.class_name || 'Class 1',
      section: payload.section || 'A',
      description: payload.description || '',
      due_date: payload.due_date || new Date(Date.now() + 7 * 86400000).toISOString(),
      max_marks: Number(payload.max_marks) || 100,
      attachments: Array.isArray(payload.attachments) ? payload.attachments : [],
      created_at: new Date().toISOString(),
      submissions_count: 0,
    };

    db.assignments.unshift(newAssignment);
    saveStorageDB(db);
    return newAssignment;
  },

  deleteAssignment(id: string) {
    const db = getStorageDB();
    db.assignments = db.assignments.filter((a) => a.id !== id);
    db.submissions = db.submissions.filter((s) => s.assignment_id !== id);
    saveStorageDB(db);
    return { success: true, message: 'Assignment deleted' };
  },

  getAssignmentSubmissions(id: string) {
    const db = getStorageDB();
    const assignment = db.assignments.find((a) => a.id === id);
    if (!assignment) throw new Error('Assignment not found');

    const submissions = db.submissions.filter((s) => s.assignment_id === id);
    return { assignment, submissions };
  },

  submitAssignment(id: string, payload: { content_text?: string; file_url?: string; file_name?: string }) {
    const db = getStorageDB();
    const me = this.getMe();
    const student = me?.student;

    const assignment = db.assignments.find((a) => a.id === id);
    if (!assignment) throw new Error('Assignment not found');

    const existingIdx = db.submissions.findIndex(
      (s) => s.assignment_id === id && s.student_id === student?.id
    );

    const submissionData: AssignmentSubmission = {
      id: existingIdx >= 0 ? db.submissions[existingIdx].id : `sub-${Date.now()}`,
      assignment_id: id,
      student_id: student?.id || 'stu-clean',
      student_name: student?.name || me?.user?.name || 'Student',
      student_roll: student?.roll_number || '01',
      teacher_id: assignment.teacher_id,
      content_text: payload.content_text || '',
      file_url: payload.file_url || '',
      file_name: payload.file_name || '',
      status: 'submitted',
      submitted_at: new Date().toISOString(),
    };

    if (existingIdx >= 0) {
      db.submissions[existingIdx] = submissionData;
    } else {
      db.submissions.push(submissionData);
      assignment.submissions_count = (assignment.submissions_count || 0) + 1;
    }

    saveStorageDB(db);
    return { success: true, submission: submissionData, message: 'Assignment submitted successfully' };
  },

  gradeSubmission(assignmentId: string, payload: { submission_id: string; marks: number; feedback: string }) {
    const db = getStorageDB();
    const submission = db.submissions.find((s) => s.id === payload.submission_id);
    if (!submission) throw new Error('Submission not found');

    submission.marks_obtained = Number(payload.marks);
    submission.marks = Number(payload.marks);
    submission.feedback = payload.feedback;
    submission.status = 'graded';
    submission.graded_at = new Date().toISOString();

    saveStorageDB(db);
    return { success: true, message: 'Submission graded successfully' };
  },

  // Tests
  getTests(): Test[] {
    const db = getStorageDB();
    return db.tests;
  },

  createTest(payload: any): Test {
    const db = getStorageDB();
    const me = this.getMe();

    const newTest: Test = {
      id: `tst-${Date.now()}`,
      teacher_id: me?.teacher?.id || 'prof-tch-main',
      title: payload.title || 'Untitled CBT Test',
      subject: payload.subject || 'All Subjects',
      class_name: payload.class_name || 'Class 1',
      section: payload.section || 'A',
      instructions: payload.instructions || 'Standard Computer Based Test pattern.',
      duration_minutes: Number(payload.duration_minutes) || 60,
      total_marks: Number(payload.total_marks) || 100,
      max_marks: Number(payload.total_marks) || 100,
      is_published: payload.is_published !== false,
      questions: Array.isArray(payload.questions) ? payload.questions : [],
      created_at: new Date().toISOString(),
    };

    db.tests.unshift(newTest);
    saveStorageDB(db);
    return newTest;
  },

  deleteTest(id: string) {
    const db = getStorageDB();
    db.tests = db.tests.filter((t) => t.id !== id);
    db.test_results = db.test_results.filter((r) => r.test_id !== id);
    saveStorageDB(db);
    return { success: true, message: 'Test deleted' };
  },

  getTestToTake(id: string) {
    const db = getStorageDB();
    const me = this.getMe();
    const test = db.tests.find((t) => t.id === id);
    if (!test) throw new Error('Test not found');

    const existingResult = me?.student?.id
      ? db.test_results.find((r) => r.test_id === id && r.student_id === me.student.id)
      : null;

    return {
      test,
      questions: test.questions || [],
      existing_result: existingResult || null,
    };
  },

  submitTest(id: string, answers: any) {
    const db = getStorageDB();
    const me = this.getMe();
    const student = me?.student;
    const test = db.tests.find((t) => t.id === id);
    if (!test) throw new Error('Test not found');

    const answerMap: Record<string, string> = {};
    if (Array.isArray(answers)) {
      answers.forEach((a: any) => {
        if (a.question_id) answerMap[a.question_id] = a.selected_option;
      });
    } else if (typeof answers === 'object' && answers !== null) {
      Object.assign(answerMap, answers);
    }

    let marks = 0;
    let correctCount = 0;
    let incorrectCount = 0;
    let unattemptedCount = 0;

    (test.questions || []).forEach((q: any) => {
      const studentAns = answerMap[q.id];
      const correctAns = q.correct_option;

      if (!studentAns) {
        unattemptedCount++;
      } else if (studentAns.toUpperCase() === (correctAns || '').toUpperCase()) {
        correctCount++;
        marks += Number(q.marks || q.positive_marks || 4);
      } else {
        incorrectCount++;
        marks -= Number(q.negative_marks || 1);
      }
    });

    const totalQuestions = test.questions?.length || 0;
    const maxMarks = Number(test.total_marks || test.max_marks) || totalQuestions * 4;
    const percentage = maxMarks > 0 ? Math.max(0, Math.round((marks / maxMarks) * 100)) : 0;
    const isPassed = percentage >= 40;

    const result: TestResult = {
      id: `res-${Date.now()}`,
      test_id: id,
      test_title: test.title,
      student_id: student?.id || 'stu-clean',
      student_name: student?.name || me?.user?.name || 'Student',
      student_roll: student?.roll_number || '01',
      teacher_id: test.teacher_id,
      total_marks: maxMarks,
      marks_obtained: Math.max(0, marks),
      score_obtained: Math.max(0, marks),
      max_marks: maxMarks,
      percentage,
      passed: isPassed,
      total_attempted: totalQuestions - unattemptedCount,
      correct_count: correctCount,
      incorrect_count: incorrectCount,
      unattempted_count: unattemptedCount,
      accuracy: totalQuestions - unattemptedCount > 0 ? Math.round((correctCount / (totalQuestions - unattemptedCount)) * 100) : 0,
      rank: 1,
      percentile: 95,
      completed_at: new Date().toISOString(),
      student_answers: answerMap,
    };

    db.test_results.push(result);
    saveStorageDB(db);

    return { result, message: 'Test submitted and scorecard generated successfully' };
  },

  getTestResults(id: string) {
    const db = getStorageDB();
    const test = db.tests.find((t) => t.id === id);
    if (!test) throw new Error('Test not found');

    const results = db.test_results.filter((r) => r.test_id === id);
    return { test, questions: test.questions || [], results };
  },

  // Marks
  getMarks(params?: { class_name?: string; subject?: string; student_id?: string }): AcademicMarkEntry[] {
    const db = getStorageDB();
    let list = [...db.marks];

    if (params?.class_name) {
      list = list.filter((m) => m.class_name === params.class_name);
    }
    if (params?.subject) {
      list = list.filter((m) => m.subject.toLowerCase() === params.subject?.toLowerCase());
    }
    if (params?.student_id) {
      list = list.filter((m) => m.student_id === params.student_id);
    }

    return list;
  },

  addMark(payload: any): AcademicMarkEntry {
    const db = getStorageDB();
    const me = this.getMe();
    const student = db.students.find((s) => s.id === payload.student_id);

    const maxMarks = Number(payload.max_marks) || 100;
    const marksObtained = Number(payload.marks_obtained || payload.obtained_marks) || 0;
    const percentage = maxMarks > 0 ? Math.round((marksObtained / maxMarks) * 100) : 0;

    let grade = 'A';
    if (percentage >= 90) grade = 'A+';
    else if (percentage >= 80) grade = 'A';
    else if (percentage >= 70) grade = 'B';
    else if (percentage >= 60) grade = 'C';
    else if (percentage >= 50) grade = 'D';
    else grade = 'F';

    const newMark: AcademicMarkEntry = {
      id: `mrk-${Date.now()}`,
      student_id: payload.student_id,
      student_name: student?.name || payload.student_name || 'Student',
      student_roll: student?.roll_number || payload.roll_number || '',
      teacher_id: me?.teacher?.id || 'prof-tch-main',
      class_name: payload.class_name || student?.class_name || 'Class 1',
      subject: payload.subject || 'All Subjects',
      exam_name: payload.exam_name || 'Term Exam',
      max_marks: maxMarks,
      marks_obtained: marksObtained,
      obtained_marks: marksObtained,
      percentage,
      grade,
      remarks: payload.remarks || '',
      exam_date: payload.exam_date || new Date().toISOString(),
      created_at: new Date().toISOString(),
    };

    db.marks.push(newMark);
    saveStorageDB(db);
    return newMark;
  },

  deleteMark(id: string) {
    const db = getStorageDB();
    db.marks = db.marks.filter((m) => m.id !== id);
    saveStorageDB(db);
    return { success: true, message: 'Mark entry deleted' };
  },

  // Announcements
  getAnnouncements(): Announcement[] {
    const db = getStorageDB();
    return db.announcements;
  },

  createAnnouncement(payload: any): Announcement {
    const db = getStorageDB();
    const me = this.getMe();

    const newAnnouncement: Announcement = {
      id: `anc-${Date.now()}`,
      teacher_id: me?.teacher?.id || 'prof-tch-main',
      teacher_name: me?.teacher?.name || me?.user?.name || 'Faculty Notice Desk',
      title: payload.title || 'Announcement',
      message: payload.message || payload.content || '',
      priority: payload.priority || 'normal',
      target_type: payload.target_type || 'all',
      target_value: payload.target_value || undefined,
      video_url: payload.video_url || undefined,
      video_title: payload.video_title || undefined,
      attachments: Array.isArray(payload.attachments) ? payload.attachments : [],
      created_at: new Date().toISOString(),
    };

    db.announcements.unshift(newAnnouncement);
    saveStorageDB(db);
    return newAnnouncement;
  },

  deleteAnnouncement(id: string) {
    const db = getStorageDB();
    db.announcements = db.announcements.filter((a) => a.id !== id);
    saveStorageDB(db);
    return { success: true, message: 'Announcement deleted' };
  },

  // Doubts Hub
  getDoubts(params?: { subject?: string; status?: string; student_id?: string }): Doubt[] {
    const db = getStorageDB();
    let list = [...db.doubts];

    if (params?.subject) {
      list = list.filter((d) => d.subject.toLowerCase() === params.subject?.toLowerCase());
    }
    if (params?.status) {
      list = list.filter((d) => d.status === params.status);
    }
    if (params?.student_id) {
      list = list.filter((d) => d.student_id === params.student_id);
    }

    return list;
  },

  createDoubt(payload: Partial<Doubt>): Doubt {
    const db = getStorageDB();
    const me = this.getMe();
    const student = me?.student;

    const newDoubt: Doubt = {
      id: `dbt-${Date.now()}`,
      student_id: student?.id || 'stu-clean',
      student_name: student?.name || me?.user?.name || 'Student',
      student_roll: student?.roll_number || '',
      student_class: student?.class_name || 'Class 1',
      student_section: student?.section || 'A',
      subject: payload.subject || 'All Subjects',
      chapter: payload.chapter || '',
      topic: payload.topic || '',
      title: payload.title || 'Doubt Question',
      description: payload.description || '',
      attachments: Array.isArray(payload.attachments) ? payload.attachments : [],
      status: 'open',
      upvotes: 0,
      upvoted_by: [],
      replies: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    db.doubts.unshift(newDoubt);
    saveStorageDB(db);
    return newDoubt;
  },

  replyDoubt(
    doubtId: string,
    payload: { content: string; attachments?: any[]; is_solution?: boolean },
    authorInfo?: { id: string; name: string; role: string; photo?: string }
  ): DoubtReply {
    const db = getStorageDB();
    const doubt = db.doubts.find((d) => d.id === doubtId);
    if (!doubt) throw new Error('Doubt not found');

    const me = this.getMe();
    const role = authorInfo?.role || me?.user?.role || 'TEACHER';
    const authorName = authorInfo?.name || me?.teacher?.name || me?.student?.name || me?.user?.name || 'Educator';
    const authorId = authorInfo?.id || me?.user?.id || 'usr-main';

    const newReply: DoubtReply = {
      id: `rpl-${Date.now()}`,
      doubt_id: doubtId,
      author_id: authorId,
      author_name: role === 'TEACHER' ? `${authorName} (Faculty)` : authorName,
      author_role: role as 'TEACHER' | 'STUDENT',
      author_photo: authorInfo?.photo || '',
      content: payload.content,
      attachments: Array.isArray(payload.attachments) ? payload.attachments : [],
      is_solution: !!payload.is_solution,
      created_at: new Date().toISOString(),
    };

    if (!doubt.replies) doubt.replies = [];
    doubt.replies.push(newReply);
    if (payload.is_solution) {
      doubt.status = 'resolved';
    } else if (doubt.status === 'open') {
      doubt.status = 'in_progress';
    }
    doubt.updated_at = new Date().toISOString();

    saveStorageDB(db);
    return newReply;
  },

  toggleDoubtUpvote(doubtId: string, userId: string) {
    const db = getStorageDB();
    const doubt = db.doubts.find((d) => d.id === doubtId);
    if (!doubt) throw new Error('Doubt not found');

    if (!doubt.upvoted_by) doubt.upvoted_by = [];
    const idx = doubt.upvoted_by.indexOf(userId);
    let hasUpvoted = false;

    if (idx >= 0) {
      doubt.upvoted_by.splice(idx, 1);
      doubt.upvotes = Math.max(0, (doubt.upvotes || 1) - 1);
      hasUpvoted = false;
    } else {
      doubt.upvoted_by.push(userId);
      doubt.upvotes = (doubt.upvotes || 0) + 1;
      hasUpvoted = true;
    }

    saveStorageDB(db);
    return { upvotes: doubt.upvotes, hasUpvoted };
  },

  updateDoubtStatus(doubtId: string, status: 'open' | 'in_progress' | 'resolved'): Doubt {
    const db = getStorageDB();
    const doubt = db.doubts.find((d) => d.id === doubtId);
    if (!doubt) throw new Error('Doubt not found');

    doubt.status = status;
    doubt.updated_at = new Date().toISOString();
    saveStorageDB(db);
    return doubt;
  },

  // Notifications
  getNotifications(): NotificationItem[] {
    const db = getStorageDB();
    const me = this.getMe();
    const userId = me?.user?.id;
    const isAdmin = isSuperAdminEmail(me?.user?.email);
    if (!userId) return [];
    return (db.notifications || [])
      .filter((n) => n.user_id === userId || (isAdmin && n.user_id === 'super-admin'))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },

  markNotificationRead(id: string) {
    const db = getStorageDB();
    const me = this.getMe();
    const userId = me?.user?.id;
    const isAdmin = isSuperAdminEmail(me?.user?.email);
    const notif = (db.notifications || []).find(
      (n) => n.id === id && (n.user_id === userId || (isAdmin && n.user_id === 'super-admin'))
    );
    if (notif) notif.is_read = true;
    saveStorageDB(db);
    return { success: true };
  },

  markAllNotificationsRead() {
    const db = getStorageDB();
    const me = this.getMe();
    const userId = me?.user?.id;
    const isAdmin = isSuperAdminEmail(me?.user?.email);
    (db.notifications || []).forEach((n) => {
      if (n.user_id === userId || (isAdmin && n.user_id === 'super-admin')) {
        n.is_read = true;
      }
    });
    saveStorageDB(db);
    return { success: true };
  },

  // Universal Search (tenant & role isolated)
  search(query: string) {
    const db = getStorageDB();
    const q = query.trim().toLowerCase();
    if (!q) return { results: [] };

    const me = this.getMe();
    const isStudent = !!me?.student && me?.user?.role !== 'TEACHER';
    const studentClass = me?.student?.class_name;

    const results: Array<{ id: string; title: string; subtitle: string; type: string }> = [];

    // Only faculty/admin can search student roster
    if (!isStudent) {
      db.students.forEach((s) => {
        if (
          s.name.toLowerCase().includes(q) ||
          s.student_id.toLowerCase().includes(q) ||
          (s.roll_number && String(s.roll_number).toLowerCase().includes(q)) ||
          (s.class_name && s.class_name.toLowerCase().includes(q))
        ) {
          results.push({
            id: s.id,
            title: s.name,
            subtitle: `Student • ${s.student_id} (${s.class_name}-${s.section})`,
            type: 'student',
          });
        }
      });
    }

    db.materials.forEach((m) => {
      if (isStudent && !(m.visibility === 'all' || isAllVal(m.class_name) || normStr(m.class_name) === normStr(studentClass))) {
        return;
      }
      if (
        m.title.toLowerCase().includes(q) ||
        (m.chapter && m.chapter.toLowerCase().includes(q)) ||
        (m.topic && m.topic.toLowerCase().includes(q)) ||
        (m.subject && m.subject.toLowerCase().includes(q))
      ) {
        results.push({
          id: m.id,
          title: m.title,
          subtitle: `Study Material • ${m.subject} (${m.chapter || 'General'})`,
          type: 'material',
        });
      }
    });

    db.tests.forEach((t) => {
      if (isStudent && !(isAllVal(t.class_name) || normStr(t.class_name) === normStr(studentClass))) {
        return;
      }
      if (t.title.toLowerCase().includes(q) || t.subject.toLowerCase().includes(q)) {
        results.push({
          id: t.id,
          title: t.title,
          subtitle: `CBT Test • ${t.subject} (${t.duration_minutes}m)`,
          type: 'test',
        });
      }
    });

    db.assignments.forEach((a) => {
      if (isStudent && !(isAllVal(a.class_name) || normStr(a.class_name) === normStr(studentClass))) {
        return;
      }
      if (a.title.toLowerCase().includes(q) || a.subject.toLowerCase().includes(q)) {
        results.push({
          id: a.id,
          title: a.title,
          subtitle: `Assignment • ${a.subject} (${a.class_name})`,
          type: 'assignment',
        });
      }
    });

    db.announcements.forEach((ann) => {
      if (
        ann.title.toLowerCase().includes(q) ||
        (ann.message && ann.message.toLowerCase().includes(q))
      ) {
        results.push({
          id: ann.id,
          title: ann.title,
          subtitle: `Announcement • ${ann.target_class || 'All'}`,
          type: 'announcement',
        });
      }
    });

    return { results };
  },

  // Reports
  getReportsSummary() {
    const db = getStorageDB();
    const totalStudents = db.students.length;
    const totalAttendance = db.attendance.length;
    const presentAttendance = db.attendance.filter((a) => a.status === 'present').length;
    const avgAttendance = totalAttendance > 0 ? Math.round((presentAttendance / totalAttendance) * 100) : 0;

    const totalTests = db.tests.length;
    const totalMaterials = db.materials.length;
    const totalAssignments = db.assignments.length;

    return {
      total_students: totalStudents,
      avg_attendance: avgAttendance,
      total_tests: totalTests,
      total_materials: totalMaterials,
      total_assignments: totalAssignments,
    };
  },

  getTeacherDashboardStats(): DashboardStats {
    const db = getStorageDB();
    const totalStudents = db.students.length;
    const totalClasses = db.classes.length;
    const totalMaterials = db.materials.length;
    const totalTests = db.tests.length;

    const today = new Date().toISOString().split('T')[0];
    const todayAtt = db.attendance.filter((a) => a.date === today);
    const presentToday = todayAtt.filter((a) => a.status === 'present').length;
    const absentToday = todayAtt.filter((a) => a.status === 'absent').length;
    const lateToday = todayAtt.filter((a) => a.status === 'late').length;

    const pendingAssignments = db.assignments.length;
    const upcomingTests = db.tests.length;
    const recentSubmissions = db.submissions.length;

    const allMarks = db.marks;
    const avgPerf =
      allMarks.length > 0
        ? Math.round(allMarks.reduce((acc, m) => acc + (m.percentage || 0), 0) / allMarks.length)
        : 0;

    return {
      total_students: totalStudents,
      present_today: presentToday,
      absent_today: absentToday,
      late_today: lateToday,
      pending_assignments: pendingAssignments,
      upcoming_tests: upcomingTests,
      recent_submissions: recentSubmissions,
      average_class_performance: avgPerf,
      total_materials: totalMaterials,
      total_classes: totalClasses,
    };
  },

  updateTeacherProfile(payload: any) {
    const db = getStorageDB();
    const me = this.getMe();
    if (me?.teacher) {
      const idx = db.teachers.findIndex((t) => t.id === me.teacher.id);
      if (idx >= 0) {
        const nextSchoolName = payload.academy_name || payload.institution;
        const nextSchoolLogo = payload.academy_logo !== undefined ? payload.academy_logo : undefined;
        db.teachers[idx] = {
          ...db.teachers[idx],
          ...payload,
          ...(nextSchoolName ? { institution: nextSchoolName, academy_name: nextSchoolName } : {}),
          ...(nextSchoolLogo !== undefined ? { academy_logo: nextSchoolLogo } : {}),
        };
        if (nextSchoolName || nextSchoolLogo !== undefined) {
          db.students.forEach((s) => {
            if (nextSchoolName) s.academy_name = nextSchoolName;
            if (nextSchoolLogo !== undefined) s.academy_logo = nextSchoolLogo;
          });
        }
        if (me.user) {
          const uIdx = db.users.findIndex((u) => u.id === me.user.id);
          if (uIdx >= 0) {
            if (payload.name) db.users[uIdx].name = payload.name;
            if (payload.phone !== undefined) db.users[uIdx].phone = payload.phone;
            if (payload.profile_photo !== undefined) db.users[uIdx].profile_photo = payload.profile_photo;
          }
        }
        saveStorageDB(db);
        const stored = JSON.parse(localStorage.getItem('edupulse_auth_state') || '{}');
        stored.teacher = db.teachers[idx];
        localStorage.setItem('edupulse_auth_state', JSON.stringify(stored));
      }
    }
    return { success: true, message: 'Profile updated successfully' };
  },

  updateStudentProfile(payload: any) {
    const db = getStorageDB();
    const me = this.getMe();
    if (me?.student) {
      const idx = db.students.findIndex((s) => s.id === me.student.id);
      if (idx >= 0) {
        db.students[idx] = { ...db.students[idx], ...payload };
        if (me.user) {
          const uIdx = db.users.findIndex((u) => u.id === me.user.id);
          if (uIdx >= 0) {
            if (payload.phone !== undefined) db.users[uIdx].phone = payload.phone;
            if (payload.profile_photo !== undefined) db.users[uIdx].profile_photo = payload.profile_photo;
          }
        }
        saveStorageDB(db);
        const stored = JSON.parse(localStorage.getItem('edupulse_auth_state') || '{}');
        stored.student = db.students[idx];
        localStorage.setItem('edupulse_auth_state', JSON.stringify(stored));
      }
    }
    return { success: true, message: 'Profile updated successfully' };
  },

  getStaff() {
    const db = getStorageDB();
    const me = this.getMe();
    const teacher = me?.teacher || db.teachers[0];
    const academyName = teacher?.academy_name || teacher?.institution || 'Academiq Academy';
    const academyCode = teacher?.academy_code || 'ACAD-2026';
    const academyId = teacher?.academy_id || teacher?.id || 'academy-default';

    const facultyList = db.teachers.length > 0 ? db.teachers : teacher ? [teacher] : [];

    return {
      academy: {
        id: academyId,
        name: academyName,
        code: academyCode,
        logo: teacher?.academy_logo || '',
        academy_logo: teacher?.academy_logo || '',
        role: teacher?.role_in_academy || 'HEAD_TEACHER',
        active_workspace_mode: ((teacher?.active_workspace_mode as any) || 'academy') as 'personal' | 'academy',
        faculty_count: facultyList.length || 1,
        total_faculty: facultyList.length || 1,
        total_students: db.students.length || 0,
        total_classes: db.classes.length || 12,
        is_owner: teacher?.is_owner ?? true,
      },
      faculty: facultyList.map((t) => ({
        id: t.id,
        user_id: t.user_id,
        teacher_id: t.teacher_id,
        name: t.name,
        email: t.email,
        phone: t.phone || '',
        subject: t.subject || 'General Academics',
        classes_taught: t.classes_taught || [],
        role_in_academy: t.role_in_academy || 'FACULTY',
        is_owner: t.is_owner ?? false,
        can_upload_gallery: Boolean(
          t.can_upload_gallery || t.is_owner || t.id === academyId || t.role_in_academy === 'HEAD_TEACHER'
        ),
        profile_photo: t.profile_photo || '',
        joined_at: (t as any).created_at || new Date().toISOString(),
        materials_count: db.materials.filter((m) => m.teacher_id === t.id).length,
        tests_count: db.tests.filter((test) => test.teacher_id === t.id).length,
        is_current_user: t.id === teacher?.id,
      })),
      invitations: [],
      memos: ((db as any).faculty_memos || []) as any[],
      available_workspaces: [
        {
          id: academyId,
          name: academyName,
          code: academyCode,
          mode: 'academy',
          label: `${academyName} (Shared Academy)`,
          role: teacher?.role_in_academy || 'HEAD_TEACHER',
          is_current: true,
          is_owner: true,
        },
      ],
    };
  },

  inviteStaff(payload: any) {
    return { success: true, message: `Invitation sent to ${payload.email}` };
  },

  joinAcademy(payload: any) {
    return { success: true, message: `Joined academy with code ${payload.academy_code}` };
  },

  switchWorkspace(mode: 'personal' | 'academy') {
    const db = getStorageDB();
    const me = this.getMe();
    if (me?.teacher) {
      const idx = db.teachers.findIndex((t) => t.id === me.teacher.id);
      if (idx >= 0) {
        db.teachers[idx].active_workspace_mode = mode;
        saveStorageDB(db);
        const stored = JSON.parse(localStorage.getItem('edupulse_auth_state') || '{}');
        stored.teacher = db.teachers[idx];
        localStorage.setItem('edupulse_auth_state', JSON.stringify(stored));
      }
    }
    return { success: true, mode };
  },

  leaveAcademy() {
    return { success: true, message: 'Left academy' };
  },

  updateAcademyName(name: string) {
    return this.updateAcademyBranding({ academy_name: name });
  },

  updateAcademyBranding(payload: { academy_name?: string; academy_logo?: string }) {
    const db = getStorageDB();
    const me = this.getMe();
    if (me?.teacher) {
      const idx = db.teachers.findIndex((t) => t.id === me.teacher.id);
      if (idx >= 0) {
        if (payload.academy_name && payload.academy_name.trim()) {
          db.teachers[idx].academy_name = payload.academy_name.trim();
          db.teachers[idx].institution = payload.academy_name.trim();
        }
        if (payload.academy_logo !== undefined) {
          db.teachers[idx].academy_logo = payload.academy_logo;
        }
        db.students.forEach((s) => {
          if (payload.academy_name && payload.academy_name.trim()) {
            s.academy_name = payload.academy_name.trim();
          }
          if (payload.academy_logo !== undefined) {
            s.academy_logo = payload.academy_logo;
          }
        });
        saveStorageDB(db);
        const stored = JSON.parse(localStorage.getItem('edupulse_auth_state') || '{}');
        stored.teacher = db.teachers[idx];
        localStorage.setItem('edupulse_auth_state', JSON.stringify(stored));
      }
    }
    return { success: true, message: 'Academy branding updated successfully' };
  },

  postStaffMemo(payload: any) {
    const db = getStorageDB();
    const me = this.getMe();
    if (!(db as any).faculty_memos) (db as any).faculty_memos = [];
    const newMemo = {
      id: `memo-${Date.now()}`,
      academy_id: me?.teacher?.academy_id || 'default',
      author_teacher_id: me?.teacher?.id || 't1',
      author_name: me?.teacher?.name || 'Educator',
      author_role: me?.teacher?.role_in_academy || 'FACULTY',
      title: payload.title,
      content: payload.content,
      priority: payload.priority || 'normal',
      created_at: new Date().toISOString(),
    };
    (db as any).faculty_memos.push(newMemo);
    saveStorageDB(db);
    return { success: true, memo: newMemo };
  },

  deleteStaffMemo(id: string) {
    const db = getStorageDB();
    if ((db as any).faculty_memos) {
      (db as any).faculty_memos = (db as any).faculty_memos.filter((m: any) => m.id !== id);
      saveStorageDB(db);
    }
    return { success: true };
  },

  getTeacherSchoolProfile() {
    const db = getStorageDB();
    const me = this.getMe();
    const teacher = me?.teacher;
    if (!teacher) throw new Error('Teacher profile not found.');

    const academyId = teacher.academy_id || teacher.id;
    const peers = db.teachers.filter((t) => (t.academy_id || t.id) === academyId);
    const owner = peers.find((t) => t.id === academyId) || peers.find((t) => t.role_in_academy === 'HEAD_TEACHER') || teacher;
    const existing = owner.school_profile || teacher.school_profile;
    const isOwner = academyId === teacher.id || teacher.role_in_academy === 'HEAD_TEACHER';

    const school_profile = {
      academy_id: academyId,
      academy_name: owner.academy_name || owner.institution || teacher.academy_name || 'Academiq Campus',
      academy_code: owner.academy_code || teacher.academy_code || 'ACAD-0000',
      academy_logo: owner.academy_logo || teacher.academy_logo || '',
      institute_type: existing?.institute_type || 'School',
      board: existing?.board || '',
      principal_name: existing?.principal_name || '',
      vice_principal_name: existing?.vice_principal_name || '',
      tagline: existing?.tagline || '',
      affiliation_number: existing?.affiliation_number || '',
      established_year: existing?.established_year || '',
      timings: existing?.timings || '',
      contact_phone: existing?.contact_phone || owner.phone || '',
      contact_email: existing?.contact_email || owner.email || '',
      website: existing?.website || '',
      address: existing?.address || '',
      city_state: existing?.city_state || '',
      about: existing?.about || '',
      student_visible_fields: Array.isArray(existing?.student_visible_fields)
        ? existing.student_visible_fields
        : (['board', 'timings'] as any),
      branding_accent_color: existing?.branding_accent_color || '',
      principal_signature_png: existing?.principal_signature_png || '',
      official_stamp_png: existing?.official_stamp_png || '',
      watermark_text: existing?.watermark_text || '',
      stamp_label: existing?.stamp_label || '',
      updated_at: existing?.updated_at || new Date().toISOString(),
    };

    const allowedIds = new Set([academyId, ...peers.map((p) => p.id)]);
    return {
      school_profile,
      can_edit: isOwner,
      stats: {
        total_faculty: peers.length,
        total_students: db.students.filter((s) => allowedIds.has(s.teacher_id) && s.is_active).length,
        total_classes: db.classes.filter((c) => allowedIds.has(c.teacher_id)).length,
      },
    };
  },

  updateTeacherSchoolProfile(payload: any) {
    const db = getStorageDB();
    const me = this.getMe();
    const teacher = me?.teacher;
    if (!teacher) throw new Error('Teacher profile not found.');

    const academyId = teacher.academy_id || teacher.id;
    const isOwner = academyId === teacher.id || teacher.role_in_academy === 'HEAD_TEACHER';
    if (!isOwner) {
      throw new Error('Only the Principal / Admin (Head Educator) can update the School / Tuition Profile.');
    }

    const current = this.getTeacherSchoolProfile().school_profile;
    const nextName =
      payload.academy_name !== undefined && String(payload.academy_name).trim()
        ? String(payload.academy_name).trim()
        : current.academy_name;
    const nextLogo = payload.academy_logo !== undefined ? String(payload.academy_logo).trim() : current.academy_logo;

    const updatedProfile = {
      ...current,
      ...payload,
      academy_name: nextName,
      academy_logo: nextLogo,
      student_visible_fields: Array.isArray(payload.student_visible_fields)
        ? payload.student_visible_fields.slice(0, 3)
        : current.student_visible_fields,
      updated_at: new Date().toISOString(),
    };

    db.teachers.forEach((t) => {
      if ((t.academy_id || t.id) === academyId) {
        t.academy_name = nextName;
        t.institution = nextName;
        t.academy_logo = nextLogo;
        t.school_profile = updatedProfile;
      }
    });

    db.students.forEach((s) => {
      s.academy_name = nextName;
      s.academy_logo = nextLogo;
    });

    saveStorageDB(db);
    const stored = JSON.parse(localStorage.getItem('edupulse_auth_state') || '{}');
    const updatedMe = db.teachers.find((t) => t.id === teacher.id);
    if (updatedMe) {
      stored.teacher = updatedMe;
      localStorage.setItem('edupulse_auth_state', JSON.stringify(stored));
    }

    return {
      success: true,
      school_profile: updatedProfile,
      message: 'School / Tuition Profile updated and synced across faculty and student views.',
    };
  },

  getStudentSchoolProfile() {
    const db = getStorageDB();
    const me = this.getMe();
    const student = me?.student;
    if (!student) throw new Error('Student profile not found.');

    const directTeacher = db.teachers.find(
      (t) => t.id === student.teacher_id || t.academy_id === student.teacher_id
    );
    const academyId = directTeacher?.academy_id || directTeacher?.id || student.teacher_id;
    const peers = db.teachers.filter((t) => (t.academy_id || t.id) === academyId);
    const owner = peers.find((t) => t.id === academyId) || peers.find((t) => t.role_in_academy === 'HEAD_TEACHER') || directTeacher;
    const sp = owner?.school_profile || peers.find((t) => !!t.school_profile)?.school_profile;

    const labels: Record<string, string> = {
      institute_type: 'Institution Type',
      board: 'Board / Affiliation',
      tagline: 'Motto / Tagline',
      timings: 'Campus / Batch Timings',
      contact_phone: 'Helpline Phone',
      contact_email: 'Official Email',
      address: 'Campus Address',
      website: 'Official Website',
      established_year: 'Established Year',
      about: 'About Institution',
    };

    const allowedKeys: string[] = Array.isArray(sp?.student_visible_fields)
      ? sp.student_visible_fields
      : ['board', 'timings'];

    const fullValues: Record<string, string> = {
      institute_type: sp?.institute_type || '',
      board: sp?.board || '',
      tagline: sp?.tagline || '',
      timings: sp?.timings || '',
      contact_phone: sp?.contact_phone || '',
      contact_email: sp?.contact_email || '',
      address: [sp?.address, sp?.city_state].filter(Boolean).join(', '),
      website: sp?.website || '',
      established_year: sp?.established_year || '',
      about: sp?.about || '',
    };

    const visible_extras = allowedKeys
      .filter((key) => Boolean(labels[key]) && Boolean(fullValues[key]))
      .map((key) => ({
        key: key as any,
        label: labels[key],
        value: fullValues[key],
      }));

    return {
      school_profile: {
        academy_name: owner?.academy_name || owner?.institution || student.academy_name || 'Academiq Campus',
        academy_logo: owner?.academy_logo || student.academy_logo || '',
        principal_name: sp?.principal_name || '',
        vice_principal_name: sp?.vice_principal_name || '',
        branding_accent_color: sp?.branding_accent_color || '',
        principal_signature_png: sp?.principal_signature_png || '',
        official_stamp_png: sp?.official_stamp_png || '',
        watermark_text: sp?.watermark_text || '',
        visible_extras,
      },
    };
  },

  // Offline Question Bank & Zero-API Smart Generator
  getQuestionBank(params?: { subject?: string; chapter?: string; difficulty?: string; class_name?: string; search?: string }) {
    const db = getStorageDB();
    let list = [...db.question_bank];
    if (params?.subject && !isAllVal(params.subject)) {
      list = list.filter((q) => normStr(q.subject) === normStr(params.subject));
    }
    if (params?.chapter) {
      list = list.filter((q) => normStr(q.chapter).includes(normStr(params.chapter)));
    }
    if (params?.difficulty && !isAllVal(params.difficulty)) {
      list = list.filter((q) => q.difficulty === params.difficulty);
    }
    if (params?.class_name && !isAllVal(params.class_name)) {
      list = list.filter((q) => normStr(q.class_name) === normStr(params.class_name));
    }
    if (params?.search) {
      const q = params.search.toLowerCase();
      list = list.filter(
        (item) =>
          item.question_text.toLowerCase().includes(q) ||
          item.subject.toLowerCase().includes(q) ||
          item.chapter.toLowerCase().includes(q)
      );
    }
    return list;
  },

  addQuestionBankItems(payload: any | any[]) {
    const db = getStorageDB();
    const me = this.getMe();
    const items = Array.isArray(payload) ? payload : [payload];
    const now = new Date().toISOString();
    const created = items.map((item, idx) => ({
      id: `qb-${Date.now()}-${idx}`,
      academy_id: me?.teacher?.academy_id || me?.teacher?.id || 'academy-default',
      teacher_id: me?.teacher?.id || 'prof-tch-main',
      subject: String(item.subject || 'General').trim(),
      chapter: String(item.chapter || 'General').trim(),
      class_name: String(item.class_name || 'All Classes').trim(),
      difficulty: item.difficulty || 'medium',
      question_text: String(item.question_text || '').trim(),
      option_a: String(item.option_a || '').trim(),
      option_b: String(item.option_b || '').trim(),
      option_c: String(item.option_c || '').trim(),
      option_d: String(item.option_d || '').trim(),
      correct_option: (String(item.correct_option || 'A').toUpperCase() as any),
      positive_marks: Number(item.positive_marks) || 4,
      negative_marks: Number(item.negative_marks) || 1,
      explanation: item.explanation || '',
      created_by_name: me?.teacher?.name || 'Faculty',
      created_at: now,
    }));
    db.question_bank.unshift(...created);
    saveStorageDB(db);
    return { created, count: created.length };
  },

  deleteQuestionBankItem(id: string) {
    const db = getStorageDB();
    db.question_bank = db.question_bank.filter((q) => q.id !== id);
    saveStorageDB(db);
    return { success: true };
  },

  aiGenerateTestQuestions(payload: {
    topic: string;
    subject: string;
    class_name: string;
    difficulty: 'easy' | 'medium' | 'hard';
    count: number;
    positive_marks?: number;
    negative_marks?: number;
    save_to_bank?: boolean;
  }) {
    const questions = generateSmartQuestionsOffline(payload);
    let saved_to_bank_count = 0;
    if (payload.save_to_bank) {
      const added = this.addQuestionBankItems(
        questions.map((q) => ({
          ...q,
          subject: payload.subject,
          chapter: payload.topic,
          class_name: payload.class_name,
          difficulty: payload.difficulty,
        }))
      );
      saved_to_bank_count = added.count;
    }
    return { questions, saved_to_bank_count };
  },

  // Bulk CSV Student Import
  bulkImportStudents(rows: Array<Record<string, any>>) {
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error('Please provide an array of student rows to import.');
    }
    const db = getStorageDB();
    const me = this.getMe();
    const teacher = me?.teacher;
    const year = new Date().getFullYear();
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const created: Array<{ student: StudentProfile; credentials: any }> = [];
    const skipped: Array<{ row: number; name?: string; reason: string }> = [];

    rows.slice(0, 200).forEach((rawRow: any, idx: number) => {
      const rowNum = idx + 1;
      const name = String(rawRow?.name || '').trim();
      const roll_number = String(rawRow?.roll_number || '').trim();
      const class_name = String(rawRow?.class_name || '').trim();
      const section = String(rawRow?.section || 'A').trim().replace(/^Section\s+/i, '') || 'A';
      const parent_name = String(rawRow?.parent_name || 'Guardian').trim();
      const parent_phone = String(rawRow?.parent_phone || '').trim();

      if (!name || !roll_number || !class_name) {
        skipped.push({ row: rowNum, name: name || undefined, reason: 'Missing required field (name, roll_number, or class_name).' });
        return;
      }

      const duplicate = db.students.find(
        (s) =>
          normStr(s.class_name) === normStr(class_name) &&
          normStr(s.section.replace(/^Section\s+/i, '')) === normStr(section) &&
          normStr(s.roll_number) === normStr(roll_number)
      );
      if (duplicate) {
        skipped.push({ row: rowNum, name, reason: `Roll #${roll_number} already exists in ${class_name} (${section}).` });
        return;
      }

      const nextNumber = db.students.length + 101 + created.length;
      const autoStudentId = `STU-${year}-${String(nextNumber).padStart(5, '0')}`;
      const studentEmail =
        rawRow?.email && String(rawRow.email).trim()
          ? String(rawRow.email).trim().toLowerCase()
          : `${autoStudentId.toLowerCase()}@student.academiq.edu`;

      if (db.users.some((u) => u.email.toLowerCase() === studentEmail)) {
        skipped.push({ row: rowNum, name, reason: `Email ${studentEmail} is already registered.` });
        return;
      }

      let tempPassword = '';
      for (let c = 0; c < 6; c++) {
        tempPassword += chars.charAt(Math.floor(Math.random() * chars.length));
      }

      const now = new Date().toISOString();
      const userId = `usr-stu-${Date.now()}-${idx}`;
      const studentDocId = `stu-${Date.now()}-${idx}`;

      const newUser: User = {
        id: userId,
        role: 'STUDENT',
        name,
        email: studentEmail,
        phone: String(rawRow?.phone || '').trim(),
        password_hash: hashLocalSecret(tempPassword),
        profile_photo: '',
        must_change_password: true,
        is_active: true,
        created_at: now,
        updated_at: now,
      };

      const newStudent: StudentProfile = {
        id: studentDocId,
        user_id: userId,
        teacher_id: teacher?.id || 'prof-tch-main',
        student_id: autoStudentId,
        roll_number,
        name,
        email: studentEmail,
        phone: String(rawRow?.phone || '').trim(),
        class_name,
        section,
        batch: rawRow?.batch_name || rawRow?.batch ? String(rawRow?.batch_name || rawRow?.batch).trim() : undefined,
        batch_name: rawRow?.batch_name || rawRow?.batch ? String(rawRow?.batch_name || rawRow?.batch).trim() : undefined,
        parent_name,
        parent_phone,
        dob: rawRow?.dob ? String(rawRow.dob).trim() : undefined,
        address: rawRow?.address ? String(rawRow.address).trim() : undefined,
        academy_name: teacher?.academy_name || teacher?.institution || 'Academiq Campus',
        academy_code: teacher?.academy_code || '',
        academy_logo: teacher?.academy_logo || '',
        is_active: true,
        created_at: now,
      };

      db.users.push(newUser);
      db.students.push(newStudent);
      created.push({
        student: newStudent,
        credentials: {
          student_id: autoStudentId,
          temporary_password: tempPassword,
          name,
          roll_number,
          class_name,
          section,
          email: studentEmail,
        },
      });
    });

    if (created.length > 0) saveStorageDB(db);
    return {
      created,
      skipped,
      message: `Imported ${created.length} student(s)${skipped.length ? `, skipped ${skipped.length}` : ''}.`,
    };
  },

  // Exam Admit Card Configuration
  getAdmitCardConfigs(): AdmitCardConfig[] {
    const db = getStorageDB();
    return [...(db.admit_card_configs || [])].reverse();
  },

  saveAdmitCardConfig(payload: {
    exam_name: string;
    class_name: string;
    center_name?: string;
    reporting_time?: string;
    instructions?: string;
    schedule: Array<{ subject: string; date: string; time: string }>;
  }) {
    const db = getStorageDB();
    const me = this.getMe();
    const teacher = me?.teacher;
    const academyId = teacher?.academy_id || teacher?.id || 'academy-default';
    const now = new Date().toISOString();

    const cleanSchedule = Array.isArray(payload.schedule)
      ? payload.schedule
          .filter((r) => r && r.subject && String(r.subject).trim())
          .map((r) => ({
            subject: String(r.subject).trim(),
            date: String(r.date || '').trim(),
            time: String(r.time || '').trim(),
          }))
      : [];

    const existing = db.admit_card_configs.find(
      (c) =>
        normStr(c.class_name) === normStr(payload.class_name) &&
        normStr(c.exam_name) === normStr(payload.exam_name)
    );

    if (existing) {
      existing.center_name = payload.center_name ? String(payload.center_name).trim() : existing.center_name;
      existing.reporting_time = payload.reporting_time ? String(payload.reporting_time).trim() : existing.reporting_time;
      existing.instructions = payload.instructions !== undefined ? String(payload.instructions).trim() : existing.instructions;
      existing.schedule = cleanSchedule;
      existing.updated_at = now;
      saveStorageDB(db);
      return existing;
    }

    const newConfig: AdmitCardConfig = {
      id: `adm-${Date.now()}`,
      academy_id: academyId,
      exam_name: String(payload.exam_name).trim(),
      class_name: String(payload.class_name).trim(),
      center_name: payload.center_name ? String(payload.center_name).trim() : undefined,
      reporting_time: payload.reporting_time ? String(payload.reporting_time).trim() : '08:30 AM',
      instructions: payload.instructions ? String(payload.instructions).trim() : '',
      schedule: cleanSchedule,
      created_by: teacher?.name || 'Faculty',
      updated_at: now,
    };
    db.admit_card_configs.push(newConfig);
    saveStorageDB(db);
    return newConfig;
  },

  getStudentAdmitCard() {
    const db = getStorageDB();
    const me = this.getMe();
    const student = me?.student;
    if (!student) throw new Error('Student record not found.');
    const ownerTeacher = db.teachers.find((t) => t.id === student.teacher_id || t.academy_id === student.teacher_id) || db.teachers[0];
    const sp = ownerTeacher?.school_profile;
    const academyName = student.academy_name || ownerTeacher?.academy_name || ownerTeacher?.institution || 'Academiq Campus';
    const academyCode = student.academy_code || ownerTeacher?.academy_code || '';
    const academyLogo = student.academy_logo || ownerTeacher?.academy_logo || '';

    const admitConfigs = (db.admit_card_configs || [])
      .filter((c) => isAllVal(c.class_name) || normStr(c.class_name) === normStr(student.class_name))
      .reverse();

    return {
      student: {
        ...student,
        academy_name: academyName,
        academy_code: academyCode,
        academy_logo: academyLogo,
      },
      school: {
        academy_name: academyName,
        academy_code: academyCode,
        academy_logo: academyLogo,
        principal_name: sp?.principal_name || '',
        contact_phone: sp?.contact_phone || '',
        address: [sp?.address, sp?.city_state].filter(Boolean).join(', '),
        branding_accent_color: sp?.branding_accent_color || '',
        principal_signature_png: sp?.principal_signature_png || '',
        official_stamp_png: sp?.official_stamp_png || '',
        watermark_text: sp?.watermark_text || '',
      },
      admit_configs: admitConfigs,
    };
  },

  // Leaves & PTM
  getTeacherLeaves(): LeaveRequest[] {
    const db = getStorageDB();
    return [...(db.leave_requests || [])].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  },

  reviewLeave(id: string, payload: { status: 'approved' | 'rejected'; teacher_remarks?: string }) {
    const db = getStorageDB();
    const me = this.getMe();
    const leave = db.leave_requests.find((l) => l.id === id);
    if (!leave) throw new Error('Leave application not found.');

    leave.status = payload.status;
    leave.teacher_remarks = payload.teacher_remarks ? String(payload.teacher_remarks).trim() : '';
    leave.reviewed_by = me?.teacher?.name || 'Faculty';
    leave.reviewed_at = new Date().toISOString();

    const student = db.students.find((s) => s.id === leave.student_id);
    if (student?.user_id) {
      db.notifications.unshift({
        id: `notif-lv-${Date.now()}`,
        user_id: student.user_id,
        title: `Leave Application ${payload.status === 'approved' ? 'Approved' : 'Rejected'}`,
        message: `Your leave (${leave.from_date} to ${leave.to_date}) was ${payload.status}.`,
        type: 'announcement',
        is_read: false,
        created_at: new Date().toISOString(),
      });
    }
    saveStorageDB(db);
    return { success: true, leave };
  },

  getStudentLeaves(): LeaveRequest[] {
    const db = getStorageDB();
    const me = this.getMe();
    const studentId = me?.student?.id;
    return (db.leave_requests || [])
      .filter((l) => !studentId || l.student_id === studentId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },

  submitStudentLeave(payload: { from_date: string; to_date: string; leave_type: 'sick' | 'family' | 'academic' | 'other'; reason: string }) {
    const db = getStorageDB();
    const me = this.getMe();
    const student = me?.student;
    if (!student) throw new Error('Student profile not found.');

    const newLeave: LeaveRequest = {
      id: `leave-${Date.now()}`,
      academy_id: student.teacher_id || 'academy-default',
      student_id: student.id,
      student_code: student.student_id,
      student_name: student.name,
      roll_number: student.roll_number,
      class_name: student.class_name,
      section: student.section,
      from_date: String(payload.from_date).trim(),
      to_date: String(payload.to_date).trim(),
      leave_type: payload.leave_type || 'other',
      reason: String(payload.reason).trim(),
      status: 'pending',
      created_at: new Date().toISOString(),
    };
    db.leave_requests.push(newLeave);
    saveStorageDB(db);
    return newLeave;
  },

  getTeacherPtmSchedules(): PtmSchedule[] {
    const db = getStorageDB();
    return [...(db.ptm_schedules || [])].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  },

  createPtmSchedule(payload: any): PtmSchedule {
    const db = getStorageDB();
    const me = this.getMe();
    const teacher = me?.teacher;
    const targetStudent = payload.target_student_id
      ? db.students.find((s) => s.id === payload.target_student_id)
      : undefined;

    const ptm: PtmSchedule = {
      id: `ptm-${Date.now()}`,
      academy_id: teacher?.academy_id || teacher?.id || 'academy-default',
      teacher_id: teacher?.id || 'prof-tch-main',
      teacher_name: teacher?.name || 'Faculty',
      title: String(payload.title).trim(),
      meeting_date: String(payload.meeting_date).trim(),
      time_slot: String(payload.time_slot).trim(),
      mode: payload.mode === 'online' ? 'online' : 'offline',
      meeting_link: payload.meeting_link ? String(payload.meeting_link).trim() : undefined,
      location: payload.location ? String(payload.location).trim() : undefined,
      class_name: payload.class_name ? String(payload.class_name).trim() : undefined,
      target_student_id: targetStudent?.id,
      target_student_name: targetStudent?.name,
      notes: payload.notes ? String(payload.notes).trim() : undefined,
      created_at: new Date().toISOString(),
    };
    db.ptm_schedules.push(ptm);
    saveStorageDB(db);
    return ptm;
  },

  deletePtmSchedule(id: string) {
    const db = getStorageDB();
    db.ptm_schedules = db.ptm_schedules.filter((p) => p.id !== id);
    saveStorageDB(db);
    return { success: true };
  },

  getStudentPtmSchedules(): PtmSchedule[] {
    const db = getStorageDB();
    const me = this.getMe();
    const student = me?.student;
    return (db.ptm_schedules || [])
      .filter((p) => {
        if (!student) return true;
        if (p.target_student_id) return p.target_student_id === student.id;
        if (p.class_name && !isAllVal(p.class_name)) return normStr(p.class_name) === normStr(student.class_name);
        return true;
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },

  // Parent Progress Reports & Summary
  getParentReports(className?: string) {
    const db = getStorageDB();
    const me = this.getMe();
    const teacher = me?.teacher;
    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;

    const students = db.students.filter(
      (s) => s.is_active && (!className || isAllVal(className) || normStr(s.class_name) === normStr(className))
    );

    const reports = students.map((student) => {
      const allAtt = db.attendance.filter((a) => a.student_id === student.id);
      const presentTotal = allAtt.filter((a) => a.status === 'present').length;
      const attendance_percentage = allAtt.length > 0 ? Math.round((presentTotal / allAtt.length) * 100) : 0;
      const weeklyAtt = allAtt.filter((a) => new Date(a.date).getTime() >= sevenDaysAgoMs);
      const weekly_present = weeklyAtt.filter((a) => a.status === 'present').length;

      const classAssignments = db.assignments.filter((a) => normStr(a.class_name) === normStr(student.class_name));
      const submissions = db.submissions.filter((s) => s.student_id === student.id);
      const studentMarks = db.marks.filter((m) => m.student_id === student.id);
      const avg_marks_percentage =
        studentMarks.length > 0 ? Math.round(studentMarks.reduce((acc, m) => acc + (m.percentage || 0), 0) / studentMarks.length) : 0;

      const testResults = db.test_results.filter((r) => r.student_id === student.id);
      const cbt_avg_percentage =
        testResults.length > 0 ? Math.round(testResults.reduce((acc, r) => acc + (r.percentage || 0), 0) / testResults.length) : 0;

      return {
        student_id: student.student_id,
        student_doc_id: student.id,
        student_name: student.name,
        roll_number: student.roll_number,
        class_name: student.class_name,
        section: student.section,
        parent_name: student.parent_name || 'Guardian',
        parent_phone: student.parent_phone || '',
        student_email: student.email || '',
        attendance_percentage,
        weekly_present,
        weekly_total: weeklyAtt.length,
        assignments_completed: submissions.length,
        assignments_total: classAssignments.length,
        avg_marks_percentage,
        cbt_avg_percentage,
        latest_rank: testResults[0]?.rank ?? null,
        recent_marks: studentMarks.slice(0, 5).map((m) => ({
          subject: m.subject,
          exam_name: m.exam_name,
          obtained: m.obtained_marks ?? m.marks_obtained ?? 0,
          max: m.max_marks,
          percentage: m.percentage,
          grade: m.grade,
        })),
        recent_tests: testResults.slice(0, 5).map((r) => ({
          test_id: r.test_id,
          title: r.test_title || 'CBT Test',
          score: r.marks_obtained ?? r.score_obtained ?? 0,
          max: r.max_marks ?? r.total_marks ?? 100,
          percentage: r.percentage,
          rank: r.rank,
        })),
      };
    });

    const sp = teacher?.school_profile;
    return {
      reports,
      school: {
        academy_name: teacher?.academy_name || teacher?.institution || 'Academiq Campus',
        academy_logo: teacher?.academy_logo || '',
        academy_code: teacher?.academy_code || '',
        principal_name: sp?.principal_name || '',
        branding_accent_color: sp?.branding_accent_color || '',
        principal_signature_png: sp?.principal_signature_png || '',
        official_stamp_png: sp?.official_stamp_png || '',
        watermark_text: sp?.watermark_text || '',
      },
    };
  },

  sendParentWeeklyEmail(studentId: string, payload?: { parent_email?: string; custom_note?: string }) {
    const db = getStorageDB();
    const me = this.getMe();
    const academyName = me?.teacher?.academy_name || me?.teacher?.institution || 'Academiq Campus';
    const student = db.students.find((s) => s.id === studentId || s.student_id === studentId);
    if (!student) throw new Error('Student not found.');

    const { reports } = this.getParentReports();
    const summary = reports.find((r) => r.student_doc_id === student.id) || reports[0];
    const recipient = (payload?.parent_email && String(payload.parent_email).trim()) || student.email || '';
    const subject = `[${academyName}] Weekly Progress Report: ${student.name} (${student.class_name})`;
    const summary_text = [
      `${academyName} — Weekly Student Progress Report`,
      `Student: ${student.name} (${student.student_id}, Roll #${student.roll_number})`,
      `Class: ${student.class_name} - Sec ${student.section}`,
      `Parent/Guardian: ${student.parent_name || 'Guardian'}`,
      '',
      `• Overall Attendance: ${summary?.attendance_percentage ?? 0}% (Last 7 days: ${summary?.weekly_present ?? 0}/${summary?.weekly_total ?? 0})`,
      `• Homework Completed: ${summary?.assignments_completed ?? 0} / ${summary?.assignments_total ?? 0}`,
      `• Average Academic Marks: ${summary?.avg_marks_percentage ?? 0}%`,
      `• CBT Test Average: ${summary?.cbt_avg_percentage ?? 0}%`,
      payload?.custom_note ? `\nTeacher Note: ${String(payload.custom_note).trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    return {
      status: 'preview_only' as const,
      reason: 'Standalone mode: download the PDF or copy the summary text to share via WhatsApp/Email.',
      recipient,
      subject,
      summary_text,
    };
  },

  getStudentParentSummary() {
    const db = getStorageDB();
    const me = this.getMe();
    const student = me?.student;
    if (!student) throw new Error('Student record not found.');
    const { reports, school } = this.getParentReports();
    const ownerTeacher = db.teachers.find((t) => t.id === student.teacher_id || t.academy_id === student.teacher_id) || db.teachers[0];
    const sp = ownerTeacher?.school_profile;
    const summary = reports.find((r) => r.student_doc_id === student.id);
    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const weekly_attendance_log = db.attendance
      .filter((a) => a.student_id === student.id && new Date(a.date).getTime() >= sevenDaysAgoMs)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 7);

    return {
      student_name: student.name,
      student_id: student.student_id,
      roll_number: student.roll_number,
      class_name: student.class_name,
      section: student.section,
      parent_name: student.parent_name || 'Guardian',
      parent_phone: student.parent_phone || '',
      school_name: school.academy_name,
      school_logo: school.academy_logo,
      principal_name: sp?.principal_name || school.principal_name || '',
      branding_accent_color: sp?.branding_accent_color || school.branding_accent_color || '',
      principal_signature_png: sp?.principal_signature_png || school.principal_signature_png || '',
      official_stamp_png: sp?.official_stamp_png || school.official_stamp_png || '',
      watermark_text: sp?.watermark_text || school.watermark_text || '',
      attendance_percentage: summary?.attendance_percentage ?? 0,
      weekly_present: summary?.weekly_present ?? 0,
      weekly_total: summary?.weekly_total ?? 0,
      weekly_attendance_log,
      assignments_completed: summary?.assignments_completed ?? 0,
      assignments_total: summary?.assignments_total ?? 0,
      avg_marks_percentage: summary?.avg_marks_percentage ?? 0,
      cbt_avg_percentage: summary?.cbt_avg_percentage ?? 0,
      latest_rank: summary?.latest_rank ?? null,
      recent_marks: summary?.recent_marks ?? [],
      recent_tests: summary?.recent_tests ?? [],
    };
  },

  // CBT Test Analytics & Leaderboard
  getTestAnalytics(testId: string) {
    const db = getStorageDB();
    const test = db.tests.find((t) => t.id === testId);
    if (!test) throw new Error('Test not found.');
    const results = db.test_results.filter((r) => r.test_id === testId);
    const ranked = [...results]
      .sort((a, b) => (b.marks_obtained ?? b.score_obtained ?? 0) - (a.marks_obtained ?? a.score_obtained ?? 0))
      .map((r, index, arr) => ({
        rank: index + 1,
        percentile: arr.length > 1 ? Math.round(((arr.length - (index + 1)) / (arr.length - 1)) * 100) : 100,
        student_id: r.student_id,
        student_name: r.student_name,
        student_roll: r.student_roll || '—',
        marks_obtained: r.marks_obtained ?? r.score_obtained ?? 0,
        max_marks: r.max_marks ?? r.total_marks ?? 100,
        percentage: r.percentage,
        accuracy: r.accuracy ?? 0,
        correct_count: r.correct_count ?? 0,
        incorrect_count: r.incorrect_count ?? 0,
        grade: r.grade,
        completed_at: r.completed_at || r.attempted_at,
      }));

    return {
      test,
      participants: ranked.length,
      topper_score: ranked[0]?.marks_obtained ?? 0,
      topper_percentage: ranked[0]?.percentage ?? 0,
      average_percentage: ranked.length > 0 ? Math.round(ranked.reduce((acc, r) => acc + r.percentage, 0) / ranked.length) : 0,
      pass_rate: ranked.length > 0 ? Math.round((ranked.filter((r) => r.percentage >= 40).length / ranked.length) * 100) : 0,
      leaderboard: ranked,
      section_analytics: [],
    };
  },

  getStudentCbtAnalytics() {
    const db = getStorageDB();
    const me = this.getMe();
    const student = me?.student;
    if (!student) throw new Error('Student record not found.');

    const myResults = db.test_results.filter((r) => r.student_id === student.id);
    const test_comparisons = myResults.map((myRes) => {
      const test = db.tests.find((t) => t.id === myRes.test_id);
      const allForTest = db.test_results
        .filter((r) => r.test_id === myRes.test_id)
        .sort((a, b) => (b.marks_obtained ?? b.score_obtained ?? 0) - (a.marks_obtained ?? a.score_obtained ?? 0));
      const rankIdx = allForTest.findIndex((r) => r.student_id === student.id);
      const rank = rankIdx >= 0 ? rankIdx + 1 : 1;
      const percentile = allForTest.length > 1 ? Math.round(((allForTest.length - rank) / (allForTest.length - 1)) * 100) : 100;
      return {
        test_id: myRes.test_id,
        test_title: test?.title || myRes.test_title || 'CBT Test',
        subject: test?.subject || 'General',
        my_score: myRes.marks_obtained ?? myRes.score_obtained ?? 0,
        max_marks: myRes.max_marks ?? myRes.total_marks ?? 100,
        my_percentage: myRes.percentage,
        topper_percentage: allForTest[0]?.percentage ?? myRes.percentage,
        class_avg_percentage:
          allForTest.length > 0 ? Math.round(allForTest.reduce((acc, r) => acc + (r.percentage || 0), 0) / allForTest.length) : myRes.percentage,
        rank,
        total_participants: allForTest.length,
        percentile,
        accuracy: myRes.accuracy ?? 0,
        attempted_at: myRes.attempted_at || myRes.completed_at,
      };
    });

    return {
      total_tests: test_comparisons.length,
      best_rank: test_comparisons.length > 0 ? Math.min(...test_comparisons.map((t) => t.rank)) : null,
      avg_percentile:
        test_comparisons.length > 0 ? Math.round(test_comparisons.reduce((acc, t) => acc + t.percentile, 0) / test_comparisons.length) : 0,
      test_comparisons,
      topic_breakdown: [],
      weak_topics: [],
    };
  },

  getTestLeaderboard(testId: string) {
    const db = getStorageDB();
    const me = this.getMe();
    const student = me?.student;
    const test = db.tests.find((t) => t.id === testId);
    if (!test) throw new Error('Test not found.');
    const ranked = db.test_results
      .filter((r) => r.test_id === testId)
      .sort((a, b) => (b.marks_obtained ?? b.score_obtained ?? 0) - (a.marks_obtained ?? a.score_obtained ?? 0))
      .map((r, index, arr) => ({
        rank: index + 1,
        percentile: arr.length > 1 ? Math.round(((arr.length - (index + 1)) / (arr.length - 1)) * 100) : 100,
        is_me: student ? r.student_id === student.id : false,
        student_name: r.student_name,
        student_roll: r.student_roll || '—',
        marks_obtained: r.marks_obtained ?? r.score_obtained ?? 0,
        max_marks: r.max_marks ?? r.total_marks ?? 100,
        percentage: r.percentage,
        accuracy: r.accuracy ?? 0,
      }));
    return {
      test,
      participants: ranked.length,
      topper_percentage: ranked[0]?.percentage ?? 0,
      average_percentage: ranked.length > 0 ? Math.round(ranked.reduce((acc, r) => acc + r.percentage, 0) / ranked.length) : 0,
      leaderboard: ranked.slice(0, 50),
      my_entry: ranked.find((r) => r.is_me) || null,
    };
  },

  saveChatbotContact(payload: { sessionId?: string; name: string; email?: string; phone?: string; status?: string }) {
    const contact = {
      id: `chat-contact-${Date.now()}`,
      session_id: payload.sessionId || `sess-${Date.now()}`,
      name: String(payload.name || '').trim(),
      email: payload.email ? String(payload.email).trim() : '',
      phone: payload.phone ? String(payload.phone).trim() : '',
      status: payload.status || 'Visitor',
      created_at: new Date().toISOString(),
    };
    try {
      const existing = JSON.parse(localStorage.getItem('academiq_chatbot_contacts_v1') || '[]');
      existing.unshift(contact);
      localStorage.setItem('academiq_chatbot_contacts_v1', JSON.stringify(existing.slice(0, 50)));
    } catch {
      // ignore
    }
    return { success: true, contact };
  },

  // Super Admin Branding Studio (Offline Sync)
  updateSchoolBranding(academyId: string, payload: any) {
    const db = getStorageDB();
    const matchingTeachers = db.teachers.filter((t) => (t.academy_id || t.id) === academyId);
    const primary = matchingTeachers[0];
    const currentProfile = primary?.school_profile || {
      academy_id: academyId,
      academy_name: primary?.academy_name || primary?.institution || 'Academiq School',
      academy_code: primary?.academy_code || '',
      academy_logo: primary?.academy_logo || '',
    };

    const updatedProfile = {
      ...currentProfile,
      principal_name:
        payload.principal_name !== undefined ? String(payload.principal_name).trim() : currentProfile.principal_name || '',
      branding_accent_color:
        payload.branding_accent_color !== undefined
          ? String(payload.branding_accent_color).trim()
          : currentProfile.branding_accent_color || '#59213e',
      principal_signature_png:
        payload.principal_signature_png !== undefined
          ? String(payload.principal_signature_png)
          : currentProfile.principal_signature_png || '',
      official_stamp_png:
        payload.official_stamp_png !== undefined
          ? String(payload.official_stamp_png)
          : currentProfile.official_stamp_png || '',
      watermark_text:
        payload.watermark_text !== undefined ? String(payload.watermark_text).trim() : currentProfile.watermark_text || '',
      stamp_label:
        payload.stamp_label !== undefined ? String(payload.stamp_label).trim() : currentProfile.stamp_label || 'OFFICIAL SEAL',
      updated_at: new Date().toISOString(),
    };

    db.teachers.forEach((t) => {
      if ((t.academy_id || t.id) === academyId) {
        t.school_profile = updatedProfile;
      }
    });
    saveStorageDB(db);

    try {
      const authRaw = localStorage.getItem('edupulse_auth_state');
      if (authRaw) {
        const authState = JSON.parse(authRaw);
        if (authState?.teacher && (authState.teacher.academy_id || authState.teacher.id) === academyId) {
          authState.teacher.school_profile = updatedProfile;
          localStorage.setItem('edupulse_auth_state', JSON.stringify(authState));
        }
      }
    } catch {
      // ignore
    }

    return {
      success: true,
      academy_id: academyId,
      school_profile: updatedProfile,
      message: 'Custom school branding, stamp & signature saved.',
    };
  },

  // Super Admin Health Radar (Offline Computation)
  getPlatformHealthRadar() {
    const db = getStorageDB();
    return computePlatformHealthRadar(db);
  },

  // Encrypted .academiq Vault Export & Restore (Offline + Device Transfer)
  exportVaultSnapshot() {
    const db = getStorageDB();
    const localExtras: Record<string, string> = {};
    try {
      const contacts = localStorage.getItem('academiq_chatbot_contacts_v1');
      if (contacts) localExtras['academiq_chatbot_contacts_v1'] = contacts;
    } catch {
      // ignore
    }
    return {
      schema_version: 1 as const,
      exported_at: new Date().toISOString(),
      source: 'offline' as const,
      db,
      local_extras: localExtras,
    };
  },

  restoreVaultSnapshot(snapshot: { db: any; local_extras?: Record<string, string> }, mode: 'replace' | 'merge' = 'replace') {
    if (!snapshot || !snapshot.db || typeof snapshot.db !== 'object') {
      throw new Error('Invalid vault snapshot payload.');
    }
    const incoming = normalizeLocalDB(snapshot.db);
    const current = getStorageDB();

    let nextDb: LocalDatabase;
    if (mode === 'replace') {
      // Preserve current active super-admin login record if missing from imported snapshot
      const me = this.getMe();
      if (me?.user?.email && !incoming.users.some((u) => u.email?.toLowerCase() === me.user.email.toLowerCase())) {
        incoming.users.unshift(me.user);
      }
      if (me?.teacher?.email && !incoming.teachers.some((t) => t.email?.toLowerCase() === me.teacher.email.toLowerCase())) {
        incoming.teachers.unshift(me.teacher);
      }
      nextDb = incoming;
    } else {
      const mergeArr = <T extends { id?: string }>(base: T[], add: T[]): T[] => {
        const out = [...base];
        const seen = new Set(base.map((x) => x?.id).filter(Boolean));
        for (const item of add) {
          if (item && (!item.id || !seen.has(item.id))) {
            out.push(item);
            if (item.id) seen.add(item.id);
          }
        }
        return out;
      };

      nextDb = {
        users: mergeArr(current.users, incoming.users),
        teachers: mergeArr(current.teachers, incoming.teachers),
        students: mergeArr(current.students, incoming.students),
        classes: mergeArr(current.classes, incoming.classes),
        materials: mergeArr(current.materials, incoming.materials),
        assignments: mergeArr(current.assignments, incoming.assignments),
        submissions: mergeArr(current.submissions, incoming.submissions),
        tests: mergeArr(current.tests, incoming.tests),
        test_results: mergeArr(current.test_results, incoming.test_results),
        marks: mergeArr(current.marks, incoming.marks),
        announcements: mergeArr(current.announcements, incoming.announcements),
        notifications: mergeArr(current.notifications, incoming.notifications),
        doubts: mergeArr(current.doubts, incoming.doubts),
        bookmarks: mergeArr(current.bookmarks, incoming.bookmarks),
        attendance: mergeArr(current.attendance, incoming.attendance),
        question_bank: mergeArr(current.question_bank, incoming.question_bank),
        leave_requests: mergeArr(current.leave_requests, incoming.leave_requests),
        ptm_schedules: mergeArr(current.ptm_schedules, incoming.ptm_schedules),
        admit_card_configs: mergeArr(current.admit_card_configs, incoming.admit_card_configs),
        faculty_memos: mergeArr(current.faculty_memos || [], incoming.faculty_memos || []),
        test_questions: mergeArr(current.test_questions || [], incoming.test_questions || []),
        chat_contacts: mergeArr(current.chat_contacts || [], incoming.chat_contacts || []),
        chat_sessions: mergeArr(current.chat_sessions || [], incoming.chat_sessions || []),
        community_posts: mergeArr(current.community_posts || [], incoming.community_posts || []),
        gallery_photos: mergeArr(current.gallery_photos || [], incoming.gallery_photos || []),
        badge_awards: mergeArr(current.badge_awards || [], incoming.badge_awards || []),
        study_exams: mergeArr(current.study_exams || [], incoming.study_exams || []),
        study_tasks: mergeArr(current.study_tasks || [], incoming.study_tasks || []),
        study_sessions: mergeArr(current.study_sessions || [], incoming.study_sessions || []),
        academic_archives: mergeArr(current.academic_archives || [], incoming.academic_archives || []),
        login_activities: mergeArr(current.login_activities || [], incoming.login_activities || []),
        feedback_reports: mergeArr(current.feedback_reports || [], incoming.feedback_reports || []),
        password_updates: mergeArr(current.password_updates || [], incoming.password_updates || []),
        suspended_academies: Array.from(
          new Set([...(current.suspended_academies || []), ...(incoming.suspended_academies || [])])
        ),
        academy_features: {
          ...(current.academy_features || {}),
          ...(incoming.academy_features || {}),
        },
      };
    }

    saveStorageDB(nextDb);

    if (snapshot.local_extras && typeof snapshot.local_extras === 'object') {
      try {
        if (snapshot.local_extras['academiq_chatbot_contacts_v1']) {
          localStorage.setItem('academiq_chatbot_contacts_v1', snapshot.local_extras['academiq_chatbot_contacts_v1']);
        }
      } catch {
        // ignore
      }
    }

    return {
      success: true,
      mode,
      summary: {
        users: nextDb.users.length,
        teachers: nextDb.teachers.length,
        students: nextDb.students.length,
        tests: nextDb.tests.length,
        marks: nextDb.marks.length,
        attendance: nextDb.attendance.length,
      },
      message:
        mode === 'replace'
          ? 'Platform database restored cleanly to this device.'
          : 'Vault records merged into this device.',
    };
  },

  // PW-Style Peer Student Community Hub (100% Offline & Cross-Class Sync)
  syncCommunityPostsFromServer(posts: CommunityPost[]) {
    if (!Array.isArray(posts)) return;
    const db = getStorageDB();
    const map = new Map<string, CommunityPost>();
    (db.community_posts || []).forEach((p) => p?.id && map.set(p.id, p));
    posts.forEach((p) => p?.id && map.set(p.id, p));
    db.community_posts = Array.from(map.values()).sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );
    saveStorageDB(db);
  },

  getCommunityFeed(params?: { class_name?: string; category?: string; search?: string }) {
    const db = getStorageDB();
    const me = this.getMe();
    const isTeacher = me?.user?.role === 'TEACHER';

    const canonicalCls = (val?: string | null) => {
      const s = normStr(val);
      if (!s) return '';
      const m = s.match(/^(?:class|grade|std|standard)?\s*(\d{1,2})(?:st|nd|rd|th)?$/i);
      return m ? `class ${parseInt(m[1], 10)}` : s;
    };

    let academyId = 'acad-local';
    let academyName = 'Academiq Campus';
    let defaultClass = 'General';

    if (isTeacher && me?.teacher) {
      academyId = me.teacher.academy_id || me.teacher.id;
      academyName = me.teacher.academy_name || me.teacher.institution || 'Academiq Campus';
    } else if (me?.student) {
      const directTeacher = db.teachers.find(
        (t) => t.id === me.student.teacher_id || t.academy_id === me.student.teacher_id
      );
      academyId = directTeacher?.academy_id || me.student.teacher_id || 'acad-local';
      academyName = directTeacher?.academy_name || directTeacher?.institution || me.student.academy_name || 'Academiq Campus';
      defaultClass = me.student.class_name?.trim() || 'General';
    }

    let posts = (db.community_posts || []).filter((p) => p.academy_id === academyId);
    let classList: string[] = [];

    if (!isTeacher) {
      // Strictly auto-detected own class ONLY for students
      classList = [defaultClass];
      posts = posts.filter((p) => canonicalCls(p.class_name) === canonicalCls(defaultClass));
    } else {
      const academyTeachers = new Set<string>([academyId]);
      db.teachers
        .filter((t) => (t.academy_id || t.id) === academyId)
        .forEach((t) => academyTeachers.add(t.id));

      const classSet = new Set<string>(['General', ...Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`)]);
      db.classes.filter((c) => academyTeachers.has(c.teacher_id)).forEach((c) => c.name && classSet.add(c.name));
      db.students.filter((s) => academyTeachers.has(s.teacher_id)).forEach((s) => s.class_name && classSet.add(s.class_name));
      posts.forEach((p) => p.class_name && classSet.add(p.class_name));
      classList = Array.from(classSet);

      if (params?.class_name && params.class_name !== 'all') {
        posts = posts.filter((p) => canonicalCls(p.class_name) === canonicalCls(params.class_name));
      }
    }

    if (params?.category && params.category !== 'all') {
      posts = posts.filter((p) => p.category === params.category);
    }
    if (params?.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      posts = posts.filter(
        (p) =>
          (p.title || '').toLowerCase().includes(q) ||
          (p.content || '').toLowerCase().includes(q) ||
          (p.author_name || '').toLowerCase().includes(q)
      );
    }

    posts = [...posts].sort((a, b) => {
      if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) return a.is_pinned ? -1 : 1;
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });

    return {
      academy_id: academyId,
      academy_name: academyName,
      default_class: defaultClass,
      detected_class: defaultClass,
      classes: classList,
      posts,
    };
  },

  createCommunityPost(payload: any): CommunityPost {
    const db = getStorageDB();
    const me = this.getMe();
    const isTeacher = me?.user?.role === 'TEACHER';

    let academyId = 'acad-local';
    let academyName = 'Academiq Campus';
    let authorId = me?.user?.id || 'usr-local';
    let authorName = me?.user?.name || 'Member';
    let authorPhoto = me?.user?.profile_photo || '';
    let authorClass = '';
    let authorSubject = '';
    let authorRole: 'STUDENT' | 'TEACHER' | 'ADMIN' = isTeacher ? 'TEACHER' : 'STUDENT';

    if (payload?.academy_id) {
      academyId = payload.academy_id;
      const tMatch = db.teachers.find((t) => (t.academy_id || t.id) === academyId);
      academyName = tMatch?.academy_name || tMatch?.institution || 'Academiq Campus';
      authorRole = 'ADMIN';
      authorSubject = 'Platform Owner';
    } else if (isTeacher && me?.teacher) {
      academyId = me.teacher.academy_id || me.teacher.id;
      academyName = me.teacher.academy_name || me.teacher.institution || 'Academiq Campus';
      authorId = me.teacher.id;
      authorName = me.teacher.name || authorName;
      authorPhoto = me.teacher.profile_photo || authorPhoto;
      authorSubject = me.teacher.subject || 'Faculty';
    } else if (me?.student) {
      const directTeacher = db.teachers.find(
        (t) => t.id === me.student.teacher_id || t.academy_id === me.student.teacher_id
      );
      academyId = directTeacher?.academy_id || me.student.teacher_id || 'acad-local';
      academyName = directTeacher?.academy_name || directTeacher?.institution || me.student.academy_name || 'Academiq Campus';
      authorId = me.student.id;
      authorName = me.student.name || authorName;
      authorPhoto = me.student.profile_photo || authorPhoto;
      authorClass = me.student.class_name?.trim() || 'General';
    }

    const resolvedClass =
      authorRole === 'STUDENT'
        ? authorClass || 'General'
        : payload?.class_name?.trim() || 'General';

    const now = new Date().toISOString();
    let sanitizedPoll = null;
    if (payload?.poll?.question && Array.isArray(payload.poll.options)) {
      const cleanOpts = payload.poll.options
        .map((o: any, idx: number) => ({
          id: o?.id || `opt-${Date.now()}-${idx}`,
          text: String(o?.text || '').trim(),
          votes: [],
        }))
        .filter((o: any) => o.text.length > 0);
      if (cleanOpts.length >= 2) {
        sanitizedPoll = {
          question: String(payload.poll.question).trim(),
          options: cleanOpts,
        };
      }
    }

    const post: CommunityPost = {
      id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      academy_id: academyId,
      academy_name: academyName,
      class_name: resolvedClass,
      author_id: authorId,
      author_user_id: me?.user?.id || authorId,
      author_name: authorName,
      author_role: authorRole,
      author_photo: authorPhoto,
      author_class: authorClass,
      author_subject: authorSubject,
      category: payload?.category || 'notes_share',
      title: String(payload?.title || '').trim(),
      content: String(payload?.content || '').trim(),
      attachments: Array.isArray(payload?.attachments) ? payload.attachments : [],
      poll: sanitizedPoll,
      is_pinned: Boolean(payload?.is_pinned),
      is_locked: false,
      is_solved: false,
      helpful_by: [],
      replies: [],
      created_at: now,
      updated_at: now,
    };

    if (!Array.isArray(db.community_posts)) db.community_posts = [];
    db.community_posts.unshift(post);
    saveStorageDB(db);
    return post;
  },

  replyCommunityPost(postId: string, payload: { content?: string; attachments?: any[] }, asAdmin = false): CommunityReply {
    const db = getStorageDB();
    const post = (db.community_posts || []).find((p) => p.id === postId);
    if (!post) throw new Error('Community post not found.');

    const me = this.getMe();
    const isTeacher = me?.user?.role === 'TEACHER';
    if (post.is_locked && !isTeacher && !asAdmin) {
      throw new Error('This thread has been locked by faculty.');
    }

    const reply: CommunityReply = {
      id: `cmr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      post_id: post.id,
      author_id: asAdmin ? me?.user?.id || 'super-admin' : me?.teacher?.id || me?.student?.id || me?.user?.id || 'usr',
      author_user_id: me?.user?.id || 'usr',
      author_name: asAdmin ? me?.user?.name || 'Platform Admin' : me?.teacher?.name || me?.student?.name || me?.user?.name || 'Member',
      author_role: asAdmin ? 'ADMIN' : isTeacher ? 'TEACHER' : 'STUDENT',
      author_photo: me?.teacher?.profile_photo || me?.student?.profile_photo || '',
      author_class: me?.student?.class_name || '',
      author_subject: asAdmin ? 'Platform Owner' : me?.teacher?.subject || '',
      content: String(payload?.content || '').trim(),
      attachments: Array.isArray(payload?.attachments) ? payload.attachments : [],
      created_at: new Date().toISOString(),
    };

    if (!Array.isArray(post.replies)) post.replies = [];
    post.replies.push(reply);
    post.updated_at = reply.created_at;
    saveStorageDB(db);
    return reply;
  },

  toggleCommunityHelpful(postId: string) {
    const db = getStorageDB();
    const post = (db.community_posts || []).find((p) => p.id === postId);
    if (!post) throw new Error('Community post not found.');
    const me = this.getMe();
    const actorId = me?.user?.id || me?.student?.id || me?.teacher?.id || 'usr-local';

    if (!Array.isArray(post.helpful_by)) post.helpful_by = [];
    const idx = post.helpful_by.indexOf(actorId);
    let hasMarked = false;
    if (idx >= 0) {
      post.helpful_by.splice(idx, 1);
    } else {
      post.helpful_by.push(actorId);
      hasMarked = true;
    }
    saveStorageDB(db);
    return { helpful_by: post.helpful_by, count: post.helpful_by.length, hasMarked };
  },

  voteCommunityPoll(postId: string, optionId: string) {
    const db = getStorageDB();
    const post = (db.community_posts || []).find((p) => p.id === postId);
    if (!post || !post.poll) throw new Error('Poll not found.');
    const me = this.getMe();
    const voterId = me?.user?.id || me?.student?.id || me?.teacher?.id || 'usr-local';
    const targetOption = post.poll.options.find((o) => o.id === optionId);
    if (!targetOption) throw new Error('Invalid poll option.');

    post.poll.options.forEach((o) => {
      o.votes = (o.votes || []).filter((id) => id !== voterId);
    });
    targetOption.votes.push(voterId);
    saveStorageDB(db);
    return { poll: post.poll };
  },

  moderateCommunityPost(postId: string, patch: { is_pinned?: boolean; is_locked?: boolean; is_solved?: boolean }) {
    const db = getStorageDB();
    const post = (db.community_posts || []).find((p) => p.id === postId);
    if (!post) throw new Error('Community post not found.');
    if (typeof patch.is_pinned === 'boolean') post.is_pinned = patch.is_pinned;
    if (typeof patch.is_locked === 'boolean') post.is_locked = patch.is_locked;
    if (typeof patch.is_solved === 'boolean') post.is_solved = patch.is_solved;
    post.updated_at = new Date().toISOString();
    saveStorageDB(db);
    return post;
  },

  deleteCommunityPost(postId: string) {
    const db = getStorageDB();
    db.community_posts = (db.community_posts || []).filter((p) => p.id !== postId);
    saveStorageDB(db);
    return { success: true };
  },

  deleteCommunityReply(postId: string, replyId: string) {
    const db = getStorageDB();
    const post = (db.community_posts || []).find((p) => p.id === postId);
    if (post) {
      post.replies = (post.replies || []).filter((r) => r.id !== replyId);
      saveStorageDB(db);
    }
    return { success: true };
  },

  getAdminCommunitiesFeed(params?: { academy_id?: string; class_name?: string; category?: string; search?: string }) {
    const db = getStorageDB();
    const allPosts = Array.isArray(db.community_posts) ? db.community_posts : [];

    const byAcademy = new Map<string, { academy_id: string; academy_name: string; academy_code: string; post_count: number }>();
    db.teachers.forEach((t) => {
      const aid = t.academy_id || t.id;
      if (!byAcademy.has(aid)) {
        byAcademy.set(aid, {
          academy_id: aid,
          academy_name: t.academy_name || t.institution || 'Academiq Campus',
          academy_code: t.academy_code || '',
          post_count: allPosts.filter((p) => p.academy_id === aid).length,
        });
      }
    });

    const classSet = new Set<string>(['General', ...Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`)]);
    db.classes.forEach((c) => c.name && classSet.add(c.name));
    allPosts.forEach((p) => p.class_name && classSet.add(p.class_name));

    let posts = [...allPosts];
    if (params?.academy_id && params.academy_id !== 'all') {
      posts = posts.filter((p) => p.academy_id === params.academy_id);
    }
    if (params?.class_name && params.class_name !== 'all') {
      posts = posts.filter((p) => normStr(p.class_name) === normStr(params.class_name));
    }
    if (params?.category && params.category !== 'all') {
      posts = posts.filter((p) => p.category === params.category);
    }
    if (params?.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      posts = posts.filter(
        (p) =>
          (p.title || '').toLowerCase().includes(q) ||
          (p.content || '').toLowerCase().includes(q) ||
          (p.author_name || '').toLowerCase().includes(q) ||
          (p.academy_name || '').toLowerCase().includes(q)
      );
    }

    posts.sort((a, b) => {
      if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) return a.is_pinned ? -1 : 1;
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });

    return {
      schools: Array.from(byAcademy.values()),
      classes: Array.from(classSet),
      posts,
    };
  },

  // Per-Class School Photo Gallery (100% Offline & Authorized Teacher Upload Controls)
  syncGalleryFromServer(photos: GalleryPhoto[]) {
    if (!Array.isArray(photos)) return;
    const db = getStorageDB();
    const map = new Map<string, GalleryPhoto>();
    (db.gallery_photos || []).forEach((p) => p?.id && map.set(p.id, p));
    photos.forEach((p) => p?.id && map.set(p.id, p));
    db.gallery_photos = Array.from(map.values()).sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );
    saveStorageDB(db);
  },

  setFacultyGalleryPermission(teacherId: string, canUploadGallery: boolean) {
    const db = getStorageDB();
    const me = this.getMe();
    const myTeacher = me?.teacher;
    const academyId = myTeacher?.academy_id || myTeacher?.id || 'acad-local';
    const isAdminOrHead = Boolean(
      myTeacher?.is_owner ||
        myTeacher?.id === academyId ||
        myTeacher?.role_in_academy === 'HEAD_TEACHER'
    );
    if (!isAdminOrHead) {
      throw new Error('Only Head Teacher or Admin can change Gallery upload access.');
    }
    const target = db.teachers.find((t) => t.id === teacherId);
    if (!target) throw new Error('Faculty member not found.');
    target.can_upload_gallery = Boolean(canUploadGallery);
    saveStorageDB(db);
    return {
      success: true,
      id: target.id,
      can_upload_gallery: Boolean(target.can_upload_gallery || target.is_owner || target.role_in_academy === 'HEAD_TEACHER'),
      message: canUploadGallery
        ? `${target.name} can now upload class gallery photos.`
        : `Gallery upload access paused for ${target.name}.`,
    };
  },

  getGalleryFeed(params?: { class_name?: string; category?: string; search?: string }) {
    const db = getStorageDB();
    const me = this.getMe();
    const isTeacher = me?.user?.role === 'TEACHER';

    const canonicalCls = (val?: string | null) => {
      const s = normStr(val);
      if (!s) return '';
      const m = s.match(/^(?:class|grade|std|standard)?\s*(\d{1,2})(?:st|nd|rd|th)?$/i);
      return m ? `class ${parseInt(m[1], 10)}` : s;
    };

    let academyId = 'acad-local';
    let academyName = 'Academiq Campus';
    let detectedClass = 'General';
    let canUpload = false;
    let canManagePermissions = false;

    if (isTeacher && me?.teacher) {
      academyId = me.teacher.academy_id || me.teacher.id;
      academyName = me.teacher.academy_name || me.teacher.institution || 'Academiq Campus';
      canManagePermissions = Boolean(
        me.teacher.is_owner ||
          me.teacher.id === academyId ||
          me.teacher.role_in_academy === 'HEAD_TEACHER'
      );
      canUpload = Boolean(me.teacher.can_upload_gallery || canManagePermissions);
    } else if (me?.student) {
      const directTeacher = db.teachers.find(
        (t) => t.id === me.student.teacher_id || t.academy_id === me.student.teacher_id
      );
      academyId = directTeacher?.academy_id || me.student.teacher_id || 'acad-local';
      academyName = directTeacher?.academy_name || directTeacher?.institution || me.student.academy_name || 'Academiq Campus';
      detectedClass = me.student.class_name?.trim() || 'General';
    }

    let photos = (db.gallery_photos || []).filter((p) => p.academy_id === academyId);
    let classList: string[] = [];

    if (!isTeacher) {
      classList = [detectedClass, 'General'];
      photos = photos.filter(
        (p) => canonicalCls(p.class_name) === canonicalCls(detectedClass) || normStr(p.class_name) === 'general'
      );
      if (params?.class_name && params.class_name !== 'all') {
        photos = photos.filter((p) => canonicalCls(p.class_name) === canonicalCls(params.class_name));
      }
    } else {
      const academyTeachers = new Set<string>([academyId]);
      db.teachers
        .filter((t) => (t.academy_id || t.id) === academyId)
        .forEach((t) => academyTeachers.add(t.id));

      const classSet = new Set<string>(['General', ...Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`)]);
      db.classes.filter((c) => academyTeachers.has(c.teacher_id)).forEach((c) => c.name && classSet.add(c.name));
      db.students.filter((s) => academyTeachers.has(s.teacher_id)).forEach((s) => s.class_name && classSet.add(s.class_name));
      photos.forEach((p) => p.class_name && classSet.add(p.class_name));
      classList = Array.from(classSet);

      if (params?.class_name && params.class_name !== 'all') {
        photos = photos.filter((p) => canonicalCls(p.class_name) === canonicalCls(params.class_name));
      }
    }

    if (params?.category && params.category !== 'all') {
      photos = photos.filter((p) => p.category === params.category);
    }
    if (params?.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      photos = photos.filter(
        (p) =>
          (p.title || '').toLowerCase().includes(q) ||
          (p.caption || '').toLowerCase().includes(q) ||
          (p.uploader_name || '').toLowerCase().includes(q)
      );
    }

    photos = [...photos].sort((a, b) => {
      if (Boolean(a.is_featured) !== Boolean(b.is_featured)) return a.is_featured ? -1 : 1;
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });

    const authorizedTeachers = db.teachers
      .filter(
        (t) =>
          (t.academy_id || t.id) === academyId &&
          Boolean(t.can_upload_gallery || t.is_owner || t.id === academyId || t.role_in_academy === 'HEAD_TEACHER')
      )
      .map((t) => ({ id: t.id, name: t.name, subject: t.subject || 'Faculty' }));

    return {
      academy_id: academyId,
      academy_name: academyName,
      detected_class: detectedClass,
      classes: classList,
      can_upload: canUpload,
      can_manage_permissions: canManagePermissions,
      authorized_teachers: authorizedTeachers,
      photos,
    };
  },

  uploadGalleryPhotos(payload: any, asAdmin = false) {
    const db = getStorageDB();
    const me = this.getMe();
    const isTeacher = me?.user?.role === 'TEACHER';
    if (!isTeacher && !asAdmin) {
      throw new Error('Only authorized teachers can upload gallery photos.');
    }

    let academyId = payload?.academy_id || 'acad-local';
    let academyName = 'Academiq Campus';
    let uploaderId = me?.user?.id || 'super-admin';
    let uploaderName = me?.user?.name || 'Platform Admin';
    let uploaderSubject = asAdmin ? 'Platform Owner' : 'Faculty';
    const uploaderRole: 'TEACHER' | 'ADMIN' = asAdmin ? 'ADMIN' : 'TEACHER';

    if (asAdmin && payload?.academy_id) {
      const tMatch = db.teachers.find((t) => (t.academy_id || t.id) === payload.academy_id);
      academyName = tMatch?.academy_name || tMatch?.institution || 'Academiq Campus';
    } else if (me?.teacher) {
      academyId = me.teacher.academy_id || me.teacher.id;
      academyName = me.teacher.academy_name || me.teacher.institution || 'Academiq Campus';
      uploaderId = me.teacher.id;
      uploaderName = me.teacher.name || 'Faculty';
      uploaderSubject = me.teacher.subject || 'Faculty';
      const canUpload = Boolean(
        me.teacher.can_upload_gallery ||
          me.teacher.is_owner ||
          me.teacher.id === academyId ||
          me.teacher.role_in_academy === 'HEAD_TEACHER'
      );
      if (!canUpload) {
        throw new Error('Only authorized teachers selected by your Head Teacher or Admin can upload gallery photos.');
      }
    }

    const className = payload?.class_name?.trim() || 'General';
    const category = payload?.category || 'classroom';
    const baseTitle = String(payload?.title || '').trim();
    const caption = String(payload?.caption || '').trim();
    const eventDate = payload?.event_date || new Date().toISOString().split('T')[0];
    const items: Array<{ image_url: string; title?: string }> = Array.isArray(payload?.photos)
      ? payload.photos
      : payload?.image_url
      ? [{ image_url: payload.image_url, title: baseTitle }]
      : [];

    if (items.length === 0) throw new Error('Please choose at least one photo.');
    if (!Array.isArray(db.gallery_photos)) db.gallery_photos = [];

    const now = new Date().toISOString();
    const created: GalleryPhoto[] = items.slice(0, 12).map((item, idx) => ({
      id: `gal-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      academy_id: academyId,
      academy_name: academyName,
      class_name: className,
      category,
      title: (item.title || baseTitle || `${className} Photo`).trim(),
      caption,
      image_url: item.image_url,
      event_date: eventDate,
      uploader_id: uploaderId,
      uploader_user_id: me?.user?.id || uploaderId,
      uploader_name: uploaderName,
      uploader_role: uploaderRole,
      uploader_subject: uploaderSubject,
      is_featured: Boolean(payload?.is_featured),
      liked_by: [],
      created_at: now,
    }));

    db.gallery_photos.unshift(...created);
    saveStorageDB(db);
    return { photos: created, count: created.length };
  },

  toggleGalleryLike(photoId: string) {
    const db = getStorageDB();
    const photo = (db.gallery_photos || []).find((p) => p.id === photoId);
    if (!photo) throw new Error('Gallery photo not found.');
    const me = this.getMe();
    const actorId = me?.user?.id || me?.student?.id || me?.teacher?.id || 'usr-local';
    if (!Array.isArray(photo.liked_by)) photo.liked_by = [];
    const idx = photo.liked_by.indexOf(actorId);
    let liked = false;
    if (idx >= 0) {
      photo.liked_by.splice(idx, 1);
    } else {
      photo.liked_by.push(actorId);
      liked = true;
    }
    saveStorageDB(db);
    return { liked_by: photo.liked_by, count: photo.liked_by.length, liked };
  },

  toggleGalleryFeature(photoId: string, isFeatured?: boolean) {
    const db = getStorageDB();
    const photo = (db.gallery_photos || []).find((p) => p.id === photoId);
    if (!photo) throw new Error('Gallery photo not found.');
    photo.is_featured = typeof isFeatured === 'boolean' ? isFeatured : !photo.is_featured;
    saveStorageDB(db);
    return photo;
  },

  deleteGalleryPhoto(photoId: string) {
    const db = getStorageDB();
    db.gallery_photos = (db.gallery_photos || []).filter((p) => p.id !== photoId);
    saveStorageDB(db);
    return { success: true };
  },

  getAdminGalleryFeed(params?: { academy_id?: string; class_name?: string; category?: string; search?: string }) {
    const db = getStorageDB();
    const allPhotos = Array.isArray(db.gallery_photos) ? db.gallery_photos : [];

    const byAcademy = new Map<string, { academy_id: string; academy_name: string; academy_code: string; photo_count: number }>();
    db.teachers.forEach((t) => {
      const aid = t.academy_id || t.id;
      if (!byAcademy.has(aid)) {
        byAcademy.set(aid, {
          academy_id: aid,
          academy_name: t.academy_name || t.institution || 'Academiq Campus',
          academy_code: t.academy_code || '',
          photo_count: allPhotos.filter((p) => p.academy_id === aid).length,
        });
      }
    });

    const classSet = new Set<string>(['General', ...Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`)]);
    db.classes.forEach((c) => c.name && classSet.add(c.name));
    allPhotos.forEach((p) => p.class_name && classSet.add(p.class_name));

    let photos = [...allPhotos];
    if (params?.academy_id && params.academy_id !== 'all') {
      photos = photos.filter((p) => p.academy_id === params.academy_id);
    }
    if (params?.class_name && params.class_name !== 'all') {
      photos = photos.filter((p) => normStr(p.class_name) === normStr(params.class_name));
    }
    if (params?.category && params.category !== 'all') {
      photos = photos.filter((p) => p.category === params.category);
    }
    if (params?.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      photos = photos.filter(
        (p) =>
          (p.title || '').toLowerCase().includes(q) ||
          (p.caption || '').toLowerCase().includes(q) ||
          (p.uploader_name || '').toLowerCase().includes(q) ||
          (p.academy_name || '').toLowerCase().includes(q)
      );
    }

    photos.sort((a, b) => {
      if (Boolean(a.is_featured) !== Boolean(b.is_featured)) return a.is_featured ? -1 : 1;
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });

    return {
      schools: Array.from(byAcademy.values()),
      classes: Array.from(classSet),
      photos,
    };
  },

  syncBadgesFromServer(awards: StudentBadgeAward[]) {
    if (!Array.isArray(awards)) return;
    const db = getStorageDB();
    const map = new Map<string, StudentBadgeAward>();
    (db.badge_awards || []).forEach((b) => map.set(b.id, b));
    awards.forEach((b) => map.set(b.id, b));
    db.badge_awards = Array.from(map.values());
    saveStorageDB(db);
  },

  getLeaderboardData(requestedClass?: string) {
    const db = getStorageDB();
    const me = this.getMe();
    const isTeacher =
      me?.user?.role?.toUpperCase() === 'TEACHER' || me?.user?.role?.toUpperCase() === 'ADMIN';

    let academyId = 'acad-default';
    let academyName = 'Academiq Campus';
    let detectedClass = 'Class 10';
    let currentStudentId = '';
    const academyTeachers = new Set<string>();

    if (isTeacher && me?.teacher) {
      academyId = me.teacher.academy_id || me.teacher.id;
      academyName = me.teacher.academy_name || me.teacher.institution || 'Academiq Campus';
      academyTeachers.add(academyId);
      academyTeachers.add(me.teacher.id);
      db.teachers
        .filter((t) => (t.academy_id || t.id) === academyId)
        .forEach((t) => academyTeachers.add(t.id));
    } else if (me?.student) {
      currentStudentId = me.student.id;
      const teacherRef = db.teachers.find(
        (t) => t.id === me.student!.teacher_id || t.academy_id === me.student!.teacher_id
      );
      academyId = teacherRef?.academy_id || me.student.teacher_id || 'acad-default';
      academyName = me.student.academy_name || teacherRef?.academy_name || 'Academiq Campus';
      detectedClass = me.student.class_name || 'Class 10';
      academyTeachers.add(academyId);
      academyTeachers.add(me.student.teacher_id);
      db.teachers
        .filter((t) => (t.academy_id || t.id) === academyId)
        .forEach((t) => academyTeachers.add(t.id));
    }

    const students = db.students.filter(
      (s) => s.is_active !== false && academyTeachers.has(s.teacher_id)
    );
    const studentIds = new Set(students.map((s) => s.id));
    const attendance = db.attendance.filter((a) => studentIds.has(a.student_id));
    const assignments = db.assignments.filter((a) => academyTeachers.has(a.teacher_id));
    const submissions = (db.submissions || []).filter((s) => studentIds.has(s.student_id));
    const tests = db.tests.filter((t) => academyTeachers.has(t.teacher_id));
    const testResults = db.test_results.filter((r) => studentIds.has(r.student_id));
    const marks = db.marks.filter((m) => studentIds.has(m.student_id));
    const badgeAwards = (db.badge_awards || []).filter((b) => b.academy_id === academyId);

    const classSet = new Set<string>();
    db.classes
      .filter((c) => academyTeachers.has(c.teacher_id))
      .forEach((c) => c.name && classSet.add(c.name));
    students.forEach((s) => s.class_name && classSet.add(s.class_name));
    badgeAwards.forEach((b) => b.class_name && classSet.add(b.class_name));
    const classes = Array.from(classSet).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true })
    );

    const schoolLeaderboard = buildStudentLeaderboardEntries({
      academyId,
      students,
      attendance,
      assignments,
      submissions,
      tests,
      testResults,
      marks,
      badgeAwards,
    });

    const selectedClass = isTeacher
      ? (requestedClass && classes.find((c) => isSameClassName(c, requestedClass))) ||
        requestedClass ||
        classes[0] ||
        'Class 10'
      : detectedClass;

    const classLeaderboard = rankClassEntries(schoolLeaderboard, selectedClass);
    const classBadgeHolders = badgeAwards
      .filter((b) => b.is_current && isSameClassName(b.class_name, selectedClass))
      .sort((a, b) => new Date(b.awarded_at).getTime() - new Date(a.awarded_at).getTime());

    const classBadgeHistory = badgeAwards
      .filter((b) => !b.is_current && isSameClassName(b.class_name, selectedClass))
      .sort(
        (a, b) =>
          new Date(b.replaced_at || b.awarded_at).getTime() -
          new Date(a.replaced_at || a.awarded_at).getTime()
      );

    const schoolBadgeHolders = badgeAwards
      .filter((b) => b.is_current)
      .sort((a, b) => new Date(b.awarded_at).getTime() - new Date(a.awarded_at).getTime());

    return {
      academy_id: academyId,
      academy_name: academyName,
      detected_class: detectedClass,
      current_student_id: currentStudentId,
      can_manage_badges: isTeacher,
      classes,
      selected_class: selectedClass,
      presets: BADGE_PRESETS,
      class_leaderboard: classLeaderboard,
      class_badge_holders: classBadgeHolders,
      class_badge_history: classBadgeHistory,
      school_leaderboard: schoolLeaderboard,
      school_badge_holders: schoolBadgeHolders,
    };
  },

  awardBadge(payload: {
    student_id: string;
    class_name?: string;
    badge_key?: BadgeCategory;
    badge_title?: string;
    reason?: string;
    metric_value?: string;
    replace_previous?: boolean;
  }) {
    const db = getStorageDB();
    const me = this.getMe();
    const isTeacher =
      me?.user?.role?.toUpperCase() === 'TEACHER' || me?.user?.role?.toUpperCase() === 'ADMIN';
    if (!isTeacher || !me?.teacher) {
      throw new Error('Only teachers can award class-wise badges.');
    }

    const academyId = me.teacher.academy_id || me.teacher.id;
    const student = db.students.find(
      (s) => s.id === payload.student_id || s.student_id === payload.student_id
    );
    if (!student) throw new Error('Student not found.');

    const badgeKey: BadgeCategory = payload.badge_key || 'custom';
    const preset = BADGE_PRESETS.find((p) => p.key === badgeKey);
    const badgeTitle = (payload.badge_title || preset?.title || 'Achievement Badge').trim();
    const reason = (payload.reason || preset?.defaultReason || '').trim();
    if (!badgeTitle || !reason) throw new Error('Badge title and reason are required.');

    if (!Array.isArray(db.badge_awards)) db.badge_awards = [];
    const nowIso = new Date().toISOString();
    const targetClass = payload.class_name || student.class_name || 'Class 10';
    const shouldReplace = Boolean(payload.replace_previous) || badgeKey === 'class_topper';

    if (shouldReplace) {
      archivePreviousHoldersIfNeeded(db.badge_awards, {
        academyId,
        className: targetClass,
        badgeKey,
        badgeTitle,
        newStudentId: student.id,
        newStudentName: student.name,
        singletonOnly: true,
        nowIso,
      });
    }

    const award: StudentBadgeAward = {
      id: `bdg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      academy_id: academyId,
      class_name: student.class_name || targetClass,
      batch_name: student.batch_name || student.batch,
      badge_key: badgeKey,
      badge_title: badgeTitle,
      badge_icon: preset?.icon || 'star',
      student_id: student.id,
      student_code: student.student_id,
      student_name: student.name,
      student_photo: student.profile_photo || '',
      reason,
      metric_value: payload.metric_value?.trim() || undefined,
      is_current: true,
      is_auto: false,
      awarded_by_id: me.teacher.id,
      awarded_by_name: me.teacher.name || 'Faculty',
      awarded_at: nowIso,
    };

    db.badge_awards.unshift(award);
    saveStorageDB(db);
    return award;
  },

  syncClassBadges(className?: string) {
    const db = getStorageDB();
    const me = this.getMe();
    const isTeacher =
      me?.user?.role?.toUpperCase() === 'TEACHER' || me?.user?.role?.toUpperCase() === 'ADMIN';
    if (!isTeacher || !me?.teacher) {
      throw new Error('Only teachers can sync class milestone badges.');
    }

    const data = this.getLeaderboardData(className);
    const targetClass = data.selected_class;
    if (!Array.isArray(db.badge_awards)) db.badge_awards = [];
    const result = syncClassMilestoneBadges({
      allAwards: db.badge_awards,
      academyId: data.academy_id,
      className: targetClass,
      classEntries: data.class_leaderboard,
      teacherId: me.teacher.id,
      teacherName: me.teacher.name || 'Faculty',
    });
    saveStorageDB(db);
    return {
      success: true,
      class_name: targetClass,
      newly_awarded_count: result.awardedCount,
      newly_awarded: result.updatedAwards,
    };
  },

  revokeBadge(badgeId: string, hardDelete = false) {
    const db = getStorageDB();
    const me = this.getMe();
    const isTeacher =
      me?.user?.role?.toUpperCase() === 'TEACHER' || me?.user?.role?.toUpperCase() === 'ADMIN';
    if (!isTeacher || !me?.teacher) {
      throw new Error('Only teachers can update or revoke badges.');
    }
    const idx = (db.badge_awards || []).findIndex((b) => b.id === badgeId);
    if (idx < 0) throw new Error('Badge record not found.');
    const target = db.badge_awards![idx];
    if (hardDelete || !target.is_current) {
      db.badge_awards!.splice(idx, 1);
    } else {
      target.is_current = false;
      target.replaced_at = new Date().toISOString();
      target.replaced_by_student_name = `Retired by ${me.teacher.name || 'Teacher'}`;
    }
    saveStorageDB(db);
    return { success: true, archived: !(hardDelete || !target.is_current) };
  },

  getClassmatesDirectory() {
    const db = getStorageDB();
    const me = this.getMe();
    if (!me?.student) {
      throw new Error('Student profile required to view class members.');
    }

    const teacherRef = db.teachers.find(
      (t) => t.id === me.student!.teacher_id || t.academy_id === me.student!.teacher_id
    );
    const academyId = teacherRef?.academy_id || me.student.teacher_id || 'acad-default';
    const academyName = me.student.academy_name || teacherRef?.academy_name || 'Academiq Campus';
    const detectedClass = me.student.class_name || 'Class 10';
    const academyTeachers = new Set<string>([academyId, me.student.teacher_id]);
    db.teachers
      .filter((t) => (t.academy_id || t.id) === academyId)
      .forEach((t) => academyTeachers.add(t.id));

    const students = db.students.filter(
      (s) => s.is_active !== false && academyTeachers.has(s.teacher_id)
    );
    const badgeAwards = (db.badge_awards || []).filter((b) => b.academy_id === academyId);

    const classmates = buildClassmatesDirectory({
      academyId,
      students,
      detectedClass,
      badgeAwards,
    });

    return {
      academy_id: academyId,
      academy_name: academyName,
      detected_class: detectedClass,
      current_student_id: me.student.id,
      classmates,
    };
  },

  // Personal Study Planner & Pomodoro Focus Timer (100% Offline & Synced)
  syncStudyPlannerFromServer(payload: { exams?: StudyExamTarget[]; tasks?: StudyChecklistTask[]; sessions?: StudyFocusSession[] }) {
    const db = getStorageDB();
    const mergeById = <T extends { id: string }>(cur: T[] = [], inc: T[] = []) => {
      const map = new Map<string, T>();
      cur.forEach((item) => item?.id && map.set(item.id, item));
      inc.forEach((item) => item?.id && map.set(item.id, item));
      return Array.from(map.values());
    };
    if (Array.isArray(payload.exams)) db.study_exams = mergeById(db.study_exams, payload.exams);
    if (Array.isArray(payload.tasks)) db.study_tasks = mergeById(db.study_tasks, payload.tasks);
    if (Array.isArray(payload.sessions)) db.study_sessions = mergeById(db.study_sessions, payload.sessions);
    saveStorageDB(db);
  },

  getStudyPlannerData() {
    const db = getStorageDB();
    const me = this.getMe();
    const studentId = me?.student?.id;
    if (!studentId) {
      throw new Error('Student profile required to open Study Planner.');
    }
    return buildStudyPlannerPayload({
      studentId,
      exams: db.study_exams || [],
      tasks: db.study_tasks || [],
      sessions: db.study_sessions || [],
    });
  },

  createStudyExam(payload: { exam_name: string; subject: string; exam_date: string; daily_goal_minutes?: number; notes?: string }) {
    const db = getStorageDB();
    const me = this.getMe();
    const student = me?.student;
    if (!student) throw new Error('Student profile required.');
    const examName = String(payload.exam_name || '').trim();
    const subject = String(payload.subject || '').trim();
    const examDate = String(payload.exam_date || '').trim();
    if (!examName || !subject || !examDate) throw new Error('Exam name, subject, and target exam date are required.');
    if (!Array.isArray(db.study_exams)) db.study_exams = [];

    const created: StudyExamTarget = {
      id: `exm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      student_id: student.id,
      academy_id: student.teacher_id || 'acad-local',
      exam_name: examName,
      subject,
      exam_date: examDate,
      daily_goal_minutes: Math.max(25, Math.min(480, Number(payload.daily_goal_minutes) || 100)),
      notes: payload.notes ? String(payload.notes).trim() : undefined,
      created_at: new Date().toISOString(),
    };
    db.study_exams.push(created);
    saveStorageDB(db);
    return created;
  },

  deleteStudyExam(examId: string) {
    const db = getStorageDB();
    const me = this.getMe();
    db.study_exams = (db.study_exams || []).filter(
      (e) => !(e.id === examId && (!me?.student?.id || e.student_id === me.student.id))
    );
    saveStorageDB(db);
    return { success: true };
  },

  createStudyTask(payload: {
    title: string;
    subject?: string;
    chapter?: string;
    exam_id?: string;
    planned_date?: string;
    priority?: 'high' | 'normal';
    target_pomodoros?: number;
  }) {
    const db = getStorageDB();
    const me = this.getMe();
    const student = me?.student;
    if (!student) throw new Error('Student profile required.');
    const title = String(payload.title || '').trim();
    if (!title) throw new Error('Study task title is required.');
    if (!Array.isArray(db.study_tasks)) db.study_tasks = [];

    const created: StudyChecklistTask = {
      id: `tsk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      student_id: student.id,
      academy_id: student.teacher_id || 'acad-local',
      exam_id: payload.exam_id?.trim() || undefined,
      title,
      subject: payload.subject?.trim() || 'General',
      chapter: payload.chapter?.trim() || undefined,
      planned_date: payload.planned_date?.trim() || getLocalDateKey(),
      priority: payload.priority === 'high' ? 'high' : 'normal',
      target_pomodoros: Math.max(1, Math.min(10, Number(payload.target_pomodoros) || 2)),
      completed_pomodoros: 0,
      completed: false,
      created_at: new Date().toISOString(),
    };
    db.study_tasks.unshift(created);
    saveStorageDB(db);
    return created;
  },

  autoPlanDailyStudyChecklist() {
    const db = getStorageDB();
    const me = this.getMe();
    const student = me?.student;
    if (!student) throw new Error('Student profile required.');
    if (!Array.isArray(db.study_tasks)) db.study_tasks = [];

    const results = db.test_results.filter((r) => r.student_id === student.id);
    const upcomingTests = db.tests.filter(
      (t) => t.is_published && !results.some((r) => r.test_id === t.id)
    );
    const recentMarks = db.marks.filter((m) => m.student_id === student.id);

    const generated = generateSmartDailyStudyPlan({
      studentId: student.id,
      academyId: student.teacher_id || 'acad-local',
      exams: db.study_exams || [],
      existingTasks: db.study_tasks,
      upcomingTests,
      recentMarks,
    });

    const nowIso = new Date().toISOString();
    const created: StudyChecklistTask[] = generated.map((item, idx) => ({
      ...item,
      id: `tsk-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      created_at: nowIso,
    }));
    db.study_tasks.unshift(...created);
    saveStorageDB(db);
    return { created, count: created.length };
  },

  updateStudyTask(taskId: string, patch: { completed?: boolean; title?: string; subject?: string; priority?: 'high' | 'normal' }) {
    const db = getStorageDB();
    const task = (db.study_tasks || []).find((t) => t.id === taskId);
    if (!task) throw new Error('Study task not found.');
    if (typeof patch.completed === 'boolean') {
      task.completed = patch.completed;
      task.completed_at = patch.completed ? new Date().toISOString() : undefined;
    }
    if (typeof patch.title === 'string' && patch.title.trim()) task.title = patch.title.trim();
    if (typeof patch.subject === 'string' && patch.subject.trim()) task.subject = patch.subject.trim();
    if (patch.priority === 'high' || patch.priority === 'normal') task.priority = patch.priority;
    saveStorageDB(db);
    return task;
  },

  deleteStudyTask(taskId: string) {
    const db = getStorageDB();
    db.study_tasks = (db.study_tasks || []).filter((t) => t.id !== taskId);
    saveStorageDB(db);
    return { success: true };
  },

  recordStudyFocusSession(payload: {
    task_id?: string;
    task_title?: string;
    subject?: string;
    mode?: 'focus' | 'short_break' | 'long_break';
    duration_minutes?: number;
    date?: string;
  }) {
    const db = getStorageDB();
    const me = this.getMe();
    const student = me?.student;
    if (!student) throw new Error('Student profile required.');
    if (!Array.isArray(db.study_sessions)) db.study_sessions = [];

    const mode: StudyFocusSession['mode'] =
      payload.mode === 'short_break' || payload.mode === 'long_break' ? payload.mode : 'focus';
    const session: StudyFocusSession = {
      id: `fcs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      student_id: student.id,
      academy_id: student.teacher_id || 'acad-local',
      task_id: payload.task_id?.trim() || undefined,
      task_title: payload.task_title?.trim() || undefined,
      subject: payload.subject?.trim() || 'General Study',
      mode,
      duration_minutes: Math.max(1, Math.min(180, Number(payload.duration_minutes) || 25)),
      date: payload.date?.trim() || getLocalDateKey(),
      completed_at: new Date().toISOString(),
    };
    db.study_sessions.unshift(session);

    if (mode === 'focus' && session.task_id && Array.isArray(db.study_tasks)) {
      const linked = db.study_tasks.find((t) => t.id === session.task_id);
      if (linked) {
        linked.completed_pomodoros = (linked.completed_pomodoros || 0) + 1;
      }
    }
    saveStorageDB(db);

    const planner = buildStudyPlannerPayload({
      studentId: student.id,
      exams: db.study_exams || [],
      tasks: db.study_tasks || [],
      sessions: db.study_sessions,
    });
    return { session, stats: planner.stats };
  },

  // Academic Year Promotion & Archive Engine (Offline + Cross-School Admin Support)
  syncArchivesFromServer(archives: AcademicArchiveBatch[]) {
    if (!Array.isArray(archives)) return;
    const db = getStorageDB();
    const map = new Map<string, AcademicArchiveBatch>();
    (db.academic_archives || []).forEach((a) => a?.id && map.set(a.id, a));
    archives.forEach((a) => a?.id && map.set(a.id, a));
    db.academic_archives = Array.from(map.values()).sort(
      (a, b) => new Date(b.promoted_at).getTime() - new Date(a.promoted_at).getTime()
    );
    saveStorageDB(db);
  },

  getPromotionPreview(targetAcademyId?: string) {
    const db = getStorageDB();
    const me = this.getMe();
    const academyId = targetAcademyId || me?.teacher?.academy_id || me?.teacher?.id || 'acad-local';
    const matchingTeachers = db.teachers.filter((t) => (t.academy_id || t.id) === academyId);
    const academyName =
      matchingTeachers[0]?.academy_name ||
      matchingTeachers[0]?.institution ||
      me?.teacher?.academy_name ||
      'Academiq Campus';

    const schoolTeachers = new Set<string>([academyId, ...matchingTeachers.map((t) => t.id)]);
    if (!targetAcademyId && me?.teacher?.id) schoolTeachers.add(me.teacher.id);

    const schoolStudents = db.students.filter((s) => schoolTeachers.has(s.teacher_id));
    const studentIds = new Set(schoolStudents.map((s) => s.id));
    const preview = buildPromotionPreviewData({
      students: schoolStudents,
      classes: db.classes.filter((c) => schoolTeachers.has(c.teacher_id)),
      marks: db.marks.filter((m) => studentIds.has(m.student_id)),
      attendance: db.attendance.filter((a) => studentIds.has(a.student_id)),
      testResults: db.test_results.filter((r) => studentIds.has(r.student_id)),
      archives: (db.academic_archives || []).filter((a) => a.academy_id === academyId),
    });

    const isHeadOrAdmin = Boolean(
      targetAcademyId ||
        me?.teacher?.is_owner ||
        me?.teacher?.id === academyId ||
        me?.teacher?.role_in_academy === 'HEAD_TEACHER'
    );

    return {
      academy_id: academyId,
      academy_name: academyName,
      can_promote: isHeadOrAdmin,
      ...preview,
    };
  },

  executePromotion(
    payload: {
      from_class: string;
      to_class?: string;
      closing_academic_year?: string;
      next_academic_year?: string;
      archive_and_reset_active?: boolean;
      deactivate_graduated?: boolean;
      decisions?: any[];
    },
    targetAcademyId?: string
  ) {
    const db = getStorageDB();
    const me = this.getMe();
    const academyId = targetAcademyId || me?.teacher?.academy_id || me?.teacher?.id || 'acad-local';
    const matchingTeachers = db.teachers.filter((t) => (t.academy_id || t.id) === academyId);
    const academyName =
      matchingTeachers[0]?.academy_name ||
      matchingTeachers[0]?.institution ||
      me?.teacher?.academy_name ||
      'Academiq Campus';

    const schoolTeachers = new Set<string>([academyId, ...matchingTeachers.map((t) => t.id)]);
    if (!targetAcademyId && me?.teacher?.id) schoolTeachers.add(me.teacher.id);

    if (!Array.isArray(db.academic_archives)) db.academic_archives = [];
    if (!Array.isArray(db.badge_awards)) db.badge_awards = [];

    const closingAcademicYear = payload.closing_academic_year?.trim() || '2025-2026';
    const nextAcademicYear = payload.next_academic_year?.trim() || '2026-2027';

    const result = executeAcademicPromotion({
      academyId,
      academyName,
      promotedById: me?.teacher?.id || me?.user?.id || 'admin',
      promotedByName: me?.teacher?.name || me?.user?.name || 'Head Teacher',
      fromClass: payload.from_class,
      toClass: payload.to_class,
      closingAcademicYear,
      nextAcademicYear,
      archiveAndResetActive: payload.archive_and_reset_active !== false,
      deactivateGraduated: payload.deactivate_graduated !== false,
      decisions: payload.decisions,
      students: db.students,
      classes: db.classes,
      marks: db.marks,
      attendance: db.attendance,
      testResults: db.test_results,
      badgeAwards: db.badge_awards,
      teacherIds: schoolTeachers,
      defaultTeacherId: matchingTeachers[0]?.id || me?.teacher?.id || academyId,
    });

    db.marks = result.remainingMarks;
    db.attendance = result.remainingAttendance;
    db.test_results = result.remainingTestResults;
    db.academic_archives.unshift(result.batch);

    const nowIso = new Date().toISOString();
    for (const item of result.promotedStudentUserIds) {
      db.notifications.unshift({
        id: `notif-promo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        user_id: item.user_id,
        title:
          item.decision === 'promote'
            ? `Promoted to ${item.new_class} (${nextAcademicYear})`
            : `Academic Year Closed (${closingAcademicYear})`,
        message: `Your ${closingAcademicYear} marks and attendance are safely stored in Archive Records.`,
        type: 'announcement',
        reference_id: result.batch.id,
        is_read: false,
        created_at: nowIso,
      });
    }

    saveStorageDB(db);
    return {
      success: true,
      batch: result.batch,
      message: `Promoted ${result.batch.promoted_count} student(s). Previous marks & attendance safely archived.`,
    };
  },

  getAdminArchives(academyId?: string) {
    const db = getStorageDB();
    let archives = Array.isArray(db.academic_archives) ? [...db.academic_archives] : [];
    if (academyId && academyId !== 'all') {
      archives = archives.filter((a) => a.academy_id === academyId);
    }
    archives.sort((a, b) => new Date(b.promoted_at).getTime() - new Date(a.promoted_at).getTime());
    return { archives };
  },

  getStudentOwnArchives() {
    const db = getStorageDB();
    const me = this.getMe();
    const student = me?.student;
    if (!student) return { archives: [] };

    const myArchives: any[] = [];
    for (const batch of db.academic_archives || []) {
      const snap = (batch.student_snapshots || []).find(
        (s) => s.student_doc_id === student.id || s.student_id === student.student_id
      );
      if (snap) {
        myArchives.push({
          archive_batch_id: batch.id,
          academy_name: batch.academy_name,
          closing_academic_year: batch.closing_academic_year,
          next_academic_year: batch.next_academic_year,
          promoted_at: batch.promoted_at,
          promoted_by_name: batch.promoted_by_name,
          snapshot: snap,
        });
      }
    }
    myArchives.sort((a, b) => new Date(b.promoted_at).getTime() - new Date(a.promoted_at).getTime());
    return { archives: myArchives };
  },

  // Account Security & Activity History (Offline Parity)
  getSecurityActivity() {
    const db = getStorageDB();
    const me = this.getMe();
    if (!me?.user) {
      return {
        user_id: '',
        last_login_at: null,
        current_session_id: null,
        session_version: 1,
        history: [],
      };
    }

    const userRec = db.users.find((u) => u.id === me.user.id);
    const history = (db.login_activities || [])
      .filter((entry) => entry.user_id === me.user.id)
      .sort((a, b) => new Date(b.logged_in_at).getTime() - new Date(a.logged_in_at).getTime())
      .slice(0, 30);

    return {
      user_id: me.user.id,
      last_login_at: userRec?.last_login_at || me.last_login_at || history[0]?.logged_in_at || null,
      current_session_id: me.session_id || history[0]?.id || null,
      session_version: userRec?.session_version || me.user.session_version || 1,
      history,
    };
  },

  logoutAllDevices() {
    const db = getStorageDB();
    const me = this.getMe();
    const now = new Date().toISOString();
    let nextVersion = 2;

    if (me?.user?.id) {
      const userRec = db.users.find((u) => u.id === me.user.id);
      if (userRec) {
        userRec.session_version = (userRec.session_version || 1) + 1;
        userRec.updated_at = now;
        nextVersion = userRec.session_version;
      }
      (db.login_activities || []).forEach((entry) => {
        if (entry.user_id === me.user.id && !entry.revoked) {
          entry.revoked = true;
          entry.revoked_at = now;
        }
      });
      saveStorageDB(db);
    }

    try {
      localStorage.removeItem('edupulse_token');
      localStorage.removeItem('edupulse_auth_state');
    } catch {
      // ignore
    }

    return {
      success: true,
      session_version: nextVersion,
      message: 'All active sessions and devices have been signed out securely.',
    };
  },

  // Feedback & Bug Reports (Offline Parity)
  submitFeedback(payload: {
    category: 'bug' | 'feature' | 'ui_theme' | 'general';
    rating?: number;
    subject: string;
    message: string;
    current_view?: string;
  }) {
    if (!payload.subject?.trim() || !payload.message?.trim()) {
      throw new Error('Please provide both a subject and feedback message.');
    }
    const db = getStorageDB();
    const me = this.getMe();
    const dev = getClientDeviceSummary();
    const now = new Date().toISOString();

    const upperRole = String(me?.user?.role || '').toUpperCase();
    const userRole: UserFeedbackItem['user_role'] = !me?.user
      ? 'GUEST'
      : isSuperAdminEmail(me.user.email)
      ? 'ADMIN'
      : upperRole === 'TEACHER'
      ? 'TEACHER'
      : 'STUDENT';

    const item: UserFeedbackItem = {
      id: `fb-local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      user_id: me?.user?.id,
      user_name: me?.teacher?.name || me?.student?.name || me?.user?.name || 'Local User',
      user_email: me?.user?.email || '',
      user_role: userRole,
      academy_id: me?.teacher?.academy_id || me?.teacher?.id || me?.student?.teacher_id,
      academy_name: me?.teacher?.academy_name || me?.teacher?.institution || me?.student?.academy_name || 'Academiq Campus',
      category: payload.category || 'general',
      rating: typeof payload.rating === 'number' && payload.rating >= 1 && payload.rating <= 5 ? payload.rating : undefined,
      subject: payload.subject.trim().slice(0, 140),
      message: payload.message.trim().slice(0, 2000),
      current_view: payload.current_view?.slice(0, 60),
      device_label: dev.device_label,
      status: 'open',
      created_at: now,
      updated_at: now,
    };

    if (!Array.isArray(db.feedback_reports)) db.feedback_reports = [];
    db.feedback_reports.unshift(item);
    saveStorageDB(db);
    return {
      success: true,
      feedback: item,
      message: 'Thank you! Feedback saved locally.',
    };
  },

  getMyFeedback() {
    const db = getStorageDB();
    const me = this.getMe();
    const userId = me?.user?.id;
    const list = (db.feedback_reports || [])
      .filter((f) => (!userId ? false : f.user_id === userId))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return { feedback: list };
  },

  getAdminSecurityActivity() {
    const db = getStorageDB();
    const activities = [...(db.login_activities || [])].sort(
      (a, b) => new Date(b.logged_in_at).getTime() - new Date(a.logged_in_at).getTime()
    );

    const userSummaries = db.users.map((u) => {
      const teacherRec = db.teachers.find((t) => t.user_id === u.id);
      const studentRec = db.students.find((s) => s.user_id === u.id);
      const userLogs = activities.filter((a) => a.user_id === u.id);
      const latest = userLogs[0];
      return {
        user_id: u.id,
        name: teacherRec?.name || studentRec?.name || u.name,
        email: u.email,
        role: isSuperAdminEmail(u.email) ? 'ADMIN' : String(u.role || '').toUpperCase() === 'TEACHER' ? 'TEACHER' : 'STUDENT',
        login_id: teacherRec?.teacher_id || studentRec?.student_id || u.email,
        academy_name: teacherRec?.academy_name || teacherRec?.institution || studentRec?.academy_name || 'Academiq Campus',
        is_active: u.is_active !== false && (studentRec ? studentRec.is_active !== false : true),
        is_super_admin: isSuperAdminEmail(u.email),
        session_version: u.session_version || 1,
        last_login_at: u.last_login_at || latest?.logged_in_at || null,
        last_device_label: latest?.device_label || 'No recorded login yet',
        last_ip_address: latest?.ip_address || 'Local Device',
        total_logins: userLogs.length,
        active_sessions: userLogs.filter((l) => !l.revoked && l.session_version === (u.session_version || 1)).length,
      };
    });

    userSummaries.sort((a, b) => {
      const aTime = a.last_login_at ? new Date(a.last_login_at).getTime() : 0;
      const bTime = b.last_login_at ? new Date(b.last_login_at).getTime() : 0;
      return bTime - aTime;
    });

    return {
      user_summaries: userSummaries,
      history: activities.slice(0, 250),
    };
  },

  adminLogoutAllUser(userId: string) {
    const db = getStorageDB();
    const userRec = db.users.find((u) => u.id === userId);
    if (!userRec) throw new Error('User account not found.');
    const now = new Date().toISOString();
    userRec.session_version = (userRec.session_version || 1) + 1;
    userRec.updated_at = now;
    (db.login_activities || []).forEach((entry) => {
      if (entry.user_id === userId && !entry.revoked) {
        entry.revoked = true;
        entry.revoked_at = now;
      }
    });
    saveStorageDB(db);
    return {
      success: true,
      user_id: userRec.id,
      session_version: userRec.session_version,
      message: `All active sessions for ${userRec.name} have been signed out.`,
    };
  },

  getAdminFeedback() {
    const db = getStorageDB();
    const feedback = [...(db.feedback_reports || [])].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    return {
      feedback,
      counts: {
        total: feedback.length,
        open: feedback.filter((f) => f.status === 'open').length,
        reviewed: feedback.filter((f) => f.status === 'reviewed').length,
        resolved: feedback.filter((f) => f.status === 'resolved').length,
      },
    };
  },

  updateAdminFeedback(id: string, payload: { status?: 'open' | 'reviewed' | 'resolved'; admin_note?: string }) {
    const db = getStorageDB();
    const item = (db.feedback_reports || []).find((f) => f.id === id);
    if (!item) throw new Error('Feedback entry not found.');
    if (payload.status) item.status = payload.status;
    if (payload.admin_note !== undefined) item.admin_note = payload.admin_note.trim().slice(0, 600);
    item.updated_at = new Date().toISOString();
    saveStorageDB(db);
    return { success: true, feedback: item };
  },

  getAdminPasswordUpdates(): { updates: StudentPasswordUpdateLog[]; unread_count: number } {
    const db = getStorageDB();
    const updates = [...(db.password_updates || [])].sort(
      (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    );
    return {
      updates,
      unread_count: updates.filter((u) => !u.seen_by_admin).length,
    };
  },

  markAdminPasswordUpdatesSeen(id?: string): { success: boolean; unread_count: number } {
    const db = getStorageDB();
    const me = this.getMe();
    const userId = me?.user?.id;
    if (!Array.isArray(db.password_updates)) db.password_updates = [];
    db.password_updates.forEach((item) => {
      if (!id || item.id === id) {
        item.seen_by_admin = true;
      }
    });
    (db.notifications || []).forEach((n) => {
      if (
        n.type === 'security' &&
        (!id || n.reference_id === id) &&
        (n.user_id === userId || n.user_id === 'super-admin')
      ) {
        n.is_read = true;
      }
    });
    saveStorageDB(db);
    return {
      success: true,
      unread_count: db.password_updates.filter((u) => !u.seen_by_admin).length,
    };
  },
};
