import { SchoolFeatureKey } from './utils/featureFlags';

export type Role = 'TEACHER' | 'STUDENT' | 'ADMIN' | 'teacher' | 'student' | 'admin';

export interface User {
  id: string;
  role: Role;
  name: string;
  email: string;
  phone?: string;
  password_hash?: string;
  profile_photo?: string;
  must_change_password?: boolean;
  force_password_change?: boolean;
  is_active: boolean;
  session_version?: number;
  last_login_at?: string;
  created_at: string;
  updated_at?: string;
}

export interface TeacherProfile {
  id: string;
  user_id: string;
  teacher_id: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  institution: string;
  classes_taught: string[];
  bio?: string;
  profile_photo?: string;
  // Collaborative Academy & Staff features
  academy_id?: string;
  academy_name?: string;
  academy_code?: string;
  academy_logo?: string;
  school_profile?: SchoolProfileDetails;
  role_in_academy?: 'HEAD_TEACHER' | 'CO_TEACHER' | 'FACULTY';
  active_workspace_mode?: 'academy' | 'personal';
  assigned_subjects?: string[];
  assigned_classes?: string[];
  is_owner?: boolean;
  can_upload_gallery?: boolean;
  joined_at?: string;
  invited_by?: string;
}

export type StudentVisibleSchoolField =
  | 'institute_type'
  | 'board'
  | 'tagline'
  | 'timings'
  | 'contact_phone'
  | 'contact_email'
  | 'address'
  | 'website'
  | 'established_year'
  | 'about';

export interface SchoolProfileDetails {
  academy_id?: string;
  academy_name: string;
  academy_code?: string;
  academy_logo?: string;
  institute_type?: string;
  board?: string;
  principal_name?: string;
  vice_principal_name?: string;
  tagline?: string;
  affiliation_number?: string;
  established_year?: string;
  timings?: string;
  contact_phone?: string;
  contact_email?: string;
  website?: string;
  address?: string;
  city_state?: string;
  about?: string;
  student_visible_fields?: StudentVisibleSchoolField[];
  branding_accent_color?: string;
  principal_signature_png?: string;
  official_stamp_png?: string;
  watermark_text?: string;
  stamp_label?: string;
  updated_at?: string;
}

export interface FacultyMemo {
  id: string;
  academy_id: string;
  author_teacher_id: string;
  author_name: string;
  author_subject?: string;
  author_role: string;
  title: string;
  content: string;
  priority: 'normal' | 'urgent' | 'important';
  target_class?: string;
  created_at: string;
}

export interface AcademyWorkspace {
  id: string;
  name: string;
  code: string;
  logo?: string;
  academy_logo?: string;
  owner_name: string;
  owner_email: string;
  is_owner: boolean;
  role_in_academy: 'HEAD_TEACHER' | 'CO_TEACHER' | 'FACULTY';
  active_workspace_mode: 'academy' | 'personal';
  total_faculty: number;
  total_students: number;
  total_classes: number;
}

export interface StudentProfile {
  id: string;
  user_id: string;
  teacher_id: string;
  student_id: string;
  roll_number: string;
  name: string;
  email: string;
  phone?: string;
  class_name: string;
  section: string;
  batch?: string;
  batch_name?: string;
  parent_name: string;
  parent_phone: string;
  dob?: string;
  address?: string;
  emergency_contact?: string;
  blood_group?: string;
  bio?: string;
  profile_photo?: string;
  is_active: boolean;
  created_at: string;
  student_updated_password?: string;
  password_updated_at?: string;
  academy_name?: string;
  academy_code?: string;
  academy_logo?: string;
}

export interface ClassGroup {
  id: string;
  teacher_id: string;
  name: string; // e.g. "Class 10"
  section?: string;
  sections?: string[];
  subject?: string;
  subjects?: string[];
  batch?: string;
  batches?: string[];
  academic_year: string;
  description?: string;
  student_count?: number;
}

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'leave';

export interface AttendanceRecord {
  id: string;
  student_id: string;
  student_name?: string;
  roll_number?: string;
  teacher_id: string;
  class_name: string;
  section: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  remarks?: string;
  created_at: string;
}

export type MaterialType =
  | 'notes'
  | 'pdf'
  | 'formula_sheet'
  | 'sample_paper'
  | 'slides'
  | 'image'
  | 'doc'
  | 'link'
  | 'video'
  | 'text'
  | 'revision'
  | 'worksheet';

export type MaterialVisibility = 'all' | 'class' | 'batch' | 'selected';

