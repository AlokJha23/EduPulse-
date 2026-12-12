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
  CommunityPost,
  GalleryPhoto,
  StudentBadgeAward,
  StudyExamTarget,
  StudyChecklistTask,
  StudyFocusSession,
  AcademicArchiveBatch,
  LoginActivityEntry,
  UserFeedbackItem,
  StudentPasswordUpdateLog,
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
  community_posts: CommunityPost[];
  gallery_photos: GalleryPhoto[];
  badge_awards: StudentBadgeAward[];
  study_exams: StudyExamTarget[];
  study_tasks: StudyChecklistTask[];
  study_sessions: StudyFocusSession[];
  academic_archives: AcademicArchiveBatch[];
  login_activities: LoginActivityEntry[];
  feedback_reports: UserFeedbackItem[];
  password_updates: StudentPasswordUpdateLog[];
}

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const DB_BACKUP_FILE = path.join(DATA_DIR, 'db.backup.json');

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
  community_posts: [],
  gallery_photos: [],
  badge_awards: [],
  study_exams: [],
  study_tasks: [],
  study_sessions: [],
  academic_archives: [],
  login_activities: [],
  feedback_reports: [],
  password_updates: [],
};

// Ensure data folder exists safely
function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch (err) {
    console.warn('Data directory notice:', err);
  }
}

// Save database to disk atomically with backup mirror
export function saveDB() {
  try {
    ensureDataDir();
    const serialized = JSON.stringify(db, null, 2);
    const tempFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tempFile, serialized, 'utf-8');
    fs.renameSync(tempFile, DB_FILE);

    const backupTemp = `${DB_BACKUP_FILE}.tmp`;
    fs.writeFileSync(backupTemp, serialized, 'utf-8');
    fs.renameSync(backupTemp, DB_BACKUP_FILE);
  } catch (err) {
    console.error('Failed to save database to disk:', err);
  }
}

function hydrateSchema(parsed: any): DatabaseSchema {
  return {
    users: Array.isArray(parsed?.users) ? parsed.users : [],
    teachers: Array.isArray(parsed?.teachers) ? parsed.teachers : [],
    students: Array.isArray(parsed?.students) ? parsed.students : [],
    classes: Array.isArray(parsed?.classes) ? parsed.classes : [],
    attendance: Array.isArray(parsed?.attendance) ? parsed.attendance : [],
    materials: Array.isArray(parsed?.materials) ? parsed.materials : [],
    assignments: Array.isArray(parsed?.assignments) ? parsed.assignments : [],
    assignment_submissions: Array.isArray(parsed?.assignment_submissions) ? parsed.assignment_submissions : [],
    tests: Array.isArray(parsed?.tests) ? parsed.tests : [],
    test_questions: Array.isArray(parsed?.test_questions) ? parsed.test_questions : [],
    test_results: Array.isArray(parsed?.test_results) ? parsed.test_results : [],
    marks: Array.isArray(parsed?.marks) ? parsed.marks : [],
    announcements: Array.isArray(parsed?.announcements) ? parsed.announcements : [],
    notifications: Array.isArray(parsed?.notifications) ? parsed.notifications : [],
    faculty_memos: Array.isArray(parsed?.faculty_memos) ? parsed.faculty_memos : [],
    doubts: Array.isArray(parsed?.doubts) ? parsed.doubts : [],
    bookmarks: Array.isArray(parsed?.bookmarks) ? parsed.bookmarks : [],
    chat_contacts: Array.isArray(parsed?.chat_contacts) ? parsed.chat_contacts : [],
    chat_sessions: Array.isArray(parsed?.chat_sessions) ? parsed.chat_sessions : [],
    suspended_academies: Array.isArray(parsed?.suspended_academies) ? parsed.suspended_academies : [],
    academy_features:
      parsed?.academy_features && typeof parsed.academy_features === 'object' ? parsed.academy_features : {},
    question_bank: Array.isArray(parsed?.question_bank) ? parsed.question_bank : [],
    leave_requests: Array.isArray(parsed?.leave_requests) ? parsed.leave_requests : [],
    ptm_schedules: Array.isArray(parsed?.ptm_schedules) ? parsed.ptm_schedules : [],
    admit_card_configs: Array.isArray(parsed?.admit_card_configs) ? parsed.admit_card_configs : [],
    community_posts: Array.isArray(parsed?.community_posts) ? parsed.community_posts : [],
    gallery_photos: Array.isArray(parsed?.gallery_photos) ? parsed.gallery_photos : [],
    badge_awards: Array.isArray(parsed?.badge_awards) ? parsed.badge_awards : [],
    study_exams: Array.isArray(parsed?.study_exams) ? parsed.study_exams : [],
    study_tasks: Array.isArray(parsed?.study_tasks) ? parsed.study_tasks : [],
    study_sessions: Array.isArray(parsed?.study_sessions) ? parsed.study_sessions : [],
    academic_archives: Array.isArray(parsed?.academic_archives) ? parsed.academic_archives : [],
    login_activities: Array.isArray(parsed?.login_activities) ? parsed.login_activities : [],
    feedback_reports: Array.isArray(parsed?.feedback_reports) ? parsed.feedback_reports : [],
    password_updates: Array.isArray(parsed?.password_updates) ? parsed.password_updates : [],
  };
}

// Initialize clean empty database
function seedInitialData() {
  db = hydrateSchema({});
  saveDB();
  console.log('Database initialized with clean schema.');
}

// Load DB from file or recover from backup before initializing empty
export function initDB() {
  ensureDataDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const data = fs.readFileSync(DB_FILE, 'utf-8');
      db = hydrateSchema(JSON.parse(data));
      console.log('Database successfully loaded from file.');
      return;
    } catch (err) {
      console.error('Failed to parse primary database file. Checking backup...', err);
    }
  }

  if (fs.existsSync(DB_BACKUP_FILE)) {
    try {
      const backupData = fs.readFileSync(DB_BACKUP_FILE, 'utf-8');
      db = hydrateSchema(JSON.parse(backupData));
      saveDB();
      console.log('Database recovered cleanly from backup file.');
      return;
    } catch (backupErr) {
      console.error('Backup database recovery failed. Initializing clean schema...', backupErr);
    }
  }

  seedInitialData();
}

// Export database accessors
export function getDB(): DatabaseSchema {
  return db;
}

export function replaceDB(nextRaw: any): DatabaseSchema {
  db = hydrateSchema(nextRaw);
  saveDB();
  return db;
}

export { hydrateSchema };

