import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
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
  TestQuestion,
  TestResult,
  AcademicMarkEntry,
  Announcement,
  NotificationItem,
  FacultyMemo,
  Doubt,
  QuestionBankItem,
  LeaveRequest,
  PtmSchedule,
  AdmitCardConfig,
} from '../src/types';
import { SchoolFeatureKey } from '../src/utils/featureFlags';

interface DatabaseSchema {
  users: User[];
  teachers: TeacherProfile[];
  students: StudentProfile[];
  classes: ClassGroup[];
  attendance: AttendanceRecord[];
  materials: StudyMaterial[];
  assignments: Assignment[];
  assignment_submissions: AssignmentSubmission[];
  tests: Test[];
  test_questions: TestQuestion[];
  test_results: TestResult[];
  marks: AcademicMarkEntry[];
  announcements: Announcement[];
  notifications: NotificationItem[];
  faculty_memos: FacultyMemo[];
  doubts: Doubt[];
  bookmarks: { id: string; student_id: string; material_id: string; created_at: string }[];
  chat_contacts: {
    id: string;
    name: string;
    email?: string;
    phone?: string;
    status?: string;
    role?: string;
    academy_id?: string;
    academy_name?: string;
    user_id?: string;
    created_at: string;
  }[];
  chat_sessions: {
    id: string;
    visitor_name: string;
    visitor_email?: string;
    visitor_phone?: string;
    visitor_status?: string;
    user_id?: string;
    user_role?: string;
    academy_id?: string;
    academy_name?: string;
    opened_at: string;
    last_activity_at: string;
    info_submitted: boolean;
    reviewed?: boolean;
    messages: {
      id: string;
      role: 'user' | 'assistant';
      text: string;
      timestamp: string;
    }[];
  }[];
  suspended_academies: string[];
  academy_features: Record<string, SchoolFeatureKey[]>;
  question_bank: QuestionBankItem[];
  leave_requests: LeaveRequest[];
  ptm_schedules: PtmSchedule[];
  admit_card_configs: AdmitCardConfig[];
}

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

// In-memory cache
let db: DatabaseSchema = {
  users: [],
  teachers: [],
  students: [],
  classes: [],
  attendance: [],
  materials: [],
  assignments: [],
  assignment_submissions: [],
  tests: [],
  test_questions: [],
  test_results: [],
  marks: [],
  announcements: [],
  notifications: [],
  faculty_memos: [],
  doubts: [],
  bookmarks: [],
  chat_contacts: [],
  chat_sessions: [],
  suspended_academies: [],
  academy_features: {},
  question_bank: [],
  leave_requests: [],
  ptm_schedules: [],
  admit_card_configs: [],
};

// Ensure data folder exists
function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

// Save database to disk atomically
export function saveDB() {
  try {
    ensureDataDir();
    const tempFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tempFile, DB_FILE);
  } catch (err) {
    console.error('Failed to save database to disk:', err);
  }
}

// Initialize clean empty database
function seedInitialData() {
  db = {
    users: [],
    teachers: [],
    students: [],
    classes: [],
    attendance: [],
    materials: [],
    assignments: [],
    assignment_submissions: [],
    tests: [],
    test_questions: [],
    test_results: [],
    marks: [],
    announcements: [],
    notifications: [],
    faculty_memos: [],
    doubts: [],
    bookmarks: [],
    chat_contacts: [],
    chat_sessions: [],
    suspended_academies: [],
    academy_features: {},
    question_bank: [],
    leave_requests: [],
    ptm_schedules: [],
    admit_card_configs: [],
  };

  saveDB();
  console.log('Database initialized with clean schema.');
}

// Load DB from file or seed
export function initDB() {
  ensureDataDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const data = fs.readFileSync(DB_FILE, 'utf-8');
      db = JSON.parse(data);
      if (!Array.isArray(db.doubts)) db.doubts = [];
      if (!Array.isArray(db.notifications)) db.notifications = [];
      if (!Array.isArray(db.announcements)) db.announcements = [];
      if (!Array.isArray(db.materials)) db.materials = [];
      if (!Array.isArray(db.bookmarks)) db.bookmarks = [];
      if (!Array.isArray(db.faculty_memos)) db.faculty_memos = [];
      if (!Array.isArray(db.chat_contacts)) db.chat_contacts = [];
      if (!Array.isArray(db.chat_sessions)) db.chat_sessions = [];
      if (!Array.isArray(db.suspended_academies)) db.suspended_academies = [];
      if (!db.academy_features || typeof db.academy_features !== 'object') db.academy_features = {};
      if (!Array.isArray(db.question_bank)) db.question_bank = [];
      if (!Array.isArray(db.leave_requests)) db.leave_requests = [];
      if (!Array.isArray(db.ptm_schedules)) db.ptm_schedules = [];
      if (!Array.isArray(db.admit_card_configs)) db.admit_card_configs = [];
      console.log('Database successfully loaded from file.');
    } catch (err) {
      console.error('Failed to parse database file. Re-seeding...', err);
      seedInitialData();
    }
  } else {
    seedInitialData();
  }
}

// Export database accessors
export function getDB(): DatabaseSchema {
  return db;
}