export interface MaterialAttachment {
  name: string;
  url: string;
  type: 'image' | 'pdf' | 'video' | 'doc' | 'slides' | 'link' | 'other';
  size?: string;
  dataUrl?: string;
}

export interface StudyMaterial {
  id: string;
  teacher_id: string;
  teacher_name?: string;
  author_teacher_id?: string;
  author_teacher_name?: string;
  author_subject?: string;
  author_role?: string;
  title: string;
  description?: string;
  subject: string;
  class_name: string;
  chapter: string;
  topic?: string;
  material_type: string;
  file_url?: string;
  file_name?: string;
  file_size?: string;
  content_text?: string;
  attachments?: MaterialAttachment[];
  preview_images?: string[];
  external_url?: string;
  visibility?: MaterialVisibility;
  target_batch?: string;
  target_student_ids?: string[];
  allow_download: boolean;
  bookmarks_count?: number;
  is_bookmarked?: boolean;
  created_at: string;
}

export interface Assignment {
  id: string;
  teacher_id: string;
  teacher_name?: string;
  author_teacher_id?: string;
  author_teacher_name?: string;
  author_subject?: string;
  author_role?: string;
  title: string;
  description?: string;
  instructions?: string;
  subject: string;
  chapter?: string;
  class_name: string;
  section?: string;
  batch?: string;
  due_date: string; // ISO string or YYYY-MM-DD
  max_marks: number;
  attachments?: { name: string; url: string; size?: string }[];
  target_student_ids?: string[];
  submissions_count?: number;
  total_students?: number;
  created_at: string;
  my_submission?: {
    id: string;
    submitted_at: string;
    content_text?: string;
    file_url?: string;
    file_name?: string;
    status: 'submitted' | 'graded' | 'returned' | 'late';
    marks_obtained?: number;
    marks?: number;
    feedback?: string;
  };
}

export interface AssignmentSubmission {
  id: string;
  assignment_id: string;
  student_id: string;
  student_name?: string;
  student_roll?: string;
  teacher_id: string;
  content_text?: string;
  file_url?: string;
  file_name?: string;
  submitted_at: string;
  marks_obtained?: number;
  marks?: number;
  feedback?: string;
  status: 'submitted' | 'graded' | 'returned' | 'late';
  graded_at?: string;
}

export interface TestQuestion {
  id?: string;
  test_id?: string;
  section?: string; // e.g. "Physics", "Chemistry", "Mathematics" or "Section A", "Section B"
  question_text: string;
  question_type: 'mcq' | 'numerical' | 'written' | string;
  image_url?: string;
  diagram_url?: string;
  option_a?: string;
  option_b?: string;
  option_c?: string;
  option_d?: string;
  option_a_image?: string;
  option_b_image?: string;
  option_c_image?: string;
  option_d_image?: string;
  correct_option?: 'A' | 'B' | 'C' | 'D' | string;
  options?: string[];
  correct_answer?: string;
  marks: number;
  positive_marks?: number; // e.g. +4
  negative_marks?: number; // e.g. -1
  explanation?: string;
  solution_image?: string;
}

export interface Test {
  id: string;
  teacher_id: string;
  teacher_name?: string;
  author_teacher_id?: string;
  author_teacher_name?: string;
  author_subject?: string;
  author_role?: string;
  title: string;
  subject: string;
  test_type?: 'mcq' | 'written' | 'cbt';
  class_name: string;
  section?: string;
  sections?: string[]; // e.g. ["Physics", "Chemistry", "Mathematics"]
  chapter?: string;
  batch?: string;
  duration_minutes: number;
  total_marks?: number;
  max_marks?: number;
  instructions?: string;
  questions?: TestQuestion[];
  is_published: boolean;
  start_date?: string;
  due_date?: string;
  submissions_count?: number;
  total_students?: number;
  created_at: string;
  my_result?: TestResult;
}

export interface TestResult {
  id: string;
  test_id: string;
  test_title?: string;
  student_id: string;
  student_name?: string;
  student_roll?: string;
  teacher_id: string;
  score_obtained?: number;
  total_marks?: number;
  marks_obtained?: number;
  max_marks?: number;
  percentage: number;
  passed?: boolean;
  grade?: string;
  rank?: number;
  percentile?: number;
  total_attempted?: number;
  correct_count?: number;
  incorrect_count?: number;
  unattempted_count?: number;
  accuracy?: number;
  time_spent_seconds?: number;
  section_scores?: Record<string, { score: number; max: number; correct: number; total: number }>;
  student_answers?: any;
  status?: 'submitted' | 'graded';
  remarks?: string;
  completed_at?: string;
  attempted_at?: string;
}

export interface AcademicMarkEntry {
  id: string;
  student_id: string;
  student_name?: string;
  student_roll?: string;
  teacher_id: string;
  class_name?: string;
  subject: string;
  exam_name: string;
  max_marks: number;
  marks_obtained?: number;
  obtained_marks?: number;
  percentage: number;
  grade: string;
  remarks?: string;
  exam_date?: string;
  created_at: string;
}

export interface AnnouncementAttachment {
  name: string;
  url: string;
  type: 'video' | 'image' | 'pdf' | 'document' | 'other';
  size?: string;
  dataUrl?: string;
}

export interface Announcement {
  id: string;
  teacher_id: string;
  teacher_name?: string;
  title: string;
  message: string;
  priority: 'normal' | 'important' | 'urgent';
  video_url?: string;
  video_title?: string;
  attachments?: AnnouncementAttachment[];
  images?: string[];
  target_type: 'all' | 'class' | 'batch' | 'students' | string;
  target_value?: string;
  target_class?: string;
  target_batch?: string;
  target_student_ids?: string[];
  created_at: string;
}

export interface DoubtAttachment {
  name: string;
  url: string;
  type: 'image' | 'pdf' | 'document' | 'other';
  size?: string;
  dataUrl?: string;
}

export interface DoubtReply {
  id: string;
  doubt_id: string;
  author_id: string;
  author_name: string;
  author_role: 'TEACHER' | 'STUDENT' | 'teacher' | 'student';
  author_photo?: string;
  content: string;
  attachments?: DoubtAttachment[];
  is_solution?: boolean;
  created_at: string;
}

export interface Doubt {
  id: string;
  student_id: string;
  student_name: string;
  student_roll?: string;
  student_class?: string;
  student_section?: string;
  student_photo?: string;
  subject: string;
  chapter?: string;
  topic?: string;
  title: string;
  description: string;
  attachments?: DoubtAttachment[];
  status: 'open' | 'in_progress' | 'resolved';
  priority?: 'normal' | 'urgent';
  upvotes?: number;
  upvoted_by?: string[];
  replies?: DoubtReply[];
  created_at: string;
  updated_at?: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: 'assignment' | 'material' | 'test' | 'announcement' | 'marks' | 'attendance' | 'doubt' | 'security';
  reference_id?: string;
  is_read: boolean;
  created_at: string;
}

export interface AuthResponse {
  token: string;
  user: User;
  teacher?: TeacherProfile;
  student?: StudentProfile;
  must_change_password?: boolean;
  enabled_features?: SchoolFeatureKey[];
  session_id?: string;
  last_login_at?: string;
}

export interface QuestionBankItem {
  id: string;
  teacher_id: string;
  academy_id: string;
  subject: string;
  class_name: string;
  chapter: string;
  topic?: string;
  difficulty: 'easy' | 'medium' | 'hard';
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: 'A' | 'B' | 'C' | 'D';
  marks?: number;
  positive_marks?: number;
  negative_marks: number;
  explanation?: string;
  source?: 'manual' | 'ai';
  created_by_name?: string;
  created_at: string;
}

export interface LeaveRequest {
  id: string;
  academy_id: string;
  student_id: string;
  student_code?: string;
  student_name: string;
  class_name: string;
  section: string;
  roll_number?: string;
  leave_type: 'sick' | 'family' | 'academic' | 'other' | 'Medical' | 'Family' | 'Personal' | 'Academic';
  from_date: string;
  to_date: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  teacher_remarks?: string;
  reviewed_by?: string;
  reviewed_at?: string;
  created_at: string;
}

export interface PtmSchedule {
  id: string;
  academy_id: string;
  teacher_id: string;
  teacher_name: string;
  title: string;
  class_name?: string;
  section?: string;
  student_id?: string;
  student_name?: string;
  target_student_id?: string;
  target_student_name?: string;
  meeting_date?: string;
  date?: string;
  time_slot: string;
  mode: 'online' | 'offline' | 'In-Person' | 'Online Video';
  meeting_link?: string;
  location?: string;
  location_or_link?: string;
  notes?: string;
  agenda?: string;
  created_at: string;
}

export interface AdmitCardScheduleRow {
  subject: string;
  date: string;
  time: string;
  room?: string;
}

export interface AdmitCardConfig {
  id: string;
  academy_id: string;
  class_name: string;
  exam_name: string;
  exam_center?: string;
  center_name?: string;
  reporting_time: string;
  instructions: string;
  schedule: AdmitCardScheduleRow[];
  created_by?: string;
  updated_at: string;
}

export interface StudentCredentialsPayload {
  student_id: string;
  temporary_password?: string;
  name: string;
  roll_number: string;
  class_name: string;
  section: string;
}

export interface DashboardStats {
  total_students: number;
  present_today: number;
  absent_today: number;
  late_today: number;
  pending_assignments: number;
  upcoming_tests: number;
  recent_submissions: number;
  average_class_performance: number;
  total_materials: number;
  total_classes: number;
}

export type CommunityCategory =
  | 'notes_share'
  | 'doubt_help'
  | 'school_talk'
  | 'homework'
  | 'exam_prep';

export type CommunityAttachmentType =
  | 'image'
  | 'pdf'
  | 'doc'
  | 'slides'
  | 'spreadsheet'
  | 'audio'
  | 'text'
  | 'link'
  | 'other';

export interface CommunityAttachment {
  id: string;
  type: CommunityAttachmentType;
  name: string;
  mime_type?: string;
  size?: string;
  size_bytes?: number;
  url?: string;
  dataUrl?: string;
}

export interface CommunityPollOption {
  id: string;
  text: string;
  votes: string[];
}

export interface CommunityPoll {
  question: string;
  options: CommunityPollOption[];
}

export interface CommunityReply {
  id: string;
  post_id: string;
  author_id: string;
  author_user_id: string;
  author_name: string;
  author_role: 'STUDENT' | 'TEACHER' | 'ADMIN';
  author_photo?: string;
  author_class?: string;
  author_subject?: string;
  content: string;
  attachments?: CommunityAttachment[];
  created_at: string;
}

export interface CommunityPost {
  id: string;
  academy_id: string;
  academy_name: string;
  class_name: string;
  author_id: string;
  author_user_id: string;
  author_name: string;
  author_role: 'STUDENT' | 'TEACHER' | 'ADMIN';
  author_photo?: string;
  author_class?: string;
  author_subject?: string;
  category: CommunityCategory;
  title: string;
  content: string;
  attachments: CommunityAttachment[];
  poll?: CommunityPoll | null;
  is_pinned?: boolean;
  is_locked?: boolean;
  is_solved?: boolean;
  helpful_by: string[];
  replies: CommunityReply[];
  created_at: string;
  updated_at: string;
}

export type GalleryAlbumCategory =
  | 'classroom'
  | 'events'
  | 'sports'
  | 'science'
  | 'excursion'
  | 'achievements';

export interface GalleryPhoto {
  id: string;
  academy_id: string;
  academy_name: string;
  class_name: string;
  title: string;
  caption?: string;
  category: GalleryAlbumCategory;
  event_date: string;
  image_url: string;
  uploader_id: string;
  uploader_user_id: string;
  uploader_name: string;
  uploader_role?: 'TEACHER' | 'ADMIN';
  uploader_subject?: string;
  is_featured?: boolean;
  liked_by: string[];
  created_at: string;
}

export type BadgeCategory =
  | 'attendance_90'
  | 'timely_homework'
  | 'test_accuracy'
  | 'class_topper'
  | 'daily_streak'
  | 'custom';

export interface StudentBadgeAward {
  id: string;
  academy_id: string;
  class_name: string;
  batch_name?: string;
  badge_key: BadgeCategory;
  badge_title: string;
  badge_icon?: 'crown' | 'calendar' | 'check' | 'target' | 'flame' | 'star' | 'trophy';
  student_id: string;
  student_code?: string;
  student_name: string;
  student_photo?: string;
  reason: string;
  metric_value?: string;
  is_current: boolean;
  is_auto?: boolean;
  awarded_by_id: string;
  awarded_by_name: string;
  awarded_at: string;
  replaced_at?: string;
  replaced_by_student_id?: string;
  replaced_by_student_name?: string;
}

export interface StudentLeaderboardEntry {
  student_id: string;
  student_code: string;
  name: string;
  profile_photo?: string;
  class_name: string;
  section: string;
  batch_name?: string;
  attendance_pct: number;
  attendance_present: number;
  attendance_total: number;
  timely_homework_pct: number;
  timely_homework_count: number;
  total_homework_count: number;
  test_accuracy_pct: number;
  tests_taken: number;
  streak_days: number;
  points: number;
  rank: number;
  badges: StudentBadgeAward[];
  eligible_milestones: BadgeCategory[];
}

export interface ClassmateMember {
  id: string;
  student_id: string;
  name: string;
  profile_photo?: string;
  class_name: string;
  section: string;
  batch_name?: string;
  badges: StudentBadgeAward[];
}

export interface StudyExamTarget {
  id: string;
  student_id: string;
  academy_id?: string;
  exam_name: string;
  subject: string;
  exam_date: string; // YYYY-MM-DD
  daily_goal_minutes?: number;
  notes?: string;
  created_at: string;
}

export interface StudyChecklistTask {
  id: string;
  student_id: string;
  academy_id?: string;
  exam_id?: string;
  title: string;
  subject: string;
  chapter?: string;
  planned_date: string; // YYYY-MM-DD
  priority: 'high' | 'normal';
  target_pomodoros: number;
  completed_pomodoros: number;
  completed: boolean;
  completed_at?: string;
  created_at: string;
}

export interface StudyFocusSession {
  id: string;
  student_id: string;
  academy_id?: string;
  task_id?: string;
  task_title?: string;
  subject: string;
  mode: 'focus' | 'short_break' | 'long_break';
  duration_minutes: number;
  date: string; // YYYY-MM-DD
  completed_at: string;
}

export interface StudyPlannerStats {
  streak_days: number;
  longest_streak: number;
  today_focus_minutes: number;
  today_pomodoros: number;
  weekly_focus_minutes: number;
  total_focus_minutes: number;
  today_tasks_done: number;
  today_tasks_total: number;
  daily_goal_minutes: number;
  weekly_bars: Array<{
    date: string;
    label: string;
    minutes: number;
    pomodoros: number;
  }>;
}

export interface StudyPlannerData {
  exams: StudyExamTarget[];
  tasks: StudyChecklistTask[];
  sessions: StudyFocusSession[];
  stats: StudyPlannerStats;
}

export type PromotionDecision = 'promote' | 'retain' | 'graduate';

export interface ArchivedStudentAcademicSnapshot {
  student_doc_id: string;
  student_id: string;
  name: string;
  roll_number: string;
  previous_class: string;
  previous_section: string;
  previous_batch?: string;
  new_class: string;
  new_section?: string;
  new_batch?: string;
  decision: PromotionDecision;
  overall_marks_percentage: number;
  overall_letter_grade: string;
  cbt_avg_percentage: number;
  attendance_percentage: number;
  present_days: number;
  absent_days: number;
  late_days: number;
  leave_days: number;
  total_attendance_days: number;
  archived_marks: AcademicMarkEntry[];
  archived_test_results: TestResult[];
  archived_attendance: AttendanceRecord[];
  archived_badges: StudentBadgeAward[];
}

export interface AcademicArchiveBatch {
  id: string;
  academy_id: string;
  academy_name: string;
  closing_academic_year: string;
  next_academic_year: string;
  from_class: string;
  to_class: string;
  promoted_at: string;
  promoted_by_id: string;
  promoted_by_name: string;
  total_processed: number;
  promoted_count: number;
  retained_count: number;
  graduated_count: number;
  records_cleared_for_new_session: boolean;
  student_snapshots: ArchivedStudentAcademicSnapshot[];
}

export interface StudentArchiveRecord {
  archive_batch_id: string;
  academy_name: string;
  closing_academic_year: string;
  next_academic_year: string;
  promoted_at: string;
  promoted_by_name: string;
  snapshot: ArchivedStudentAcademicSnapshot;
}

export interface LoginActivityEntry {
  id: string;
  user_id: string;
  role: 'TEACHER' | 'STUDENT' | 'ADMIN';
  user_name: string;
  user_email: string;
  login_id?: string;
  academy_id?: string;
  academy_name?: string;
  device_label: string;
  browser: string;
  os: string;
  device_type: 'Mobile' | 'Tablet' | 'Desktop';
  ip_address: string;
  auth_method: 'password' | 'signup';
  session_version: number;
  revoked?: boolean;
  revoked_at?: string;
  logged_in_at: string;
}

export interface UserFeedbackItem {
  id: string;
  user_id?: string;
  user_name: string;
  user_email?: string;
  user_role: 'TEACHER' | 'STUDENT' | 'ADMIN' | 'GUEST';
  academy_id?: string;
  academy_name?: string;
  category: 'bug' | 'feature' | 'ui_theme' | 'general';
  rating?: number;
  subject: string;
  message: string;
  current_view?: string;
  device_label?: string;
  status: 'open' | 'reviewed' | 'resolved';
  admin_note?: string;
  created_at: string;
  updated_at?: string;
}

export interface StudentPasswordUpdateLog {
  id: string;
  user_id: string;
  student_doc_id: string;
  student_id: string;
  student_name: string;
  roll_number?: string;
  class_name: string;
  section: string;
  academy_id?: string;
  academy_name?: string;
  updated_password: string;
  change_source: 'first_login' | 'profile_settings';
  seen_by_admin?: boolean;
  updated_at: string;
}

