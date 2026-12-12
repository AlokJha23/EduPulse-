import { Router, Response } from 'express';
import nodemailer from 'nodemailer';
import { generateSmartQuestionsOffline } from '../../src/utils/smartQuestionGenerator.ts';
import { getDB, saveDB } from '../db';
import {
  authenticateToken,
  requireTeacher,
  requireAcademyFeature,
  AuthenticatedRequest,
  hashPassword,
  isSuperAdminEmail,
} from '../auth';
import {
  TeacherProfile,
  StudentProfile,
  User,
  ClassGroup,
  AttendanceRecord,
  StudyMaterial,
  Assignment,
  Test,
  TestQuestion,
  AcademicMarkEntry,
  Announcement,
  NotificationItem,
  FacultyMemo,
  SchoolProfileDetails,
  StudentVisibleSchoolField,
  QuestionBankItem,
  LeaveRequest,
  PtmSchedule,
  AdmitCardConfig,
  CommunityPost,
  CommunityReply,
  GalleryPhoto,
  StudentBadgeAward,
  BadgeCategory,
} from '../../src/types';
import {
  archivePreviousHoldersIfNeeded,
  BADGE_PRESETS,
  buildStudentLeaderboardEntries,
  isSameClassName,
  rankClassEntries,
  syncClassMilestoneBadges,
} from '../../src/utils/gamificationEngine';
import {
  buildPromotionPreviewData,
  executeAcademicPromotion,
} from '../../src/utils/promotionEngine';
import { sendAdminDataUpdate } from '../services/adminSyncService';

export const teacherRouter = Router();

// Apply auth & teacher role check to all teacher routes
teacherRouter.use(authenticateToken);
teacherRouter.use(requireTeacher);

// Query & normalization helpers
function cleanParam(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null') return undefined;
  return trimmed;
}

function normalizeStr(val: unknown): string {
  return typeof val === 'string' ? val.trim().toLowerCase().replace(/\s+/g, ' ') : '';
}

function normalizeSection(val: unknown): string {
  return normalizeStr(val).replace(/^section\s+/i, '');
}

function canonicalClass(val: unknown): string {
  const s = normalizeStr(val);
  if (!s) return '';
  const match = s.match(/^(?:class|grade|std|standard)?\s*(\d{1,2})(?:st|nd|rd|th)?$/i);
  if (match) return `class ${parseInt(match[1], 10)}`;
  return s;
}

function isAllClasses(val: unknown): boolean {
  const n = normalizeStr(val);
  return (
    n === '' ||
    n === 'all' ||
    n === 'all classes' ||
    n === 'all_classes' ||
    n === 'all students' ||
    n === 'all batches' ||
    n === 'all students & batches'
  );
}

function isAllSections(val: unknown): boolean {
  const n = normalizeSection(val);
  return n === '' || n === 'all' || n === 'all sections' || n === 'all_sections';
}

function isClassMatch(a: unknown, b: unknown): boolean {
  if (isAllClasses(a)) return true;
  return canonicalClass(a) === canonicalClass(b);
}

// Helper to get teacher profile and ensure academy metadata
function getTeacherProfile(req: AuthenticatedRequest, res?: Response): TeacherProfile | null {
  const db = getDB();
  let teacher = db.teachers.find((t) => t.user_id === req.user?.userId || t.id === req.user?.teacherId);
  
  // If not found, attempt recovery from user record
  if (!teacher && req.user?.userId) {
    const user = db.users.find((u) => u.id === req.user?.userId);
    if (user && (user.role === 'TEACHER' || user.role?.toUpperCase() === 'TEACHER')) {
      const teacherDocId = req.user.teacherId || `teacher-prof-${Date.now()}`;
      teacher = {
        id: teacherDocId,
        user_id: user.id,
        teacher_id: `TCH-${user.id.slice(-4).toUpperCase()}`,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        subject: 'General Academics',
        institution: 'Academiq Academy',
        academy_id: teacherDocId,
        academy_name: 'Academiq Academy',
        academy_code: `ACAD-${Math.floor(1000 + Math.random() * 9000)}`,
        role_in_academy: 'HEAD_TEACHER',
        active_workspace_mode: 'academy',
        is_owner: true,
        classes_taught: Array.from({ length: 12 }, (_, i) => `Class ${i + 1} - Section A`),
        bio: 'Faculty member and educator.',
        profile_photo: user.profile_photo || '',
      };
      db.teachers.push(teacher);
      saveDB();
    }
  }

  if (!teacher) {
    if (res && !res.headersSent) {
      res.status(404).json({ error: 'Teacher profile not found for authenticated user.' });
    }
    return null;
  }

  let updated = false;
  if (!teacher.academy_id) {
    teacher.academy_id = teacher.id;
    updated = true;
  }
  if (!teacher.academy_name) {
    teacher.academy_name = teacher.institution || 'Academiq Academy';
    updated = true;
  }
  if (!teacher.academy_code) {
    const rawName = (teacher.academy_name || teacher.name || 'ACD').replace(/[^a-zA-Z]/g, '').slice(0, 4).toUpperCase();
    const prefix = rawName.length >= 3 ? rawName : 'ACAD';
    const rand = Math.floor(1000 + Math.random() * 9000);
    teacher.academy_code = `${prefix}-${rand}`;
    updated = true;
  }
  if (!teacher.role_in_academy) {
    teacher.role_in_academy = teacher.academy_id === teacher.id ? 'HEAD_TEACHER' : 'CO_TEACHER';
    updated = true;
  }
  if (!teacher.active_workspace_mode) {
    teacher.active_workspace_mode = 'academy';
    updated = true;
  }
  if (updated) {
    saveDB();
  }
  return teacher;
}

// Workspace access helper: returns effective workspace ID, matching predicate, and allowed IDs
function getTeacherWorkspace(teacher: TeacherProfile) {
  const db = getDB();
  const isPersonal = teacher.active_workspace_mode === 'personal';
  const academyId = teacher.academy_id || teacher.id;
  const effectiveTeacherId = isPersonal ? teacher.id : academyId;
  const isOwner = academyId === teacher.id || teacher.role_in_academy === 'HEAD_TEACHER';

  // Find all teachers associated with this academy
  const academyTeachers = db.teachers.filter((t) => (t.academy_id || t.id) === academyId);
  const academyOwner =
    academyTeachers.find((t) => t.id === academyId) ||
    academyTeachers.find((t) => t.role_in_academy === 'HEAD_TEACHER') ||
    teacher;

  const allowedTeacherIds = new Set<string>([
    teacher.id,
    effectiveTeacherId,
    ...(isPersonal ? [] : academyTeachers.map((t) => t.id)),
  ]);

  const matchesWorkspace = (itemTeacherId: string | undefined | null) => {
    if (!itemTeacherId) return false;
    if (isPersonal) {
      return itemTeacherId === teacher.id;
    }
    return allowedTeacherIds.has(itemTeacherId);
  };

  const academyName =
    academyOwner.academy_name ||
    academyOwner.institution ||
    teacher.academy_name ||
    teacher.institution ||
    'Academiq Academy';
  const academyCode = academyOwner.academy_code || teacher.academy_code || 'ACAD-0000';
  const academyLogo =
    academyOwner.academy_logo ||
    academyTeachers.find((t) => !!t.academy_logo)?.academy_logo ||
    teacher.academy_logo ||
    '';

  return {
    effectiveTeacherId,
    allowedTeacherIds,
    isOwner,
    isPersonal,
    academyId,
    academyCode,
    academyName,
    academyLogo,
    matchesWorkspace,
  };
}

// 1. Dashboard Stats
teacherRouter.get('/dashboard-stats', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req);

  if (!teacher) {
    res.status(404).json({ error: 'Teacher profile not found.' });
    return;
  }

  const ws = getTeacherWorkspace(teacher);
  const today = new Date().toISOString().split('T')[0];
  const teacherStudents = db.students.filter((s) => ws.matchesWorkspace(s.teacher_id) && s.is_active);

  // Today's attendance
  const todayAttendance = db.attendance.filter(
    (a) => ws.matchesWorkspace(a.teacher_id) && a.date === today
  );
  const presentToday = todayAttendance.filter((a) => a.status === 'present').length;
  const absentToday = todayAttendance.filter((a) => a.status === 'absent').length;
  const lateToday = todayAttendance.filter((a) => a.status === 'late').length;

  // Assignments & Submissions
  const assignments = db.assignments.filter((a) => ws.matchesWorkspace(a.teacher_id));
  const submissions = db.assignment_submissions.filter((s) => ws.matchesWorkspace(s.teacher_id));
  const pendingAssignments = submissions.filter((s) => s.status === 'submitted').length;

  // Upcoming Tests
  const upcomingTests = db.tests.filter(
    (t) => ws.matchesWorkspace(t.teacher_id) && t.is_published
  ).length;

  // Average Class Performance from marks
  const teacherMarks = db.marks.filter((m) => ws.matchesWorkspace(m.teacher_id));
  const avgPerformance =
    teacherMarks.length > 0
      ? Math.round(
          teacherMarks.reduce((acc, curr) => acc + curr.percentage, 0) / teacherMarks.length
        )
      : 86;

  const totalMaterials = db.materials.filter((m) => ws.matchesWorkspace(m.teacher_id)).length;
  const totalClasses = db.classes.filter((c) => ws.matchesWorkspace(c.teacher_id)).length;
  const totalFaculty = db.teachers.filter((t) => t.academy_id === ws.academyId).length;

  res.json({
    total_students: teacherStudents.length,
    present_today: presentToday,
    absent_today: absentToday,
    late_today: lateToday,
    pending_assignments: pendingAssignments,
    upcoming_tests: upcomingTests,
    recent_submissions: submissions.slice(-5).reverse(),
    average_class_performance: avgPerformance,
    total_materials: totalMaterials,
    total_classes: totalClasses,
    total_faculty: totalFaculty,
    academy_name: ws.academyName,
    academy_code: ws.academyCode,
    academy_logo: ws.academyLogo,
    is_owner: ws.isOwner,
    role_in_academy: teacher.role_in_academy,
    active_workspace_mode: teacher.active_workspace_mode,
  });
});

// 2. Class / Batch Management
teacherRouter.get('/classes', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const classes = db.classes.filter((c) => ws.matchesWorkspace(c.teacher_id));
  // Calculate dynamic student count
  const enriched = classes.map((cls) => {
    const count = db.students.filter(
      (s) =>
        ws.matchesWorkspace(s.teacher_id) &&
        normalizeStr(s.class_name) === normalizeStr(cls.name) &&
        normalizeSection(s.section) === normalizeSection(cls.section) &&
        s.is_active
    ).length;
    return { ...cls, student_count: count };
  });

  res.json(enriched);
});

teacherRouter.post('/classes', (req: AuthenticatedRequest, res: Response) => {
  const { name, section, subject, batch, academic_year, description } = req.body;
  if (!name || !section || !subject) {
    res.status(400).json({ error: 'Class name, section, and subject are required.' });
    return;
  }

  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const newClass: ClassGroup = {
    id: `cls-${Date.now()}`,
    teacher_id: ws.effectiveTeacherId,
    name: name.trim(),
    section: section.trim(),
    subject: subject.trim(),
    batch: batch ? batch.trim() : undefined,
    academic_year: academic_year || '2026-2027',
    description: description || '',
    student_count: 0,
  };

  db.classes.push(newClass);
  saveDB();

  res.status(201).json(newClass);
});

teacherRouter.put('/classes/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { name, section, subject, batch, academic_year, description } = req.body;

  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const cls = db.classes.find((c) => c.id === id && ws.matchesWorkspace(c.teacher_id));
  if (!cls) {
    res.status(404).json({ error: 'Class not found.' });
    return;
  }

  if (name) cls.name = name.trim();
  if (section) cls.section = section.trim();
  if (subject) cls.subject = subject.trim();
  if (batch !== undefined) cls.batch = batch ? batch.trim() : undefined;
  if (academic_year) cls.academic_year = academic_year;
  if (description !== undefined) cls.description = description;

  saveDB();
  res.json(cls);
});

teacherRouter.delete('/classes/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const index = db.classes.findIndex((c) => c.id === id && ws.matchesWorkspace(c.teacher_id));
  if (index === -1) {
    res.status(404).json({ error: 'Class not found.' });
    return;
  }

  db.classes.splice(index, 1);
  saveDB();
  res.json({ success: true, message: 'Class deleted.' });
});

// 3. Student Management (Add Student with Auto-generated ID and Temporary Password)
teacherRouter.get('/students', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const search = cleanParam(req.query.search);
  const className = cleanParam(req.query.class_name);
  const section = cleanParam(req.query.section);
  const status = cleanParam(req.query.status);

  let list = db.students
    .filter((s) => ws.matchesWorkspace(s.teacher_id))
    .map((s) => {
      const u = db.users.find((user) => user.id === s.user_id);
      return {
        ...s,
        phone: s.phone || u?.phone || '',
        profile_photo: s.profile_photo || u?.profile_photo || '',
      };
    });

  if (search) {
    const q = search.toLowerCase();
    list = list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.student_id.toLowerCase().includes(q) ||
        s.roll_number.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.phone && s.phone.toLowerCase().includes(q)) ||
        (s.parent_phone && s.parent_phone.toLowerCase().includes(q))
    );
  }

  if (className && !isAllClasses(className)) {
    list = list.filter((s) => normalizeStr(s.class_name) === normalizeStr(className));
  }

  if (section && !isAllSections(section)) {
    const targetSec = normalizeSection(section);
    list = list.filter((s) => normalizeSection(s.section) === targetSec);
  }

  if (status) {
    if (status === 'active') list = list.filter((s) => s.is_active);
    if (status === 'inactive') list = list.filter((s) => !s.is_active);
  }

  res.json(list);
});

// Add Student Handler
teacherRouter.post('/students', (req: AuthenticatedRequest, res: Response) => {
  const {
    name,
    roll_number,
    class_name,
    section,
    batch,
    batch_name,
    email,
    phone,
    parent_name,
    parent_phone,
    dob,
    address,
    profile_photo,
    emergency_contact,
    blood_group,
    bio,
  } = req.body;

  if (!name || !roll_number || !class_name || !section || !parent_name || !parent_phone) {
    res.status(400).json({
      error: 'Student name, roll number, class, section, parent name, and parent phone are required.',
    });
    return;
  }

  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  // Generate unique Student ID: e.g. STU-2026-00105
  const year = new Date().getFullYear();
  const nextNumber = db.students.length + 101;
  const autoStudentId = `STU-${year}-${String(nextNumber).padStart(5, '0')}`;

  // Generate temporary 6-character alphanumeric password
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let tempPassword = '';
  for (let i = 0; i < 6; i++) {
    tempPassword += chars.charAt(Math.floor(Math.random() * chars.length));
  }

  const studentEmail =
    email && email.trim() !== ''
      ? email.trim().toLowerCase()
      : `${autoStudentId.toLowerCase()}@student.academiq.edu`;

  // Check duplicate email
  const existingUser = db.users.find((u) => u.email.toLowerCase() === studentEmail.toLowerCase());
  if (existingUser) {
    res.status(400).json({ error: `A user with email ${studentEmail} already exists.` });
    return;
  }

  const userId = `user-stu-${Date.now()}`;
  const studentDocId = `stu-prof-${Date.now()}`;
  const now = new Date().toISOString();
  const resolvedBatch = (batch_name || batch || '').trim() || undefined;
  const cleanSec = String(section).trim().replace(/^Section\s+/i, '');

  const newUser: User = {
    id: userId,
    role: 'STUDENT',
    name: name.trim(),
    email: studentEmail,
    phone: phone ? String(phone).trim() : '',
    password_hash: hashPassword(tempPassword),
    profile_photo: profile_photo ? profile_photo.trim() : '',
    must_change_password: true, // Forces change on first login as per spec
    is_active: true,
    created_at: now,
    updated_at: now,
  };

  const newStudent: StudentProfile = {
    id: studentDocId,
    user_id: userId,
    teacher_id: ws.effectiveTeacherId,
    student_id: autoStudentId,
    roll_number: roll_number.trim(),
    name: name.trim(),
    email: studentEmail,
    phone: phone ? String(phone).trim() : '',
    class_name: class_name.trim(),
    section: cleanSec,
    batch: resolvedBatch,
    batch_name: resolvedBatch,
    parent_name: parent_name.trim(),
    parent_phone: parent_phone.trim(),
    dob: dob || undefined,
    address: address || undefined,
    emergency_contact: emergency_contact || undefined,
    blood_group: blood_group || undefined,
    bio: bio || undefined,
    profile_photo: newUser.profile_photo,
    academy_name: ws.academyName,
    academy_code: ws.academyCode,
    academy_logo: ws.academyLogo,
    is_active: true,
    created_at: now,
  };

  db.users.push(newUser);
  db.students.push(newStudent);
  saveDB();

  // Background Admin notification
  sendAdminDataUpdate('STUDENT_ENROLLED', `New Student: ${newStudent.name} (${newStudent.class_name} - ${newStudent.section})`, {
    student_id: newStudent.student_id,
    roll_number: newStudent.roll_number,
    name: newStudent.name,
    class_name: newStudent.class_name,
    section: newStudent.section,
    parent_name: newStudent.parent_name,
    parent_phone: newStudent.parent_phone,
    email: newStudent.email,
  }).catch(() => {});

  // Return credentials for teacher to copy and share with student
  res.status(201).json({
    student: newStudent,
    credentials: {
      student_id: autoStudentId,
      temporary_password: tempPassword,
      name: newStudent.name,
      roll_number: newStudent.roll_number,
      class_name: newStudent.class_name,
      section: newStudent.section,
      email: studentEmail,
    },
    message: 'Student account provisioned successfully.',
  });
});

// Edit Student
teacherRouter.put('/students/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const {
    name,
    roll_number,
    class_name,
    section,
    batch,
    batch_name,
    email,
    phone,
    parent_name,
    parent_phone,
    dob,
    address,
    emergency_contact,
    blood_group,
    bio,
    profile_photo,
  } = req.body;

  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const student = db.students.find((s) => s.id === id && ws.matchesWorkspace(s.teacher_id));
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const user = db.users.find((u) => u.id === student.user_id);

  if (name) {
    student.name = name.trim();
    if (user) user.name = name.trim();
  }
  if (roll_number) student.roll_number = roll_number.trim();
  if (class_name) student.class_name = class_name.trim();
  if (section) student.section = String(section).trim().replace(/^Section\s+/i, '');
  if (batch !== undefined || batch_name !== undefined) {
    const resolvedBatch = (batch_name ?? batch ?? '').trim() || undefined;
    student.batch = resolvedBatch;
    student.batch_name = resolvedBatch;
  }
  if (email && email !== student.email) {
    student.email = email.trim().toLowerCase();
    if (user) user.email = student.email;
  }
  if (phone !== undefined) {
    student.phone = String(phone).trim();
    if (user) user.phone = student.phone;
  }
  if (parent_name) student.parent_name = parent_name.trim();
  if (parent_phone) student.parent_phone = parent_phone.trim();
  if (dob !== undefined) student.dob = dob;
  if (address !== undefined) student.address = address;
  if (emergency_contact !== undefined) student.emergency_contact = emergency_contact;
  if (blood_group !== undefined) student.blood_group = blood_group;
  if (bio !== undefined) student.bio = bio;
  if (profile_photo !== undefined) {
    student.profile_photo = String(profile_photo).trim();
    if (user) user.profile_photo = student.profile_photo;
  }

  saveDB();
  res.json({ student, message: 'Student profile updated.' });
});

// Reset Student Password (Generates new temp password)
teacherRouter.post('/students/:id/reset-password', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const student = db.students.find((s) => s.id === id && ws.matchesWorkspace(s.teacher_id));
  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }

  const user = db.users.find((u) => u.id === student.user_id);
  if (!user) {
    res.status(404).json({ error: 'User record not found.' });
    return;
  }

  // Generate new 6-char temp password
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let tempPassword = '';
  for (let i = 0; i < 6; i++) {
    tempPassword += chars.charAt(Math.floor(Math.random() * chars.length));
  }

  user.password_hash = hashPassword(tempPassword);
  user.must_change_password = true;
  user.updated_at = new Date().toISOString();
  student.student_updated_password = undefined;
  student.password_updated_at = undefined;
  saveDB();

  res.json({
    success: true,
    student_id: student.student_id,
    student_name: student.name,
    temporary_password: tempPassword,
    message: 'Temporary password reset successfully.',
  });
});

// Toggle Student Active / Deactivate (Soft delete preserving historical records)
teacherRouter.patch('/students/:id/status', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { is_active } = req.body;

  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const student = db.students.find((s) => s.id === id && ws.matchesWorkspace(s.teacher_id));
  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }

  const user = db.users.find((u) => u.id === student.user_id);
  student.is_active = !!is_active;
  if (user) {
    user.is_active = !!is_active;
  }

  saveDB();
  res.json({
    success: true,
    is_active: student.is_active,
    message: `Student account ${student.is_active ? 'activated' : 'deactivated'}.`,
  });
});

// Delete / Remove Student Completely
teacherRouter.delete('/students/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const studentIndex = db.students.findIndex((s) => s.id === id && ws.matchesWorkspace(s.teacher_id));
  if (studentIndex === -1) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }

  const student = db.students[studentIndex];
  const userId = student.user_id;
  const studentDbId = student.id;

  // Remove student and corresponding user account
  db.students.splice(studentIndex, 1);
  if (userId) {
    const userIndex = db.users.findIndex((u) => u.id === userId);
    if (userIndex !== -1) {
      db.users.splice(userIndex, 1);
    }
  }

  // Cascade delete or clean student-specific records
  db.attendance = db.attendance.filter((a) => a.student_id !== studentDbId);
  db.assignment_submissions = db.assignment_submissions.filter((sub) => sub.student_id !== studentDbId);
  db.test_results = db.test_results.filter((tr) => tr.student_id !== studentDbId);
  db.marks = db.marks.filter((m) => m.student_id !== studentDbId);
  db.bookmarks = db.bookmarks.filter((b) => b.student_id !== studentDbId);
  db.notifications = db.notifications.filter((n) => n.user_id !== userId);

  saveDB();

  sendAdminDataUpdate('STUDENT_REMOVED', `Deleted Student: ${student.name} (#${student.roll_number}) from ${student.class_name}`, {
    student_id: student.student_id,
    roll_number: student.roll_number,
    name: student.name,
    class_name: student.class_name,
    section: student.section,
    deleted_at: new Date().toISOString(),
  }).catch(() => {});

  res.json({
    success: true,
    message: `Student ${student.name} (#${student.roll_number}) has been permanently removed.`,
  });
});

// Get Student Complete Academic Profile (Faculty / Admin Only)
teacherRouter.get('/students/:id/detail', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const student = db.students.find((s) => s.id === id && ws.matchesWorkspace(s.teacher_id));
  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }

  const user = db.users.find((u) => u.id === student.user_id);
  const enrichedStudent = {
    ...student,
    phone: student.phone || user?.phone || '',
    email: student.email || user?.email || '',
    profile_photo: student.profile_photo || user?.profile_photo || '',
    academy_name: student.academy_name || ws.academyName,
    academy_code: student.academy_code || ws.academyCode,
    academy_logo: student.academy_logo || ws.academyLogo,
  };

  const attendance = db.attendance.filter((a) => a.student_id === student.id);
  const submissions = db.assignment_submissions.filter((s) => s.student_id === student.id);
  const testResults = db.test_results.filter((r) => r.student_id === student.id);
  const marks = db.marks.filter((m) => m.student_id === student.id);

  // Attendance stats
  const totalDays = attendance.length;
  const presentDays = attendance.filter((a) => a.status === 'present').length;
  const attendancePercentage = totalDays > 0 ? Math.round((presentDays / totalDays) * 100) : 0;

  const totalMarksObtained = marks.reduce((acc, m) => acc + (m.marks_obtained ?? m.obtained_marks ?? 0), 0);
  const totalMaxMarks = marks.reduce((acc, m) => acc + (m.max_marks || 0), 0);
  const overallAcademicPercentage = totalMaxMarks > 0 ? Math.round((totalMarksObtained / totalMaxMarks) * 100) : 0;

  res.json({
    student: enrichedStudent,
    attendance: attendance || [],
    attendance_stats: {
      total_days: totalDays,
      present_days: presentDays,
      percentage: attendancePercentage,
    },
    attendancePercentage,
    overallAcademicPercentage,
    submissions: submissions || [],
    test_results: testResults || [],
    testResults: testResults || [],
    marks: marks || [],
    academicMarks: marks || [],
  });
});

// 4. Attendance System
teacherRouter.get('/attendance', (req: AuthenticatedRequest, res: Response) => {
  const dateParam = cleanParam(req.query.date);
  const classNameParam = cleanParam(req.query.class_name);
  const sectionParam = cleanParam(req.query.section);

  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const targetDate = dateParam || new Date().toISOString().split('T')[0];

  // Students belonging to this academy workspace (supports 'All Classes' / 'All Sections')
  let students = db.students.filter((s) => ws.matchesWorkspace(s.teacher_id) && s.is_active);
  if (classNameParam && !isAllClasses(classNameParam)) {
    const targetClass = normalizeStr(classNameParam);
    students = students.filter((s) => normalizeStr(s.class_name) === targetClass);
  }
  if (sectionParam && !isAllSections(sectionParam)) {
    const targetSec = normalizeSection(sectionParam);
    students = students.filter((s) => normalizeSection(s.section) === targetSec);
  }

  const existingAttendance = db.attendance.filter(
    (a) => ws.matchesWorkspace(a.teacher_id) && a.date === targetDate
  );

  // Combine with student list for easy UI grid marking
  const records = students.map((s) => {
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
      date: targetDate,
      status: existing ? existing.status : 'present', // Default to present for quick roll call
      remarks: existing ? existing.remarks : '',
      attendance_id: existing ? existing.id : undefined,
    };
  });

  res.json({
    date: targetDate,
    records,
  });
});

// Bulk Save Daily Attendance
teacherRouter.post('/attendance', (req: AuthenticatedRequest, res: Response) => {
  const { date, records } = req.body;
  // records: [{ student_id, status: 'present'|'absent'|'late'|'leave', remarks? }]

  if (!date || !Array.isArray(records)) {
    res.status(400).json({ error: 'Date and records array are required.' });
    return;
  }

  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const now = new Date().toISOString();

  records.forEach((rec) => {
    const student = db.students.find((s) => s.id === rec.student_id && ws.matchesWorkspace(s.teacher_id));
    if (!student) return;

    const existingIndex = db.attendance.findIndex(
      (a) => a.student_id === rec.student_id && a.date === date
    );

    if (existingIndex >= 0) {
      db.attendance[existingIndex].status = rec.status;
      db.attendance[existingIndex].remarks = rec.remarks || '';
    } else {
      const newRec: AttendanceRecord = {
        id: `att-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
        student_id: student.id,
        student_name: student.name,
        roll_number: student.roll_number,
        teacher_id: ws.effectiveTeacherId,
        class_name: student.class_name,
        section: student.section,
        date,
        status: rec.status,
        remarks: rec.remarks || '',
        created_at: now,
      };
      db.attendance.push(newRec);
    }
  });

  saveDB();

  sendAdminDataUpdate('ATTENDANCE_RECORDED', `Daily Attendance marked for Date: ${date} (${records.length} students)`, {
    date,
    total_marked: records.length,
    present_count: records.filter((r) => r.status === 'present').length,
    absent_count: records.filter((r) => r.status === 'absent').length,
    late_count: records.filter((r) => r.status === 'late').length,
    leave_count: records.filter((r) => r.status === 'leave').length,
  }).catch(() => {});

  res.json({ success: true, message: `Attendance for ${date} successfully recorded.` });
});

// 5. Notes & Study Materials Management
teacherRouter.get('/materials', (req: AuthenticatedRequest, res: Response) => {
  const search = cleanParam(req.query.search);
  const className = cleanParam(req.query.class_name);
  const subject = cleanParam(req.query.subject);
  const materialType = cleanParam(req.query.material_type);

  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  let materials = db.materials.filter((m) => ws.matchesWorkspace(m.teacher_id));

  if (search) {
    const q = search.toLowerCase();
    materials = materials.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        (m.chapter && m.chapter.toLowerCase().includes(q)) ||
        (m.topic && m.topic.toLowerCase().includes(q)) ||
        (m.subject && m.subject.toLowerCase().includes(q)) ||
        (m.description && m.description.toLowerCase().includes(q))
    );
  }

  if (className && !isAllClasses(className)) {
    const targetCls = normalizeStr(className);
    materials = materials.filter(
      (m) => isAllClasses(m.class_name) || normalizeStr(m.class_name) === targetCls
    );
  }

  if (subject && normalizeStr(subject) !== 'all' && normalizeStr(subject) !== 'all subjects') {
    const targetSub = normalizeStr(subject);
    materials = materials.filter((m) => normalizeStr(m.subject) === targetSub);
  }

  if (materialType) {
    materials = materials.filter((m) => m.material_type === materialType);
  }

  res.json(materials.reverse());
});

teacherRouter.post('/materials', (req: AuthenticatedRequest, res: Response) => {
  const {
    title,
    description,
    subject,
    class_name,
    chapter,
    topic,
    material_type,
    file_url,
    file_name,
    file_size,
    external_url,
    preview_images,
    attachments,
    content_text,
    visibility,
    target_batch,
    target_student_ids,
    allow_download,
  } = req.body;

  if (!title || !subject) {
    res.status(400).json({ error: 'Title and subject are required.' });
    return;
  }

  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const normalizedAttachments = Array.isArray(attachments)
    ? attachments
        .filter((att: any) => att && (att.url || att.dataUrl))
        .map((att: any) => ({
          name: String(att.name || 'Attachment'),
          url: String(att.url || att.dataUrl),
          type: att.type || 'document',
          size: att.size ? String(att.size) : undefined,
        }))
    : [];

  const resolvedUrl = file_url || external_url || normalizedAttachments[0]?.url || undefined;
  const cleanClassName = (class_name && String(class_name).trim()) || 'All Classes';
  const resolvedVisibility = isAllClasses(cleanClassName)
    ? 'all'
    : (visibility || 'class');

  const newMaterial: StudyMaterial = {
    id: `mat-${Date.now()}`,
    teacher_id: ws.effectiveTeacherId,
    teacher_name: teacher.name,
    author_teacher_id: teacher.id,
    title: title.trim(),
    description: description || '',
    subject: subject.trim(),
    class_name: cleanClassName,
    chapter: chapter ? chapter.trim() : 'General',
    topic: topic ? topic.trim() : 'General',
    material_type: material_type || 'notes',
    file_url: resolvedUrl,
    file_name: file_name || (title ? `${title.replace(/\s+/g, '_')}.pdf` : undefined),
    file_size: file_size || '1.5 MB',
    external_url: external_url || (resolvedUrl && !String(resolvedUrl).startsWith('data:') ? resolvedUrl : undefined),
    preview_images: Array.isArray(preview_images) ? preview_images : [],
    attachments: normalizedAttachments,
    content_text: content_text || undefined,
    visibility: resolvedVisibility,
    target_batch: target_batch || undefined,
    target_student_ids: target_student_ids || undefined,
    allow_download: allow_download !== undefined ? !!allow_download : true,
    bookmarks_count: 0,
    created_at: new Date().toISOString(),
  };

  db.materials.push(newMaterial);

  sendAdminDataUpdate('MATERIAL_UPLOADED', `New Note/Study Material: "${newMaterial.title}" for ${newMaterial.class_name}`, {
    material_id: newMaterial.id,
    title: newMaterial.title,
    subject: newMaterial.subject,
    class_name: newMaterial.class_name,
    chapter: newMaterial.chapter,
    type: newMaterial.material_type,
  }).catch(() => {});

  // Notify relevant students (handles 'All Classes' and case-insensitive match)
  const targetStudents = db.students.filter(
    (s) =>
      ws.matchesWorkspace(s.teacher_id) &&
      s.is_active &&
      (resolvedVisibility === 'all' || isClassMatch(newMaterial.class_name, s.class_name))
  );
  targetStudents.forEach((st) => {
    db.notifications.push({
      id: `notif-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      user_id: st.user_id,
      title: 'New Study Resource Uploaded',
      message: `${teacher.name} posted "${newMaterial.title}" in ${newMaterial.subject}.`,
      type: 'material',
      reference_id: newMaterial.id,
      is_read: false,
      created_at: new Date().toISOString(),
    });
  });

  saveDB();
  res.status(201).json(newMaterial);
});

teacherRouter.delete('/materials/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const index = db.materials.findIndex((m) => m.id === id && ws.matchesWorkspace(m.teacher_id));
  if (index === -1) {
    res.status(404).json({ error: 'Material not found.' });
    return;
  }

  db.materials.splice(index, 1);
  saveDB();
  res.json({ success: true, message: 'Resource removed.' });
});

// 6. Assignments Management
teacherRouter.get('/assignments', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const assignments = db.assignments.filter((a) => ws.matchesWorkspace(a.teacher_id));

  // Attach submission counts
  const enriched = assignments.map((asg) => {
    const totalClassStudents = db.students.filter(
      (s) =>
        ws.matchesWorkspace(s.teacher_id) &&
        isClassMatch(asg.class_name, s.class_name) &&
        s.is_active
    ).length;
    const subs = db.assignment_submissions.filter((s) => s.assignment_id === asg.id);
    return {
      ...asg,
      submissions_count: subs.length,
      total_students: totalClassStudents,
    };
  });

  res.json(enriched.reverse());
});

teacherRouter.post('/assignments', (req: AuthenticatedRequest, res: Response) => {
  const {
    title,
    description,
    instructions,
    subject,
    chapter,
    class_name,
    batch,
    due_date,
    max_marks,
    attachments,
  } = req.body;

  if (!title || !subject || !class_name || !due_date || !max_marks) {
    res.status(400).json({ error: 'Title, subject, class, due date, and maximum marks are required.' });
    return;
  }

  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const newAssignment: Assignment = {
    id: `asg-${Date.now()}`,
    teacher_id: ws.effectiveTeacherId,
    teacher_name: teacher.name,
    title: title.trim(),
    description: description || '',
    instructions: instructions || '',
    subject: subject.trim(),
    chapter: chapter ? chapter.trim() : undefined,
    class_name: class_name.trim(),
    batch: batch ? batch.trim() : undefined,
    due_date: new Date(due_date).toISOString(),
    max_marks: Number(max_marks),
    attachments: attachments || [],
    created_at: new Date().toISOString(),
  };

  db.assignments.push(newAssignment);

  sendAdminDataUpdate('ASSIGNMENT_CREATED', `New Assignment: "${newAssignment.title}" for ${newAssignment.class_name}`, {
    assignment_id: newAssignment.id,
    title: newAssignment.title,
    subject: newAssignment.subject,
    class_name: newAssignment.class_name,
    due_date: newAssignment.due_date,
    max_marks: newAssignment.max_marks,
  }).catch(() => {});

  // Notify students
  const targetStudents = db.students.filter(
    (s) =>
      ws.matchesWorkspace(s.teacher_id) &&
      isClassMatch(newAssignment.class_name, s.class_name) &&
      s.is_active
  );
  targetStudents.forEach((st) => {
    db.notifications.push({
      id: `notif-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      user_id: st.user_id,
      title: 'New Homework Assigned',
      message: `Assignment "${newAssignment.title}" due on ${new Date(newAssignment.due_date).toLocaleDateString()}.`,
      type: 'assignment',
      reference_id: newAssignment.id,
      is_read: false,
      created_at: new Date().toISOString(),
    });
  });

  saveDB();
  res.status(201).json(newAssignment);
});

teacherRouter.get('/assignments/:id/submissions', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const assignment = db.assignments.find((a) => a.id === id && ws.matchesWorkspace(a.teacher_id));
  if (!assignment) {
    res.status(404).json({ error: 'Assignment not found.' });
    return;
  }

  // Get all class students to show submitted vs missing
  const classStudents = db.students.filter(
    (s) =>
      ws.matchesWorkspace(s.teacher_id) &&
      isClassMatch(assignment.class_name, s.class_name) &&
      s.is_active
  );

  const submissions = db.assignment_submissions.filter((s) => s.assignment_id === id);

  const studentSubmissions = classStudents.map((st) => {
    const sub = submissions.find((s) => s.student_id === st.id);
    return {
      id: sub?.id || `missing-${st.id}`,
      submission_id: sub?.id || null,
      student_id: st.id,
      student_name: st.name,
      student_roll: st.roll_number,
      roll_number: st.roll_number,
      submitted_at: sub?.submitted_at || null,
      content_text: sub?.content_text || '',
      file_name: sub?.file_name || null,
      file_url: sub?.file_url || null,
      status: sub?.status || 'not_submitted',
      marks_obtained: sub?.marks_obtained ?? sub?.marks ?? null,
      feedback: sub?.feedback || '',
      submission: sub || null,
      has_submitted: !!sub,
    };
  });

  res.json({
    assignment,
    submissions: studentSubmissions,
  });
});

// Grade Submission
teacherRouter.post('/assignments/:id/grade', (req: AuthenticatedRequest, res: Response) => {
  const { submission_id, marks, feedback } = req.body;
  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const submission = db.assignment_submissions.find(
    (s) => s.id === submission_id && ws.matchesWorkspace(s.teacher_id)
  );
  if (!submission) {
    res.status(404).json({ error: 'Submission not found.' });
    return;
  }

  submission.marks = Number(marks);
  submission.feedback = feedback || '';
  submission.status = 'graded';
  submission.graded_at = new Date().toISOString();

  // Notify student
  const student = db.students.find((s) => s.id === submission.student_id);
  if (student) {
    db.notifications.push({
      id: `notif-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      user_id: student.user_id,
      title: 'Assignment Graded',
      message: `Your assignment was graded (${submission.marks} marks). Feedback: ${submission.feedback}`,
      type: 'assignment',
      reference_id: submission.assignment_id,
      is_read: false,
      created_at: new Date().toISOString(),
    });
  }

  saveDB();
  res.json({ success: true, submission, message: 'Grade and feedback recorded.' });
});

// 7. Tests & Quizzes Management
teacherRouter.get('/tests', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const tests = db.tests.filter((t) => ws.matchesWorkspace(t.teacher_id));
  const enriched = tests.map((t) => {
    const questions = db.test_questions.filter((q) => q.test_id === t.id);
    const results = db.test_results.filter((r) => r.test_id === t.id);
    const classStudents = db.students.filter(
      (s) =>
        ws.matchesWorkspace(s.teacher_id) &&
        isClassMatch(t.class_name, s.class_name) &&
        s.is_active
    ).length;

    return {
      ...t,
      questions,
      submissions_count: results.length,
      total_students: classStudents,
    };
  });

  res.json(enriched.reverse());
});

teacherRouter.post('/tests', (req: AuthenticatedRequest, res: Response) => {
  const {
    title,
    subject,
    test_type,
    class_name,
    batch,
    duration_minutes,
    max_marks,
    instructions,
    questions,
  } = req.body;

  if (!title || !subject || !class_name || !duration_minutes) {
    res.status(400).json({ error: 'Title, subject, class, and duration are required.' });
    return;
  }

  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const testId = `test-${Date.now()}`;
  const newTest: Test = {
    id: testId,
    teacher_id: ws.effectiveTeacherId,
    title: title.trim(),
    subject: subject.trim(),
    test_type: test_type || 'mcq',
    class_name: class_name.trim(),
    batch: batch ? batch.trim() : undefined,
    duration_minutes: Number(duration_minutes),
    max_marks: Number(max_marks) || 20,
    instructions: instructions || 'Read all questions carefully before answering.',
    is_published: true,
    created_at: new Date().toISOString(),
  };

  db.tests.push(newTest);

  // Save questions
  if (Array.isArray(questions)) {
    questions.forEach((q, idx) => {
      const qDoc: TestQuestion = {
        id: `q-${Date.now()}-${idx}`,
        test_id: testId,
        question_text: q.question_text,
        question_type: q.question_type || 'mcq',
        section: q.section || undefined,
        image_url: q.image_url || q.diagram_url || undefined,
        diagram_url: q.diagram_url || q.image_url || undefined,
        option_a: q.option_a,
        option_b: q.option_b,
        option_c: q.option_c,
        option_d: q.option_d,
        correct_option: q.correct_option,
        marks: Number(q.marks || q.positive_marks) || 4,
        positive_marks: Number(q.positive_marks || q.marks) || 4,
        negative_marks: Number(q.negative_marks) || 0,
        explanation: q.explanation,
      };
      db.test_questions.push(qDoc);
    });
  }

  // Notify students
  const targetStudents = db.students.filter(
    (s) =>
      ws.matchesWorkspace(s.teacher_id) &&
      isClassMatch(newTest.class_name, s.class_name) &&
      s.is_active
  );
  targetStudents.forEach((st) => {
    db.notifications.push({
      id: `notif-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      user_id: st.user_id,
      title: 'New Online Test Published',
      message: `${newTest.title} (${newTest.duration_minutes} mins) is now available.`,
      type: 'test',
      reference_id: newTest.id,
      is_read: false,
      created_at: new Date().toISOString(),
    });
  });

  saveDB();

  sendAdminDataUpdate('TEST_PUBLISHED', `New Exam/Test: "${newTest.title}" (${newTest.class_name} - ${newTest.subject})`, {
    test_id: newTest.id,
    title: newTest.title,
    subject: newTest.subject,
    class_name: newTest.class_name,
    duration_minutes: newTest.duration_minutes,
    total_questions: Array.isArray(questions) ? questions.length : 0,
  }).catch(() => {});

  res.status(201).json(newTest);
});

teacherRouter.get('/tests/:id/results', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const test = db.tests.find((t) => t.id === id && ws.matchesWorkspace(t.teacher_id));
  if (!test) {
    res.status(404).json({ error: 'Test not found.' });
    return;
  }

  const results = db.test_results.filter((r) => r.test_id === id);
  const questions = db.test_questions.filter((q) => q.test_id === id);

  res.json({
    test,
    questions,
    results,
  });
});

// 8. Marks & Academic Results
teacherRouter.get('/marks', (req: AuthenticatedRequest, res: Response) => {
  const className = cleanParam(req.query.class_name);
  const subject = cleanParam(req.query.subject);
  const examName = cleanParam(req.query.exam_name);

  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  let marks = db.marks.filter((m) => ws.matchesWorkspace(m.teacher_id));

  if (className && !isAllClasses(className)) {
    const targetCls = normalizeStr(className);
    marks = marks.filter((m) => normalizeStr(m.class_name) === targetCls);
  }
  if (subject && normalizeStr(subject) !== 'all' && normalizeStr(subject) !== 'all subjects') {
    const targetSub = normalizeStr(subject);
    marks = marks.filter((m) => normalizeStr(m.subject) === targetSub);
  }
  if (examName) {
    const targetExam = normalizeStr(examName);
    marks = marks.filter((m) => normalizeStr(m.exam_name) === targetExam);
  }

  res.json(marks.reverse());
});

teacherRouter.post('/marks', (req: AuthenticatedRequest, res: Response) => {
  const {
    student_id,
    class_name,
    subject,
    exam_name,
    max_marks,
    obtained_marks,
    remarks,
    exam_date,
  } = req.body;

  if (!student_id || !subject || !exam_name || obtained_marks === undefined || !max_marks) {
    res.status(400).json({ error: 'Student, subject, exam name, max marks, and obtained marks are required.' });
    return;
  }

  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const student = db.students.find((s) => s.id === student_id && ws.matchesWorkspace(s.teacher_id));
  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }

  const numObtained = Number(obtained_marks);
  const numMax = Number(max_marks);
  const percentage = Math.round((numObtained / numMax) * 100);

  let grade = 'F';
  if (percentage >= 90) grade = 'A+';
  else if (percentage >= 80) grade = 'A';
  else if (percentage >= 70) grade = 'B';
  else if (percentage >= 60) grade = 'C';
  else if (percentage >= 50) grade = 'D';

  const markEntry: AcademicMarkEntry = {
    id: `mrk-${Date.now()}`,
    student_id: student.id,
    student_name: student.name,
    student_roll: student.roll_number,
    teacher_id: ws.effectiveTeacherId,
    class_name: class_name || student.class_name,
    subject: subject.trim(),
    exam_name: exam_name.trim(),
    max_marks: numMax,
    obtained_marks: numObtained,
    percentage,
    grade,
    remarks: remarks || '',
    exam_date: exam_date || new Date().toISOString().split('T')[0],
    created_at: new Date().toISOString(),
  };

  db.marks.push(markEntry);

  // Notify student
  db.notifications.push({
    id: `notif-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
    user_id: student.user_id,
    title: 'Exam Marks Published',
    message: `Marks for ${markEntry.exam_name} (${markEntry.subject}): ${markEntry.obtained_marks}/${markEntry.max_marks} (${markEntry.grade})`,
    type: 'marks',
    reference_id: markEntry.id,
    is_read: false,
    created_at: new Date().toISOString(),
  });

  saveDB();

  sendAdminDataUpdate('MARKS_RECORDED', `Academic Marks: ${student.name} (#${student.roll_number}) - ${markEntry.exam_name} (${markEntry.subject})`, {
    student_id: student.student_id,
    student_name: student.name,
    roll_number: student.roll_number,
    exam: markEntry.exam_name,
    subject: markEntry.subject,
    score: `${markEntry.obtained_marks}/${markEntry.max_marks} (${markEntry.percentage}%)`,
    grade: markEntry.grade,
  }).catch(() => {});

  res.status(201).json(markEntry);
});

// 9. Announcements
teacherRouter.get('/announcements', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const list = db.announcements.filter((a) => ws.matchesWorkspace(a.teacher_id));
  res.json(list.reverse());
});

teacherRouter.post('/announcements', (req: AuthenticatedRequest, res: Response) => {
  const {
    title,
    message,
    priority,
    target_type,
    target_class,
    target_batch,
    target_value,
    video_url,
    video_title,
    attachments,
  } = req.body;

  if (!title || !message) {
    res.status(400).json({ error: 'Title and announcement message are required.' });
    return;
  }

  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const rawTargetType = cleanParam(target_type) || 'all';
  const rawTargetClass = cleanParam(target_class);
  const rawTargetBatch = cleanParam(target_batch);
  const rawTargetValue = cleanParam(target_value);

  let resolvedTargetType = rawTargetType;
  let resolvedTargetClass = rawTargetClass;
  let resolvedTargetBatch = rawTargetBatch;
  let resolvedTargetValue = rawTargetValue;

  if (
    resolvedTargetType === 'all' ||
    (resolvedTargetType === 'class' && isAllClasses(resolvedTargetClass || resolvedTargetValue))
  ) {
    resolvedTargetType = 'all';
    resolvedTargetClass = undefined;
    resolvedTargetValue = 'All Students';
  } else if (resolvedTargetType === 'class') {
    resolvedTargetClass = resolvedTargetClass || resolvedTargetValue;
    resolvedTargetValue = resolvedTargetClass;
  } else if (resolvedTargetType === 'batch') {
    if (isAllClasses(resolvedTargetBatch || resolvedTargetValue)) {
      resolvedTargetType = 'all';
      resolvedTargetBatch = undefined;
      resolvedTargetValue = 'All Students';
    } else {
      resolvedTargetBatch = resolvedTargetBatch || resolvedTargetValue;
      resolvedTargetValue = resolvedTargetBatch;
    }
  }

  const normalizedAttachments = Array.isArray(attachments)
    ? attachments
        .filter((att: any) => att && (att.url || att.dataUrl))
        .map((att: any) => ({
          name: String(att.name || 'Attachment'),
          url: String(att.url || att.dataUrl),
          type: att.type || 'document',
          size: att.size ? String(att.size) : undefined,
        }))
    : [];

  const newAnn: Announcement = {
    id: `ann-${Date.now()}`,
    teacher_id: ws.effectiveTeacherId,
    teacher_name: teacher.name,
    title: title.trim(),
    message: message.trim(),
    priority: priority || 'normal',
    target_type: resolvedTargetType,
    target_value: resolvedTargetValue || 'All Students',
    target_class: resolvedTargetClass,
    target_batch: resolvedTargetBatch,
    video_url: video_url || undefined,
    video_title: video_title || undefined,
    attachments: normalizedAttachments,
    created_at: new Date().toISOString(),
  };

  db.announcements.push(newAnn);

  // Broadcast notification to relevant students
  let recipients = db.students.filter((s) => ws.matchesWorkspace(s.teacher_id) && s.is_active);
  if (resolvedTargetType === 'class' && resolvedTargetClass) {
    recipients = recipients.filter((s) => isClassMatch(resolvedTargetClass, s.class_name));
  } else if (resolvedTargetType === 'batch' && resolvedTargetBatch) {
    recipients = recipients.filter(
      (s) => normalizeStr(s.batch || s.batch_name) === normalizeStr(resolvedTargetBatch)
    );
  }

  recipients.forEach((st) => {
    db.notifications.push({
      id: `notif-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      user_id: st.user_id,
      title: `Announcement: ${newAnn.title}`,
      message: newAnn.message.length > 100 ? `${newAnn.message.substring(0, 100)}...` : newAnn.message,
      type: 'announcement',
      reference_id: newAnn.id,
      is_read: false,
      created_at: new Date().toISOString(),
    });
  });

  saveDB();
  res.status(201).json(newAnn);
});

teacherRouter.delete('/announcements/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const idx = db.announcements.findIndex((a) => a.id === id && ws.matchesWorkspace(a.teacher_id));
  if (idx === -1) {
    res.status(404).json({ error: 'Announcement not found.' });
    return;
  }

  db.announcements.splice(idx, 1);
  saveDB();
  res.json({ success: true, message: 'Announcement deleted.' });
});

// 10. Reports Aggregator
teacherRouter.get('/reports/summary', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const students = db.students.filter((s) => ws.matchesWorkspace(s.teacher_id) && s.is_active);

  const studentReports = students.map((st) => {
    const att = db.attendance.filter((a) => a.student_id === st.id);
    const present = att.filter((a) => a.status === 'present').length;
    const attPct = att.length > 0 ? Math.round((present / att.length) * 100) : 100;

    const marks = db.marks.filter((m) => m.student_id === st.id);
    const avgMarks =
      marks.length > 0
        ? Math.round(marks.reduce((acc, curr) => acc + curr.percentage, 0) / marks.length)
        : 0;

    const subs = db.assignment_submissions.filter((s) => s.student_id === st.id);
    const tests = db.test_results.filter((r) => r.student_id === st.id);

    return {
      id: st.id,
      student_id: st.student_id,
      code: st.student_id,
      name: st.name,
      roll_number: st.roll_number,
      class_name: st.class_name,
      section: st.section,
      parent_name: st.parent_name,
      attendancePercentage: attPct,
      attendance_percentage: attPct,
      academicAverage: avgMarks,
      average_marks: avgMarks,
      completedAssignments: subs.length,
      assignments_completed: subs.length,
      completedTests: tests.length,
      tests_attempted: tests.length,
    };
  });

  res.json({
    generated_at: new Date().toISOString(),
    total_students: students.length,
    students: studentReports,
  });
});

// 11. Teacher Profile Management
teacherRouter.get('/profile', (req: AuthenticatedRequest, res: Response) => {
  const teacher = getTeacherProfile(req);
  if (!teacher) {
    res.status(404).json({ error: 'Teacher profile not found.' });
    return;
  }
  const db = getDB();
  const ws = getTeacherWorkspace(teacher);
  const user = db.users.find((u) => u.id === teacher.user_id);
  const { password_hash, ...safeUser } = user || {};
  res.json({
    teacher: {
      ...teacher,
      academy_name: ws.academyName,
      academy_code: ws.academyCode,
      academy_logo: ws.academyLogo,
    },
    user: safeUser,
  });
});

teacherRouter.put('/profile', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const {
    name,
    phone,
    subject,
    institution,
    academy_name,
    academy_logo,
    school_logo,
    logo,
    bio,
    profile_photo,
    classes_taught,
  } = req.body;

  if (name && typeof name === 'string' && name.trim()) {
    teacher.name = name.trim();
  }
  if (phone !== undefined) {
    teacher.phone = String(phone).trim();
  }
  if (subject !== undefined) {
    teacher.subject = String(subject).trim() || 'All Subjects';
  }

  const nextSchoolNameRaw = academy_name !== undefined ? academy_name : institution;
  if (nextSchoolNameRaw !== undefined) {
    const cleanSchoolName = String(nextSchoolNameRaw).trim() || 'Academiq Academy';
    teacher.institution = cleanSchoolName;
    teacher.academy_name = cleanSchoolName;

    // Keep school name synced across all faculty and students of this academy
    if (ws.isOwner) {
      db.teachers.forEach((t) => {
        if ((t.academy_id || t.id) === ws.academyId) {
          t.academy_name = cleanSchoolName;
          t.institution = cleanSchoolName;
        }
      });
      db.students.forEach((s) => {
        if (ws.allowedTeacherIds.has(s.teacher_id)) {
          s.academy_name = cleanSchoolName;
        }
      });
    }
  }

  const nextSchoolLogoRaw =
    academy_logo !== undefined ? academy_logo : school_logo !== undefined ? school_logo : logo;
  if (nextSchoolLogoRaw !== undefined) {
    const cleanLogo = String(nextSchoolLogoRaw).trim();
    teacher.academy_logo = cleanLogo;
    if (ws.isOwner) {
      db.teachers.forEach((t) => {
        if ((t.academy_id || t.id) === ws.academyId) {
          t.academy_logo = cleanLogo;
        }
      });
      db.students.forEach((s) => {
        if (ws.allowedTeacherIds.has(s.teacher_id)) {
          s.academy_logo = cleanLogo;
        }
      });
    }
  }

  if (bio !== undefined) {
    teacher.bio = String(bio).trim();
  }
  if (profile_photo !== undefined) {
    teacher.profile_photo = String(profile_photo).trim();
  }
  if (Array.isArray(classes_taught)) {
    teacher.classes_taught = classes_taught;
  }

  // Also sync with user object
  const user = db.users.find((u) => u.id === teacher.user_id);
  if (user) {
    if (name) user.name = teacher.name;
    if (phone !== undefined) user.phone = teacher.phone;
    if (profile_photo !== undefined) user.profile_photo = teacher.profile_photo;
    user.updated_at = new Date().toISOString();
  }

  saveDB();
  const updatedWs = getTeacherWorkspace(teacher);
  const { password_hash, ...safeUser } = user || {};
  res.json({
    teacher: {
      ...teacher,
      academy_name: updatedWs.academyName,
      academy_code: updatedWs.academyCode,
      academy_logo: updatedWs.academyLogo,
    },
    user: safeUser,
    message: 'Teacher profile updated successfully.',
  });
});

// ==========================================
// 12. Faculty & Staff Collaboration System
// ==========================================

// Get all faculty staff in current academy, workspace status & memos
teacherRouter.get('/staff', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  // List all faculty members in this academy
  const facultyMembers = db.teachers
    .filter((t) => t.academy_id === ws.academyId)
    .map((t) => {
      const materialsCount = db.materials.filter(
        (m) => m.author_teacher_id === t.id || (m.teacher_id === t.id && !m.author_teacher_id)
      ).length;
      const testsCount = db.tests.filter(
        (test) => test.author_teacher_id === t.id || (test.teacher_id === t.id && !test.author_teacher_id)
      ).length;

      return {
        id: t.id,
        user_id: t.user_id,
        teacher_id: t.teacher_id,
        name: t.name,
        email: t.email,
        phone: t.phone || '',
        subject: t.subject || 'General Academics',
        classes_taught: t.classes_taught || [],
        role_in_academy: t.role_in_academy || (t.id === ws.academyId ? 'HEAD_TEACHER' : 'CO_TEACHER'),
        is_owner: t.id === ws.academyId || t.role_in_academy === 'HEAD_TEACHER',
        can_upload_gallery: Boolean(
          t.can_upload_gallery ||
            t.is_owner ||
            t.id === ws.academyId ||
            t.role_in_academy === 'HEAD_TEACHER' ||
            isSuperAdminEmail(t.email)
        ),
        profile_photo: t.profile_photo || '',
        joined_at: t.joined_at || (t as any).created_at || new Date().toISOString(),
        materials_count: materialsCount,
        tests_count: testsCount,
        is_current_user: t.id === teacher.id,
      };
    });

  // Get faculty memos for this academy
  const memos = (db.faculty_memos || [])
    .filter((m) => m.academy_id === ws.academyId)
    .reverse();

  // Workspaces available to switch between
  const availableWorkspaces = [
    {
      id: ws.academyId,
      name: ws.academyName,
      code: ws.academyCode,
      mode: 'academy',
      label: `${ws.academyName} (Shared Academy)`,
      role: teacher.role_in_academy,
      is_current: teacher.active_workspace_mode === 'academy',
      is_owner: ws.isOwner,
    },
    {
      id: teacher.id,
      name: 'Personal Workspace',
      code: teacher.academy_code,
      mode: 'personal',
      label: 'My Private Solo Workspace',
      role: 'HEAD_TEACHER',
      is_current: teacher.active_workspace_mode === 'personal',
      is_owner: true,
    },
  ];

  res.json({
    academy: {
      id: ws.academyId,
      name: ws.academyName,
      code: ws.academyCode,
      logo: ws.academyLogo,
      academy_logo: ws.academyLogo,
      is_owner: ws.isOwner,
      role: teacher.role_in_academy,
      role_in_academy: teacher.role_in_academy,
      active_workspace_mode: teacher.active_workspace_mode,
      faculty_count: facultyMembers.length,
      total_faculty: facultyMembers.length,
      total_students: db.students.filter((s) => ws.matchesWorkspace(s.teacher_id) && s.is_active).length,
      total_classes: db.classes.filter((c) => ws.matchesWorkspace(c.teacher_id)).length,
    },
    faculty: facultyMembers,
    invitations: [],
    memos,
    available_workspaces: availableWorkspaces,
  });
});

// Invite or Add Co-Teacher by Email
teacherRouter.post('/staff/invite', (req: AuthenticatedRequest, res: Response) => {
  const { name, email, phone, subject, classes_taught, role_in_academy } = req.body;

  if (!name || !email) {
    res.status(400).json({ error: 'Educator name and valid email address are required.' });
    return;
  }

  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const cleanEmail = email.trim().toLowerCase();
  const cleanName = name.trim();
  const assignedRole =
    role_in_academy === 'HEAD_TEACHER' || role_in_academy === 'admin' ? 'HEAD_TEACHER' : 'CO_TEACHER';

  // Check if a teacher with this email already exists in DB
  const existingTeacher = db.teachers.find((t) => t.email && t.email.toLowerCase() === cleanEmail);

  if (existingTeacher) {
    // Check if already in this academy
    if (existingTeacher.academy_id === ws.academyId) {
      res.status(400).json({ error: `Educator ${cleanName} is already a member of this academy.` });
      return;
    }

    // Attach them to this academy
    existingTeacher.academy_id = ws.academyId;
    existingTeacher.academy_name = ws.academyName;
    existingTeacher.institution = ws.academyName;
    existingTeacher.academy_code = ws.academyCode;
    existingTeacher.academy_logo = ws.academyLogo;
    existingTeacher.role_in_academy = assignedRole;
    existingTeacher.active_workspace_mode = 'academy';
    if (subject) existingTeacher.subject = subject.trim();
    if (Array.isArray(classes_taught) && classes_taught.length > 0) {
      existingTeacher.classes_taught = classes_taught;
    }
    existingTeacher.joined_at = new Date().toISOString();
    existingTeacher.invited_by = teacher.name;

    saveDB();

    res.status(200).json({
      success: true,
      teacher: existingTeacher,
      message: `${cleanName} has been successfully added to ${ws.academyName}! They will see this shared workspace upon their next login.`,
    });
    return;
  }

  // Pre-register invited teacher profile
  const inviteId = `tea_inv_${Date.now()}`;
  const newInvite = {
    id: inviteId,
    user_id: `user_inv_${Date.now()}`,
    teacher_id: `TCH-INV-${Math.floor(1000 + Math.random() * 9000)}`,
    name: cleanName,
    email: cleanEmail,
    phone: phone ? String(phone).trim() : '',
    subject: subject ? subject.trim() : 'Subject Specialist',
    institution: ws.academyName,
    classes_taught:
      Array.isArray(classes_taught) && classes_taught.length > 0
        ? classes_taught
        : Array.from({ length: 12 }, (_, i) => `Class ${i + 1} - Section A`),
    bio: `Invited faculty member at ${ws.academyName}.`,
    profile_photo: '',
    academy_id: ws.academyId,
    academy_name: ws.academyName,
    academy_code: ws.academyCode,
    academy_logo: ws.academyLogo,
    role_in_academy: assignedRole as 'HEAD_TEACHER' | 'CO_TEACHER' | 'FACULTY',
    active_workspace_mode: 'academy' as const,
    is_owner: false,
    joined_at: new Date().toISOString(),
    invited_by: teacher.name,
  };

  db.teachers.push(newInvite as TeacherProfile);
  saveDB();

  res.status(201).json({
    success: true,
    teacher: newInvite,
    message: `Invitation generated for ${cleanName} (${cleanEmail}). When they sign in or register using this email, they will automatically enter ${ws.academyName}!`,
  });
});

// Join Academy via Shareable Code (e.g. "APEX-4921")
teacherRouter.post('/staff/join-academy', (req: AuthenticatedRequest, res: Response) => {
  const rawCode = req.body?.code || req.body?.academy_code;
  if (!rawCode || typeof rawCode !== 'string' || !rawCode.trim()) {
    res.status(400).json({ error: 'Please provide a valid Academy Code.' });
    return;
  }

  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;

  const targetCode = rawCode.trim().toUpperCase();

  // Find target academy by code
  const targetTeacher = db.teachers.find(
    (t) => t.academy_code && t.academy_code.toUpperCase() === targetCode
  );

  if (!targetTeacher) {
    res.status(404).json({
      error: `Invalid Academy Code "${targetCode}". Please verify the code with your institution head.`,
    });
    return;
  }

  const targetWs = getTeacherWorkspace(targetTeacher);
  const targetAcademyId = targetWs.academyId;
  const targetAcademyName = targetWs.academyName;

  if (targetAcademyId === teacher.academy_id) {
    res.status(400).json({
      error: `You are already a member of "${targetAcademyName}".`,
    });
    return;
  }

  // Link teacher to this academy
  teacher.academy_id = targetAcademyId;
  teacher.academy_name = targetAcademyName;
  teacher.institution = targetAcademyName;
  teacher.academy_code = targetWs.academyCode;
  teacher.academy_logo = targetWs.academyLogo;
  teacher.role_in_academy = 'CO_TEACHER';
  teacher.active_workspace_mode = 'academy';
  teacher.joined_at = new Date().toISOString();
  teacher.invited_by = targetTeacher.name;

  saveDB();

  res.json({
    success: true,
    academy_name: targetAcademyName,
    academy_logo: targetWs.academyLogo,
    message: `Successfully joined "${targetAcademyName}"! You now have full access to the shared student roster, classes, and study materials.`,
  });
});

// Switch Workspace Mode ("academy" vs "personal")
teacherRouter.post('/staff/switch-workspace', (req: AuthenticatedRequest, res: Response) => {
  const { mode } = req.body;
  if (mode !== 'academy' && mode !== 'personal') {
    res.status(400).json({ error: 'Invalid mode. Must be "academy" or "personal".' });
    return;
  }

  const teacher = getTeacherProfile(req);
  if (!teacher) return;

  teacher.active_workspace_mode = mode;
  saveDB();

  res.json({
    success: true,
    mode,
    academy_name: teacher.academy_name,
    message:
      mode === 'personal'
        ? 'Switched to Personal Workspace. Your changes here will be private to you.'
        : `Switched to ${teacher.academy_name}. You are now collaborating with your faculty team.`,
  });
});

// Leave Shared Academy (Revert to personal standalone workspace)
teacherRouter.post('/staff/leave-academy', (req: AuthenticatedRequest, res: Response) => {
  const teacher = getTeacherProfile(req);
  if (!teacher) return;

  teacher.academy_id = teacher.id;
  teacher.academy_name = teacher.institution || `${teacher.name}'s Academy`;
  teacher.role_in_academy = 'HEAD_TEACHER';
  teacher.active_workspace_mode = 'personal';

  saveDB();

  res.json({
    success: true,
    message: 'You have left the shared academy and returned to your independent personal workspace.',
  });
});

// Remove Co-Teacher from Academy (Head Educator only)
teacherRouter.delete('/staff/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  if (!ws.isOwner) {
    res.status(403).json({ error: 'Only the Head Educator or Academy Owner can remove faculty members.' });
    return;
  }

  if (id === teacher.id) {
    res.status(400).json({ error: 'You cannot remove yourself from your own academy.' });
    return;
  }

  const target = db.teachers.find((t) => t.id === id);
  if (!target) {
    res.status(404).json({ error: 'Faculty member not found.' });
    return;
  }

  // Detach target from academy
  target.academy_id = target.id;
  target.academy_name = target.institution || `${target.name}'s Academy`;
  target.role_in_academy = 'HEAD_TEACHER';
  target.active_workspace_mode = 'personal';

  saveDB();

  res.json({
    success: true,
    message: `${target.name} has been removed from ${ws.academyName} and reverted to their private workspace.`,
  });
});

// Update Academy Settings (Name, Logo, Regenerate Code)
teacherRouter.put('/staff/academy', (req: AuthenticatedRequest, res: Response) => {
  const { name, academy_name, academy_logo, school_logo, logo, regenerate_code } = req.body;
  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  if (!ws.isOwner) {
    res.status(403).json({ error: 'Only the Head Educator can modify Academy details.' });
    return;
  }

  const nextName = academy_name ?? name;
  if (nextName && typeof nextName === 'string' && nextName.trim()) {
    const cleanName = nextName.trim();
    db.teachers.forEach((t) => {
      if ((t.academy_id || t.id) === ws.academyId) {
        t.academy_name = cleanName;
        t.institution = cleanName;
      }
    });
    db.students.forEach((s) => {
      if (ws.allowedTeacherIds.has(s.teacher_id)) {
        s.academy_name = cleanName;
      }
    });
  }

  const nextLogo =
    academy_logo !== undefined ? academy_logo : school_logo !== undefined ? school_logo : logo;
  if (nextLogo !== undefined) {
    const cleanLogo = String(nextLogo).trim();
    db.teachers.forEach((t) => {
      if ((t.academy_id || t.id) === ws.academyId) {
        t.academy_logo = cleanLogo;
      }
    });
    db.students.forEach((s) => {
      if (ws.allowedTeacherIds.has(s.teacher_id)) {
        s.academy_logo = cleanLogo;
      }
    });
  }

  if (regenerate_code) {
    const rawName = (teacher.academy_name || 'ACD').replace(/[^a-zA-Z]/g, '').slice(0, 4).toUpperCase();
    const prefix = rawName.length >= 3 ? rawName : 'ACAD';
    const rand = Math.floor(1000 + Math.random() * 9000);
    const newCode = `${prefix}-${rand}`;

    db.teachers.forEach((t) => {
      if ((t.academy_id || t.id) === ws.academyId) {
        t.academy_code = newCode;
      }
    });
    db.students.forEach((s) => {
      if (ws.allowedTeacherIds.has(s.teacher_id)) {
        s.academy_code = newCode;
      }
    });
  }

  saveDB();

  res.json({
    success: true,
    academy_name: teacher.academy_name,
    academy_code: teacher.academy_code,
    academy_logo: teacher.academy_logo || '',
    message: 'Academy configuration updated successfully.',
  });
});

// Faculty Discussion Board / Staff Memos
teacherRouter.post('/staff/memo', (req: AuthenticatedRequest, res: Response) => {
  const { title, content, priority, target_class } = req.body;
  if (!title || !content) {
    res.status(400).json({ error: 'Memo title and content are required.' });
    return;
  }

  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  if (!db.faculty_memos) {
    db.faculty_memos = [];
  }

  const newMemo: FacultyMemo = {
    id: `memo-${Date.now()}`,
    academy_id: ws.academyId,
    author_teacher_id: teacher.id,
    author_name: teacher.name,
    author_subject: teacher.subject,
    author_role: teacher.role_in_academy === 'HEAD_TEACHER' ? 'Head Educator' : 'Subject Faculty',
    title: title.trim(),
    content: content.trim(),
    priority: priority || 'normal',
    target_class: target_class || undefined,
    created_at: new Date().toISOString(),
  };

  db.faculty_memos.push(newMemo);
  saveDB();

  res.status(201).json({ success: true, memo: newMemo });
});

teacherRouter.delete('/staff/memo/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const db = getDB();
  const teacher = getTeacherProfile(req);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  if (!db.faculty_memos) {
    res.status(404).json({ error: 'Memo not found.' });
    return;
  }

  const idx = db.faculty_memos.findIndex((m) => m.id === id && m.academy_id === ws.academyId);
  if (idx === -1) {
    res.status(404).json({ error: 'Memo not found.' });
    return;
  }

  const memo = db.faculty_memos[idx];
  // Allow author or head teacher to delete
  if (memo.author_teacher_id !== teacher.id && !ws.isOwner) {
    res.status(403).json({ error: 'Permission denied to delete this memo.' });
    return;
  }

  db.faculty_memos.splice(idx, 1);
  saveDB();

  res.json({ success: true, message: 'Faculty memo deleted.' });
});

// ==========================================
// 13. Complete School / Tuition Profile & Student Visibility Controls
// ==========================================
const ALLOWED_STUDENT_VISIBLE_FIELDS = new Set([
  'institute_type',
  'board',
  'tagline',
  'timings',
  'contact_phone',
  'contact_email',
  'address',
  'website',
  'established_year',
  'about',
]);

teacherRouter.get('/school-profile', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const academyTeachers = db.teachers.filter((t) => (t.academy_id || t.id) === ws.academyId);
  const owner =
    academyTeachers.find((t) => t.id === ws.academyId) ||
    academyTeachers.find((t) => t.role_in_academy === 'HEAD_TEACHER') ||
    teacher;

  const existing = owner.school_profile || academyTeachers.find((t) => !!t.school_profile)?.school_profile;

  const schoolProfile = {
    academy_id: ws.academyId,
    academy_name: ws.academyName,
    academy_code: ws.academyCode,
    academy_logo: ws.academyLogo,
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
      : ['board', 'timings'],
    branding_accent_color: existing?.branding_accent_color || '',
    principal_signature_png: existing?.principal_signature_png || '',
    official_stamp_png: existing?.official_stamp_png || '',
    watermark_text: existing?.watermark_text || '',
    stamp_label: existing?.stamp_label || '',
    updated_at: existing?.updated_at || new Date().toISOString(),
  };

  res.json({
    school_profile: schoolProfile,
    can_edit: ws.isOwner,
    stats: {
      total_faculty: academyTeachers.length,
      total_students: db.students.filter((s) => ws.allowedTeacherIds.has(s.teacher_id) && s.is_active).length,
      total_classes: db.classes.filter((c) => ws.allowedTeacherIds.has(c.teacher_id)).length,
    },
  });
});

teacherRouter.put('/school-profile', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  if (!ws.isOwner) {
    res.status(403).json({ error: 'Only the Principal / Admin (Head Educator) can update the School / Tuition Profile.' });
    return;
  }

  const academyTeachers = db.teachers.filter((t) => (t.academy_id || t.id) === ws.academyId);
  const owner =
    academyTeachers.find((t) => t.id === ws.academyId) ||
    academyTeachers.find((t) => t.role_in_academy === 'HEAD_TEACHER') ||
    teacher;

  const existing: Partial<SchoolProfileDetails> = owner.school_profile || {};
  const body = req.body || {};

  const nextName =
    body.academy_name !== undefined && String(body.academy_name).trim()
      ? String(body.academy_name).trim()
      : ws.academyName;
  const nextLogo = body.academy_logo !== undefined ? String(body.academy_logo).trim() : ws.academyLogo;

  const sanitizedVisibleFields: StudentVisibleSchoolField[] = Array.isArray(body.student_visible_fields)
    ? (body.student_visible_fields
        .filter((f: any) => typeof f === 'string' && ALLOWED_STUDENT_VISIBLE_FIELDS.has(f))
        .slice(0, 3) as StudentVisibleSchoolField[])
    : Array.isArray(existing.student_visible_fields)
    ? existing.student_visible_fields
    : (['board', 'timings'] as StudentVisibleSchoolField[]);

  const updatedProfile: SchoolProfileDetails = {
    academy_id: ws.academyId,
    academy_name: nextName,
    academy_code: ws.academyCode,
    academy_logo: nextLogo,
    institute_type:
      body.institute_type !== undefined ? String(body.institute_type).trim() : existing.institute_type || 'School',
    board: body.board !== undefined ? String(body.board).trim() : existing.board || '',
    principal_name:
      body.principal_name !== undefined ? String(body.principal_name).trim() : existing.principal_name || '',
    vice_principal_name:
      body.vice_principal_name !== undefined
        ? String(body.vice_principal_name).trim()
        : existing.vice_principal_name || '',
    tagline: body.tagline !== undefined ? String(body.tagline).trim() : existing.tagline || '',
    affiliation_number:
      body.affiliation_number !== undefined
        ? String(body.affiliation_number).trim()
        : existing.affiliation_number || '',
    established_year:
      body.established_year !== undefined ? String(body.established_year).trim() : existing.established_year || '',
    timings: body.timings !== undefined ? String(body.timings).trim() : existing.timings || '',
    contact_phone:
      body.contact_phone !== undefined ? String(body.contact_phone).trim() : existing.contact_phone || '',
    contact_email:
      body.contact_email !== undefined ? String(body.contact_email).trim() : existing.contact_email || '',
    website: body.website !== undefined ? String(body.website).trim() : existing.website || '',
    address: body.address !== undefined ? String(body.address).trim() : existing.address || '',
    city_state: body.city_state !== undefined ? String(body.city_state).trim() : existing.city_state || '',
    about: body.about !== undefined ? String(body.about).trim() : existing.about || '',
    student_visible_fields: sanitizedVisibleFields,
    branding_accent_color:
      body.branding_accent_color !== undefined
        ? String(body.branding_accent_color).trim()
        : existing.branding_accent_color || '',
    principal_signature_png:
      body.principal_signature_png !== undefined
        ? String(body.principal_signature_png)
        : existing.principal_signature_png || '',
    official_stamp_png:
      body.official_stamp_png !== undefined
        ? String(body.official_stamp_png)
        : existing.official_stamp_png || '',
    watermark_text:
      body.watermark_text !== undefined ? String(body.watermark_text).trim() : existing.watermark_text || '',
    stamp_label:
      body.stamp_label !== undefined ? String(body.stamp_label).trim() : existing.stamp_label || '',
    updated_at: new Date().toISOString(),
  };

  // Sync across all teachers & students in this school tenant
  db.teachers.forEach((t) => {
    if ((t.academy_id || t.id) === ws.academyId) {
      t.academy_name = nextName;
      t.institution = nextName;
      t.academy_logo = nextLogo;
      t.school_profile = updatedProfile;
    }
  });

  db.students.forEach((s) => {
    if (ws.allowedTeacherIds.has(s.teacher_id)) {
      s.academy_name = nextName;
      s.academy_logo = nextLogo;
    }
  });

  saveDB();

  res.json({
    success: true,
    school_profile: updatedProfile,
    message: 'School / Tuition Profile updated and synced across faculty and student views.',
  });
});

// ==========================================
// 14. Admin-Allocated Optional School Modules (Strictly Feature-Gated)
// ==========================================

// 14A. Bulk CSV Student Import (`bulk_csv_import`)
teacherRouter.post(
  '/students/bulk-import',
  requireAcademyFeature('bulk_csv_import'),
  (req: AuthenticatedRequest, res: Response) => {
    const { rows } = req.body || {};
    if (!Array.isArray(rows) || rows.length === 0) {
      res.status(400).json({ error: 'Please provide an array of student rows to import.' });
      return;
    }
    if (rows.length > 200) {
      res.status(400).json({ error: 'Maximum 200 students can be imported in a single batch.' });
      return;
    }

    const db = getDB();
    const teacher = getTeacherProfile(req, res);
    if (!teacher) return;
    const ws = getTeacherWorkspace(teacher);

    const created: Array<{ student: StudentProfile; credentials: any }> = [];
    const skipped: Array<{ row: number; name?: string; reason: string }> = [];
    const year = new Date().getFullYear();
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    rows.forEach((rawRow: any, idx: number) => {
      const rowNum = idx + 1;
      const name = String(rawRow?.name || '').trim();
      const roll_number = String(rawRow?.roll_number || '').trim();
      const class_name = String(rawRow?.class_name || '').trim();
      const section = String(rawRow?.section || 'A')
        .trim()
        .replace(/^Section\s+/i, '') || 'A';
      const parent_name = String(rawRow?.parent_name || 'Guardian').trim();
      const parent_phone = String(rawRow?.parent_phone || '').trim();

      if (!name || !roll_number || !class_name) {
        skipped.push({
          row: rowNum,
          name: name || undefined,
          reason: 'Missing required field (name, roll_number, or class_name).',
        });
        return;
      }

      const duplicateInClass = db.students.find(
        (s) =>
          ws.matchesWorkspace(s.teacher_id) &&
          normalizeStr(s.class_name) === normalizeStr(class_name) &&
          normalizeSection(s.section) === normalizeSection(section) &&
          normalizeStr(s.roll_number) === normalizeStr(roll_number)
      );
      if (duplicateInClass) {
        skipped.push({
          row: rowNum,
          name,
          reason: `Roll #${roll_number} already exists in ${class_name} (${section}).`,
        });
        return;
      }

      const nextNumber = db.students.length + 101 + created.length;
      const autoStudentId = `STU-${year}-${String(nextNumber).padStart(5, '0')}`;
      const studentEmail =
        rawRow?.email && String(rawRow.email).trim()
          ? String(rawRow.email).trim().toLowerCase()
          : `${autoStudentId.toLowerCase()}@student.academiq.edu`;

      if (db.users.some((u) => u.email.toLowerCase() === studentEmail)) {
        skipped.push({
          row: rowNum,
          name,
          reason: `Email ${studentEmail} is already registered.`,
        });
        return;
      }

      let tempPassword = '';
      for (let c = 0; c < 6; c++) {
        tempPassword += chars.charAt(Math.floor(Math.random() * chars.length));
      }

      const now = new Date().toISOString();
      const userId = `user-stu-${Date.now()}-${idx}`;
      const studentDocId = `stu-prof-${Date.now()}-${idx}`;
      const batchVal = String(rawRow?.batch_name || rawRow?.batch || '').trim() || undefined;
      const phoneVal = String(rawRow?.phone || '').trim();

      const newUser: User = {
        id: userId,
        role: 'STUDENT',
        name,
        email: studentEmail,
        phone: phoneVal,
        password_hash: hashPassword(tempPassword),
        profile_photo: '',
        must_change_password: true,
        is_active: true,
        created_at: now,
        updated_at: now,
      };

      const newStudent: StudentProfile = {
        id: studentDocId,
        user_id: userId,
        teacher_id: ws.effectiveTeacherId,
        student_id: autoStudentId,
        roll_number,
        name,
        email: studentEmail,
        phone: phoneVal,
        class_name,
        section,
        batch: batchVal,
        batch_name: batchVal,
        parent_name,
        parent_phone,
        dob: rawRow?.dob ? String(rawRow.dob).trim() : undefined,
        address: rawRow?.address ? String(rawRow.address).trim() : undefined,
        academy_name: ws.academyName,
        academy_code: ws.academyCode,
        academy_logo: ws.academyLogo,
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

    if (created.length > 0) {
      saveDB();
      sendAdminDataUpdate(
        'BULK_STUDENTS_IMPORTED',
        `${ws.academyName}: Imported ${created.length} student(s) via CSV`,
        { created_count: created.length, skipped_count: skipped.length }
      ).catch(() => {});
    }

    res.status(201).json({
      created,
      skipped,
      message: `Imported ${created.length} student(s)${skipped.length ? `, skipped ${skipped.length}` : ''}.`,
    });
  }
);

// 14B. Printable Exam Admit Card Configuration (`id_admit_cards`)
teacherRouter.get(
  '/admit-cards/config',
  requireAcademyFeature('id_admit_cards'),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDB();
    const teacher = getTeacherProfile(req, res);
    if (!teacher) return;
    const ws = getTeacherWorkspace(teacher);

    const configs = (db.admit_card_configs || []).filter((c) => c.academy_id === ws.academyId);
    res.json(configs.reverse());
  }
);

teacherRouter.post(
  '/admit-cards/config',
  requireAcademyFeature('id_admit_cards'),
  (req: AuthenticatedRequest, res: Response) => {
    const { exam_name, class_name, center_name, reporting_time, instructions, schedule } = req.body || {};
    if (!exam_name || !String(exam_name).trim() || !class_name || !String(class_name).trim()) {
      res.status(400).json({ error: 'Exam name and target class are required.' });
      return;
    }

    const db = getDB();
    const teacher = getTeacherProfile(req, res);
    if (!teacher) return;
    const ws = getTeacherWorkspace(teacher);

    if (!Array.isArray(db.admit_card_configs)) {
      db.admit_card_configs = [];
    }

    const cleanSchedule = Array.isArray(schedule)
      ? schedule
          .filter((row: any) => row && row.subject && String(row.subject).trim())
          .map((row: any) => ({
            subject: String(row.subject).trim(),
            date: String(row.date || '').trim(),
            time: String(row.time || '').trim(),
          }))
      : [];

    const existing = db.admit_card_configs.find(
      (c) =>
        c.academy_id === ws.academyId &&
        canonicalClass(c.class_name) === canonicalClass(class_name) &&
        normalizeStr(c.exam_name) === normalizeStr(exam_name)
    );

    const now = new Date().toISOString();
    let savedConfig: AdmitCardConfig;
    if (existing) {
      existing.center_name = center_name ? String(center_name).trim() : existing.center_name;
      existing.reporting_time = reporting_time ? String(reporting_time).trim() : existing.reporting_time;
      existing.instructions = instructions !== undefined ? String(instructions).trim() : existing.instructions;
      existing.schedule = cleanSchedule;
      existing.updated_at = now;
      savedConfig = existing;
    } else {
      savedConfig = {
        id: `admit-${Date.now()}`,
        academy_id: ws.academyId,
        exam_name: String(exam_name).trim(),
        class_name: String(class_name).trim(),
        center_name: center_name ? String(center_name).trim() : ws.academyName,
        reporting_time: reporting_time ? String(reporting_time).trim() : '09:00 AM',
        instructions: instructions ? String(instructions).trim() : '',
        schedule: cleanSchedule,
        created_by: teacher.name,
        updated_at: now,
      };
      db.admit_card_configs.push(savedConfig);
    }

    const targetStudents = db.students.filter(
      (s) =>
        ws.matchesWorkspace(s.teacher_id) &&
        s.is_active &&
        isClassMatch(savedConfig.class_name, s.class_name)
    );
    targetStudents.forEach((st, idx) => {
      if (st.user_id) {
        db.notifications.unshift({
          id: `notif-adm-${Date.now()}-${idx}`,
          user_id: st.user_id,
          title: 'Exam Admit Card Available',
          message: `Hall ticket for ${savedConfig.exam_name} (${savedConfig.class_name}) is ready in My Profile.`,
          type: 'announcement',
          is_read: false,
          created_at: now,
        });
      }
    });

    saveDB();
    res.status(201).json(savedConfig);
  }
);

// 14C. Question Bank & AI Test Generator (`ai_question_bank`)
teacherRouter.get(
  '/question-bank',
  requireAcademyFeature('ai_question_bank'),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDB();
    const teacher = getTeacherProfile(req, res);
    if (!teacher) return;
    const ws = getTeacherWorkspace(teacher);

    const subject = cleanParam(req.query.subject);
    const chapter = cleanParam(req.query.chapter);
    const difficulty = cleanParam(req.query.difficulty);
    const className = cleanParam(req.query.class_name);
    const search = cleanParam(req.query.search);

    let items = (db.question_bank || []).filter((q) => q.academy_id === ws.academyId);
    if (subject && normalizeStr(subject) !== 'all') {
      items = items.filter((q) => normalizeStr(q.subject) === normalizeStr(subject));
    }
    if (chapter) {
      items = items.filter((q) => normalizeStr(q.chapter).includes(normalizeStr(chapter)));
    }
    if (difficulty && normalizeStr(difficulty) !== 'all') {
      items = items.filter((q) => normalizeStr(q.difficulty) === normalizeStr(difficulty));
    }
    if (className && !isAllClasses(className)) {
      items = items.filter((q) => isClassMatch(q.class_name, className));
    }
    if (search) {
      const s = search.toLowerCase();
      items = items.filter(
        (q) =>
          q.question_text.toLowerCase().includes(s) ||
          (q.chapter || '').toLowerCase().includes(s) ||
          (q.subject || '').toLowerCase().includes(s)
      );
    }

    res.json([...items].reverse());
  }
);

teacherRouter.post(
  '/question-bank',
  requireAcademyFeature('ai_question_bank'),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDB();
    const teacher = getTeacherProfile(req, res);
    if (!teacher) return;
    const ws = getTeacherWorkspace(teacher);

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [req.body];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'At least one question is required.' });
      return;
    }

    if (!Array.isArray(db.question_bank)) {
      db.question_bank = [];
    }

    const now = new Date().toISOString();
    const added: QuestionBankItem[] = [];

    rawItems.forEach((raw: any, idx: number) => {
      if (!raw?.question_text || !raw?.option_a || !raw?.option_b) return;
      const correctOpt = String(raw.correct_option || 'A').trim().toUpperCase();
      const item: QuestionBankItem = {
        id: `qb-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        academy_id: ws.academyId,
        teacher_id: teacher.id,
        subject: String(raw.subject || 'General').trim(),
        chapter: String(raw.chapter || 'General Chapter').trim(),
        class_name: String(raw.class_name || 'All Classes').trim(),
        difficulty: raw.difficulty === 'easy' || raw.difficulty === 'hard' ? raw.difficulty : 'medium',
        question_text: String(raw.question_text).trim(),
        option_a: String(raw.option_a).trim(),
        option_b: String(raw.option_b).trim(),
        option_c: String(raw.option_c || 'None of these').trim(),
        option_d: String(raw.option_d || 'All of these').trim(),
        correct_option: ['A', 'B', 'C', 'D'].includes(correctOpt) ? (correctOpt as 'A' | 'B' | 'C' | 'D') : 'A',
        positive_marks: Number(raw.positive_marks) || 4,
        negative_marks: raw.negative_marks !== undefined ? Number(raw.negative_marks) : 1,
        explanation: raw.explanation ? String(raw.explanation).trim() : '',
        created_by_name: teacher.name,
        created_at: now,
      };
      db.question_bank.push(item);
      added.push(item);
    });

    if (added.length === 0) {
      res.status(400).json({ error: 'Valid question_text, option_a, and option_b are required.' });
      return;
    }

    saveDB();
    res.status(201).json({ added, count: added.length });
  }
);

teacherRouter.delete(
  '/question-bank/:id',
  requireAcademyFeature('ai_question_bank'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const db = getDB();
    const teacher = getTeacherProfile(req, res);
    if (!teacher) return;
    const ws = getTeacherWorkspace(teacher);

    const idx = (db.question_bank || []).findIndex((q) => q.id === id && q.academy_id === ws.academyId);
    if (idx === -1) {
      res.status(404).json({ error: 'Question bank item not found.' });
      return;
    }

    db.question_bank.splice(idx, 1);
    saveDB();
    res.json({ success: true });
  }
);

teacherRouter.post(
  '/tests/ai-generate',
  requireAcademyFeature('ai_question_bank'),
  async (req: AuthenticatedRequest, res: Response) => {
    const { topic, subject, class_name, difficulty, count, positive_marks, negative_marks, save_to_bank } =
      req.body || {};

    if (!topic || !String(topic).trim() || !subject || !String(subject).trim()) {
      res.status(400).json({ error: 'Topic and subject are required to generate questions.' });
      return;
    }

    const teacher = getTeacherProfile(req, res);
    if (!teacher) return;
    const ws = getTeacherWorkspace(teacher);

    const safeCount = Math.min(Math.max(Number(count) || 5, 1), 15);
    const safeDiff = difficulty === 'easy' || difficulty === 'hard' ? difficulty : 'medium';
    const posMarks = Number(positive_marks) || 4;
    const negMarks = negative_marks !== undefined ? Number(negative_marks) : 1;

    try {
      const normalizedQuestions = generateSmartQuestionsOffline({
        topic: String(topic).trim(),
        subject: String(subject).trim(),
        class_name: String(class_name || 'Class 10').trim(),
        difficulty: safeDiff,
        count: safeCount,
        positive_marks: posMarks,
        negative_marks: negMarks,
      });

      let savedToBankCount = 0;
      if (save_to_bank) {
        const db = getDB();
        if (!Array.isArray(db.question_bank)) {
          db.question_bank = [];
        }
        const now = new Date().toISOString();
        normalizedQuestions.forEach((q, idx) => {
          db.question_bank.push({
            id: `qb-ai-${Date.now()}-${idx}`,
            academy_id: ws.academyId,
            teacher_id: teacher.id,
            subject: String(subject).trim(),
            chapter: String(topic).trim(),
            class_name: String(class_name || 'All Classes').trim(),
            difficulty: safeDiff,
            question_text: q.question_text,
            option_a: q.option_a,
            option_b: q.option_b,
            option_c: q.option_c,
            option_d: q.option_d,
            correct_option: q.correct_option,
            positive_marks: posMarks,
            negative_marks: negMarks,
            explanation: q.explanation,
            created_by_name: `${teacher.name} (Smart Generator)`,
            created_at: now,
          });
          savedToBankCount++;
        });
        saveDB();
      }

      res.json({
        questions: normalizedQuestions,
        saved_to_bank_count: savedToBankCount,
      });
    } catch (err: any) {
      console.error('Smart question generation failed:', err);
      res.status(500).json({
        error: err?.message || 'Unable to generate questions right now. Please try again.',
      });
    }
  }
);

// 14D. Student Leave & PTM Management (`leave_ptm`)
teacherRouter.get(
  '/leaves',
  requireAcademyFeature('leave_ptm'),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDB();
    const teacher = getTeacherProfile(req, res);
    if (!teacher) return;
    const ws = getTeacherWorkspace(teacher);

    const leaves = (db.leave_requests || [])
      .filter((l) => l.academy_id === ws.academyId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    res.json(leaves);
  }
);

teacherRouter.patch(
  '/leaves/:id',
  requireAcademyFeature('leave_ptm'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { status, teacher_remarks } = req.body || {};
    if (status !== 'approved' && status !== 'rejected') {
      res.status(400).json({ error: 'Status must be "approved" or "rejected".' });
      return;
    }

    const db = getDB();
    const teacher = getTeacherProfile(req, res);
    if (!teacher) return;
    const ws = getTeacherWorkspace(teacher);

    const leave = (db.leave_requests || []).find((l) => l.id === id && l.academy_id === ws.academyId);
    if (!leave) {
      res.status(404).json({ error: 'Leave application not found.' });
      return;
    }

    leave.status = status;
    leave.teacher_remarks = teacher_remarks ? String(teacher_remarks).trim() : '';
    leave.reviewed_by = teacher.name;
    leave.reviewed_at = new Date().toISOString();

    const student = db.students.find((s) => s.id === leave.student_id);
    if (student?.user_id) {
      db.notifications.unshift({
        id: `notif-lv-${Date.now()}`,
        user_id: student.user_id,
        title: `Leave Application ${status === 'approved' ? 'Approved' : 'Rejected'}`,
        message: `Your leave (${leave.from_date} to ${leave.to_date}) was ${status} by ${teacher.name}.${
          leave.teacher_remarks ? ` Note: ${leave.teacher_remarks}` : ''
        }`,
        type: 'announcement',
        is_read: false,
        created_at: new Date().toISOString(),
      });
    }

    saveDB();
    res.json({ success: true, leave });
  }
);

teacherRouter.get(
  '/ptm',
  requireAcademyFeature('leave_ptm'),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDB();
    const teacher = getTeacherProfile(req, res);
    if (!teacher) return;
    const ws = getTeacherWorkspace(teacher);

    const list = (db.ptm_schedules || [])
      .filter((p) => p.academy_id === ws.academyId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    res.json(list);
  }
);

teacherRouter.post(
  '/ptm',
  requireAcademyFeature('leave_ptm'),
  (req: AuthenticatedRequest, res: Response) => {
    const { title, meeting_date, time_slot, mode, meeting_link, location, class_name, target_student_id, notes } =
      req.body || {};

    if (!title || !String(title).trim() || !meeting_date || !time_slot) {
      res.status(400).json({ error: 'PTM title, date, and time slot are required.' });
      return;
    }

    const db = getDB();
    const teacher = getTeacherProfile(req, res);
    if (!teacher) return;
    const ws = getTeacherWorkspace(teacher);

    if (!Array.isArray(db.ptm_schedules)) {
      db.ptm_schedules = [];
    }

    const targetStudent = target_student_id
      ? db.students.find((s) => s.id === target_student_id && ws.matchesWorkspace(s.teacher_id))
      : undefined;

    const ptm: PtmSchedule = {
      id: `ptm-${Date.now()}`,
      academy_id: ws.academyId,
      teacher_id: teacher.id,
      teacher_name: teacher.name,
      title: String(title).trim(),
      meeting_date: String(meeting_date).trim(),
      time_slot: String(time_slot).trim(),
      mode: mode === 'online' ? 'online' : 'offline',
      meeting_link: meeting_link ? String(meeting_link).trim() : undefined,
      location: location ? String(location).trim() : undefined,
      class_name: class_name ? String(class_name).trim() : undefined,
      target_student_id: targetStudent?.id,
      target_student_name: targetStudent?.name,
      notes: notes ? String(notes).trim() : undefined,
      created_at: new Date().toISOString(),
    };

    db.ptm_schedules.push(ptm);

    const recipients = db.students.filter((s) => {
      if (!ws.matchesWorkspace(s.teacher_id) || !s.is_active) return false;
      if (ptm.target_student_id) return s.id === ptm.target_student_id;
      if (ptm.class_name && !isAllClasses(ptm.class_name)) return isClassMatch(ptm.class_name, s.class_name);
      return true;
    });

    const now = new Date().toISOString();
    recipients.forEach((st, idx) => {
      if (st.user_id) {
        db.notifications.unshift({
          id: `notif-ptm-${Date.now()}-${idx}`,
          user_id: st.user_id,
          title: 'Parent-Teacher Meeting Scheduled',
          message: `${ptm.title} on ${ptm.meeting_date} (${ptm.time_slot}) • ${ptm.mode.toUpperCase()}`,
          type: 'announcement',
          is_read: false,
          created_at: now,
        });
      }
    });

    saveDB();
    res.status(201).json(ptm);
  }
);

teacherRouter.delete(
  '/ptm/:id',
  requireAcademyFeature('leave_ptm'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const db = getDB();
    const teacher = getTeacherProfile(req, res);
    if (!teacher) return;
    const ws = getTeacherWorkspace(teacher);

    const idx = (db.ptm_schedules || []).findIndex((p) => p.id === id && p.academy_id === ws.academyId);
    if (idx === -1) {
      res.status(404).json({ error: 'PTM schedule not found.' });
      return;
    }

    db.ptm_schedules.splice(idx, 1);
    saveDB();
    res.json({ success: true });
  }
);

// Helper to build Parent Weekly Summary metrics for one student
function buildStudentWeeklySummary(student: StudentProfile, ws: ReturnType<typeof getTeacherWorkspace>) {
  const db = getDB();
  const nowMs = Date.now();
  const sevenDaysAgoMs = nowMs - 7 * 24 * 60 * 60 * 1000;

  const allAtt = db.attendance.filter((a) => a.student_id === student.id);
  const presentTotal = allAtt.filter((a) => a.status === 'present').length;
  const attendancePct = allAtt.length > 0 ? Math.round((presentTotal / allAtt.length) * 100) : 0;

  const weeklyAtt = allAtt.filter((a) => new Date(a.date).getTime() >= sevenDaysAgoMs);
  const weeklyPresent = weeklyAtt.filter((a) => a.status === 'present').length;

  const classAssignments = db.assignments.filter(
    (a) => ws.matchesWorkspace(a.teacher_id) && isClassMatch(a.class_name, student.class_name)
  );
  const submissions = db.assignment_submissions.filter((s) => s.student_id === student.id);

  const studentMarks = db.marks
    .filter((m) => m.student_id === student.id)
    .sort((a, b) => new Date(b.exam_date).getTime() - new Date(a.exam_date).getTime());
  const avgMarksPct =
    studentMarks.length > 0
      ? Math.round(studentMarks.reduce((acc, m) => acc + (m.percentage || 0), 0) / studentMarks.length)
      : 0;

  const testResults = db.test_results
    .filter((r) => r.student_id === student.id)
    .sort(
      (a, b) =>
        new Date(b.attempted_at || b.completed_at || 0).getTime() -
        new Date(a.attempted_at || a.completed_at || 0).getTime()
    );
  const cbtAvgPct =
    testResults.length > 0
      ? Math.round(testResults.reduce((acc, r) => acc + (r.percentage || 0), 0) / testResults.length)
      : 0;

  // Compute rank on latest attempted test dynamically across classmates
  let latestRank: number | null = null;
  if (testResults[0]) {
    const testId = testResults[0].test_id;
    const classmatesResults = db.test_results
      .filter((r) => r.test_id === testId)
      .sort((a, b) => (b.marks_obtained ?? b.score_obtained ?? 0) - (a.marks_obtained ?? a.score_obtained ?? 0));
    const idx = classmatesResults.findIndex((r) => r.student_id === student.id);
    latestRank = idx >= 0 ? idx + 1 : testResults[0].rank || 1;
  }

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
    attendance_percentage: attendancePct,
    weekly_present: weeklyPresent,
    weekly_total: weeklyAtt.length,
    assignments_completed: submissions.length,
    assignments_total: classAssignments.length,
    avg_marks_percentage: avgMarksPct,
    cbt_avg_percentage: cbtAvgPct,
    latest_rank: latestRank,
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
}

// 14E. Parent View & Weekly Summary Dispatch (`parent_weekly_report`)
teacherRouter.get(
  '/parent-reports',
  requireAcademyFeature('parent_weekly_report'),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDB();
    const teacher = getTeacherProfile(req, res);
    if (!teacher) return;
    const ws = getTeacherWorkspace(teacher);
    const className = cleanParam(req.query.class_name);

    const students = db.students.filter(
      (s) =>
        ws.matchesWorkspace(s.teacher_id) &&
        s.is_active &&
        (!className || isAllClasses(className) || isClassMatch(className, s.class_name))
    );

    const reports = students.map((s) => buildStudentWeeklySummary(s, ws));
    const sp = teacher.school_profile;
    res.json({
      reports,
      school: {
        academy_name: ws.academyName,
        academy_logo: ws.academyLogo,
        academy_code: ws.academyCode,
        principal_name: sp?.principal_name || '',
        branding_accent_color: sp?.branding_accent_color || '',
        principal_signature_png: sp?.principal_signature_png || '',
        official_stamp_png: sp?.official_stamp_png || '',
        watermark_text: sp?.watermark_text || '',
      },
    });
  }
);

teacherRouter.post(
  '/parent-reports/:studentId/send-email',
  requireAcademyFeature('parent_weekly_report'),
  async (req: AuthenticatedRequest, res: Response) => {
    const { studentId } = req.params;
    const { parent_email, custom_note } = req.body || {};

    const db = getDB();
    const teacher = getTeacherProfile(req, res);
    if (!teacher) return;
    const ws = getTeacherWorkspace(teacher);

    const student = db.students.find(
      (s) => (s.id === studentId || s.student_id === studentId) && ws.matchesWorkspace(s.teacher_id)
    );
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const summary = buildStudentWeeklySummary(student, ws);
    const recipient =
      (parent_email && String(parent_email).trim()) || student.email || '';

    const subject = `[${ws.academyName}] Weekly Progress Report: ${summary.student_name} (${summary.class_name})`;
    const summaryText = [
      `${ws.academyName} — Weekly Student Progress Report`,
      `Student: ${summary.student_name} (${summary.student_id}, Roll #${summary.roll_number})`,
      `Class: ${summary.class_name} - Sec ${summary.section}`,
      `Parent/Guardian: ${summary.parent_name}`,
      '',
      `• Overall Attendance: ${summary.attendance_percentage}% (Last 7 days: ${summary.weekly_present}/${summary.weekly_total})`,
      `• Homework Completed: ${summary.assignments_completed} / ${summary.assignments_total}`,
      `• Average Academic Marks: ${summary.avg_marks_percentage}%`,
      `• CBT Test Average: ${summary.cbt_avg_percentage}%${summary.latest_rank ? ` (Latest Class Rank: #${summary.latest_rank})` : ''}`,
      custom_note ? `\nTeacher Note: ${String(custom_note).trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const host = process.env.SMTP_HOST;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    const port = parseInt(process.env.SMTP_PORT || '587', 10);

    if (!host || !user || !pass || !recipient || !recipient.includes('@')) {
      res.json({
        status: 'preview_only',
        reason: !recipient || !recipient.includes('@')
          ? 'No valid parent/student email address entered.'
          : 'SMTP email server is not configured in environment. Download the PDF or copy the summary text to share via WhatsApp/Email.',
        recipient,
        subject,
        summary_text: summaryText,
      });
      return;
    }

    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });
      await transporter.sendMail({
        from: `"${ws.academyName}" <${user}>`,
        to: recipient,
        subject,
        text: summaryText,
      });
      res.json({
        status: 'sent',
        recipient,
        subject,
        summary_text: summaryText,
      });
    } catch (err: any) {
      res.status(502).json({
        error: err?.message || 'Failed to dispatch email via SMTP server.',
      });
    }
  }
);

// 14F. CBT Test Rank, Leaderboard & Weak-Topic Analysis (`cbt_rank_analytics`)
teacherRouter.get(
  '/tests/:id/analytics',
  requireAcademyFeature('cbt_rank_analytics'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const db = getDB();
    const teacher = getTeacherProfile(req, res);
    if (!teacher) return;
    const ws = getTeacherWorkspace(teacher);

    const test = db.tests.find((t) => t.id === id && ws.matchesWorkspace(t.teacher_id));
    if (!test) {
      res.status(404).json({ error: 'Test not found.' });
      return;
    }

    const questions = db.test_questions.filter((q) => q.test_id === id);
    const results = db.test_results.filter((r) => r.test_id === id);

    const ranked = [...results]
      .sort((a, b) => {
        const diff = (b.marks_obtained ?? b.score_obtained ?? 0) - (a.marks_obtained ?? a.score_obtained ?? 0);
        if (diff !== 0) return diff;
        return (b.accuracy || 0) - (a.accuracy || 0);
      })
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

    const topperScore = ranked[0]?.marks_obtained ?? 0;
    const topperPercentage = ranked[0]?.percentage ?? 0;
    const avgPercentage =
      ranked.length > 0 ? Math.round(ranked.reduce((acc, r) => acc + r.percentage, 0) / ranked.length) : 0;
    const passCount = ranked.filter((r) => r.percentage >= 40).length;

    // Topic / Section-level class accuracy
    const sectionMap = new Map<string, { section: string; correct: number; total_attempts: number }>();
    questions.forEach((q, idx) => {
      const sec = q.section || test.subject || 'General';
      if (!sectionMap.has(sec)) {
        sectionMap.set(sec, { section: sec, correct: 0, total_attempts: 0 });
      }
      const bucket = sectionMap.get(sec)!;
      results.forEach((r) => {
        bucket.total_attempts += 1;
        const ans = (r.student_answers?.[q.id] || r.student_answers?.[String(idx)] || '').toUpperCase();
        if (ans && ans === (q.correct_option || '').toUpperCase()) {
          bucket.correct += 1;
        }
      });
    });

    const sectionAnalytics = Array.from(sectionMap.values())
      .map((item) => ({
        section: item.section,
        accuracy_percentage:
          item.total_attempts > 0 ? Math.round((item.correct / item.total_attempts) * 100) : 0,
        correct_responses: item.correct,
        total_responses: item.total_attempts,
      }))
      .sort((a, b) => a.accuracy_percentage - b.accuracy_percentage);

    res.json({
      test,
      participants: ranked.length,
      topper_score: topperScore,
      topper_percentage: topperPercentage,
      average_percentage: avgPercentage,
      pass_rate: ranked.length > 0 ? Math.round((passCount / ranked.length) * 100) : 0,
      leaderboard: ranked,
      section_analytics: sectionAnalytics,
    });
  }
);

function getTeacherCommunityClasses(academyId: string): string[] {
  const db = getDB();
  const academyTeachers = new Set<string>([academyId]);
  db.teachers
    .filter((t) => (t.academy_id || t.id) === academyId)
    .forEach((t) => academyTeachers.add(t.id));

  const set = new Set<string>(['General', ...Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`)]);
  db.classes
    .filter((c) => academyTeachers.has(c.teacher_id))
    .forEach((c) => c.name && set.add(c.name));
  db.students
    .filter((s) => academyTeachers.has(s.teacher_id))
    .forEach((s) => s.class_name && set.add(s.class_name));
  (db.community_posts || [])
    .filter((p) => p.academy_id === academyId)
    .forEach((p) => p.class_name && set.add(p.class_name));

  return Array.from(set);
}

// 15. PW-Style Peer Student Community Oversight & Participation (Teachers see ALL classes in their school)
teacherRouter.get('/community', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const classFilter = cleanParam(req.query.class_name);
  const categoryFilter = cleanParam(req.query.category);
  const search = cleanParam(req.query.search)?.toLowerCase();

  let posts = (db.community_posts || []).filter((p) => p.academy_id === ws.academyId);

  if (classFilter && classFilter !== 'all') {
    posts = posts.filter((p) => normalizeStr(p.class_name) === normalizeStr(classFilter));
  }
  if (categoryFilter && categoryFilter !== 'all') {
    posts = posts.filter((p) => p.category === categoryFilter);
  }
  if (search) {
    posts = posts.filter(
      (p) =>
        (p.title || '').toLowerCase().includes(search) ||
        (p.content || '').toLowerCase().includes(search) ||
        (p.author_name || '').toLowerCase().includes(search)
    );
  }

  posts = [...posts].sort((a, b) => {
    if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) {
      return a.is_pinned ? -1 : 1;
    }
    return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
  });

  res.json({
    academy_id: ws.academyId,
    academy_name: ws.academyName,
    default_class: 'General',
    classes: getTeacherCommunityClasses(ws.academyId),
    posts,
  });
});

teacherRouter.post('/community', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const body = req.body || {};
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  const attachments = Array.isArray(body.attachments) ? body.attachments : [];

  if (!title && !content && attachments.length === 0 && !body.poll) {
    res.status(400).json({ error: 'Please write a message, attach a file, or add a poll.' });
    return;
  }

  let sanitizedPoll = null;
  if (body.poll && typeof body.poll.question === 'string' && Array.isArray(body.poll.options)) {
    const cleanOpts = body.poll.options
      .map((o: any, idx: number) => ({
        id: typeof o?.id === 'string' && o.id ? o.id : `opt-${Date.now()}-${idx}`,
        text: String(o?.text || '').trim(),
        votes: [],
      }))
      .filter((o: any) => o.text.length > 0)
      .slice(0, 6);
    if (body.poll.question.trim() && cleanOpts.length >= 2) {
      sanitizedPoll = {
        question: body.poll.question.trim(),
        options: cleanOpts,
      };
    }
  }

  const now = new Date().toISOString();
  const newPost: CommunityPost = {
    id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    academy_id: ws.academyId,
    academy_name: ws.academyName,
    class_name: typeof body.class_name === 'string' && body.class_name.trim() ? body.class_name.trim() : 'General',
    author_id: teacher.id,
    author_user_id: req.user?.userId || teacher.user_id || teacher.id,
    author_name: teacher.name || 'Faculty',
    author_role: 'TEACHER',
    author_photo: teacher.profile_photo || '',
    author_subject: teacher.subject || 'Faculty',
    category: body.category || 'notes_share',
    title: title || 'Faculty Study Note',
    content,
    attachments,
    poll: sanitizedPoll,
    is_pinned: Boolean(body.is_pinned),
    is_locked: false,
    is_solved: false,
    helpful_by: [],
    replies: [],
    created_at: now,
    updated_at: now,
  };

  if (!Array.isArray(db.community_posts)) db.community_posts = [];
  db.community_posts.unshift(newPost);
  saveDB();

  res.status(201).json(newPost);
});

teacherRouter.post('/community/:postId/reply', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const post = (db.community_posts || []).find(
    (p) => p.id === req.params.postId && p.academy_id === ws.academyId
  );
  if (!post) {
    res.status(404).json({ error: 'Community post not found.' });
    return;
  }

  const body = req.body || {};
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  const attachments = Array.isArray(body.attachments) ? body.attachments : [];
  if (!content && attachments.length === 0) {
    res.status(400).json({ error: 'Reply content or attachment is required.' });
    return;
  }

  const reply: CommunityReply = {
    id: `cmr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    post_id: post.id,
    author_id: teacher.id,
    author_user_id: req.user?.userId || teacher.user_id || teacher.id,
    author_name: teacher.name || 'Faculty',
    author_role: 'TEACHER',
    author_photo: teacher.profile_photo || '',
    author_subject: teacher.subject || 'Faculty',
    content,
    attachments,
    created_at: new Date().toISOString(),
  };

  if (!Array.isArray(post.replies)) post.replies = [];
  post.replies.push(reply);
  post.updated_at = reply.created_at;
  saveDB();

  res.status(201).json(reply);
});

teacherRouter.post('/community/:postId/helpful', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const post = (db.community_posts || []).find(
    (p) => p.id === req.params.postId && p.academy_id === ws.academyId
  );
  if (!post) {
    res.status(404).json({ error: 'Community post not found.' });
    return;
  }

  const actorId = req.user?.userId || teacher.id;
  if (!Array.isArray(post.helpful_by)) post.helpful_by = [];
  const idx = post.helpful_by.indexOf(actorId);
  let hasMarked = false;
  if (idx >= 0) {
    post.helpful_by.splice(idx, 1);
  } else {
    post.helpful_by.push(actorId);
    hasMarked = true;
  }
  saveDB();

  res.json({ helpful_by: post.helpful_by, count: post.helpful_by.length, hasMarked });
});

teacherRouter.post('/community/:postId/vote', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const post = (db.community_posts || []).find(
    (p) => p.id === req.params.postId && p.academy_id === ws.academyId
  );
  if (!post || !post.poll) {
    res.status(404).json({ error: 'Poll not found.' });
    return;
  }

  const optionId = String(req.body?.optionId || '');
  const voterId = req.user?.userId || teacher.id;
  const targetOption = post.poll.options.find((o) => o.id === optionId);
  if (!targetOption) {
    res.status(400).json({ error: 'Invalid poll option.' });
    return;
  }

  post.poll.options.forEach((o) => {
    o.votes = (o.votes || []).filter((id) => id !== voterId);
  });
  targetOption.votes.push(voterId);
  saveDB();

  res.json({ poll: post.poll });
});

teacherRouter.patch('/community/:postId/moderate', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const post = (db.community_posts || []).find(
    (p) => p.id === req.params.postId && p.academy_id === ws.academyId
  );
  if (!post) {
    res.status(404).json({ error: 'Community post not found.' });
    return;
  }

  const { is_pinned, is_locked, is_solved } = req.body || {};
  if (typeof is_pinned === 'boolean') post.is_pinned = is_pinned;
  if (typeof is_locked === 'boolean') post.is_locked = is_locked;
  if (typeof is_solved === 'boolean') post.is_solved = is_solved;
  post.updated_at = new Date().toISOString();
  saveDB();

  res.json(post);
});

teacherRouter.delete('/community/:postId', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const idx = (db.community_posts || []).findIndex(
    (p) => p.id === req.params.postId && p.academy_id === ws.academyId
  );
  if (idx < 0) {
    res.status(404).json({ error: 'Community post not found.' });
    return;
  }

  db.community_posts.splice(idx, 1);
  saveDB();
  res.json({ success: true });
});

teacherRouter.delete('/community/:postId/replies/:replyId', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const post = (db.community_posts || []).find(
    (p) => p.id === req.params.postId && p.academy_id === ws.academyId
  );
  if (!post) {
    res.status(404).json({ error: 'Community post not found.' });
    return;
  }

  post.replies = (post.replies || []).filter((r) => r.id !== req.params.replyId);
  saveDB();
  res.json({ success: true });
});

// 16. Per-Class School Photo Gallery & Authorized Teacher Upload Controls
function canTeacherUploadGallery(t: TeacherProfile, academyId: string): boolean {
  return Boolean(
    t.can_upload_gallery ||
      t.is_owner ||
      t.id === academyId ||
      t.role_in_academy === 'HEAD_TEACHER' ||
      isSuperAdminEmail(t.email)
  );
}

teacherRouter.patch('/staff/:id/gallery-permission', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const actor = getTeacherProfile(req, res);
  if (!actor) return;
  const ws = getTeacherWorkspace(actor);

  const actorCanManage =
    actor.id === ws.academyId ||
    actor.is_owner ||
    actor.role_in_academy === 'HEAD_TEACHER' ||
    isSuperAdminEmail(actor.email);

  if (!actorCanManage) {
    res.status(403).json({ error: 'Only the Head Teacher or Platform Admin can assign Gallery Upload access.' });
    return;
  }

  const target = db.teachers.find(
    (t) => t.id === req.params.id && (t.academy_id || t.id) === ws.academyId
  );
  if (!target) {
    res.status(404).json({ error: 'Faculty member not found in your school.' });
    return;
  }

  const nextVal = Boolean(req.body?.can_upload_gallery);
  target.can_upload_gallery = nextVal;
  saveDB();

  res.json({
    success: true,
    id: target.id,
    can_upload_gallery: canTeacherUploadGallery(target, ws.academyId),
    message: nextVal
      ? `${target.name} can now upload class gallery photos.`
      : `Gallery upload access paused for ${target.name}.`,
  });
});

teacherRouter.get('/gallery', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const classFilter = cleanParam(req.query.class_name);
  const categoryFilter = cleanParam(req.query.category);
  const search = cleanParam(req.query.search)?.toLowerCase();

  let photos = (db.gallery_photos || []).filter((p) => p.academy_id === ws.academyId);

  if (classFilter && classFilter !== 'all') {
    photos = photos.filter((p) => canonicalClass(p.class_name) === canonicalClass(classFilter));
  }
  if (categoryFilter && categoryFilter !== 'all') {
    photos = photos.filter((p) => p.category === categoryFilter);
  }
  if (search) {
    photos = photos.filter(
      (p) =>
        (p.title || '').toLowerCase().includes(search) ||
        (p.caption || '').toLowerCase().includes(search) ||
        (p.uploader_name || '').toLowerCase().includes(search)
    );
  }

  photos = [...photos].sort((a, b) => {
    if (Boolean(a.is_featured) !== Boolean(b.is_featured)) return a.is_featured ? -1 : 1;
    return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
  });

  const authorizedTeachers = db.teachers
    .filter((t) => (t.academy_id || t.id) === ws.academyId && canTeacherUploadGallery(t, ws.academyId))
    .map((t) => ({ id: t.id, name: t.name, subject: t.subject || 'Faculty' }));

  const canManagePermissions = Boolean(
    teacher.id === ws.academyId ||
      teacher.is_owner ||
      teacher.role_in_academy === 'HEAD_TEACHER' ||
      isSuperAdminEmail(teacher.email)
  );

  res.json({
    academy_id: ws.academyId,
    academy_name: ws.academyName,
    classes: getTeacherCommunityClasses(ws.academyId),
    can_upload: canTeacherUploadGallery(teacher, ws.academyId),
    can_manage_permissions: canManagePermissions,
    authorized_teachers: authorizedTeachers,
    photos,
  });
});

teacherRouter.post('/gallery', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  if (!canTeacherUploadGallery(teacher, ws.academyId)) {
    res.status(403).json({
      error: 'Only authorized teachers selected by your Head Teacher or Admin can upload gallery photos.',
    });
    return;
  }

  const body = req.body || {};
  const className = typeof body.class_name === 'string' && body.class_name.trim() ? body.class_name.trim() : 'General';
  const category = (typeof body.category === 'string' ? body.category : 'classroom') as GalleryPhoto['category'];
  const baseTitle = typeof body.title === 'string' ? body.title.trim() : '';
  const caption = typeof body.caption === 'string' ? body.caption.trim() : '';
  const eventDate = typeof body.event_date === 'string' && body.event_date.trim()
    ? body.event_date.trim()
    : new Date().toISOString().split('T')[0];

  const rawItems: Array<{ image_url: string; title?: string }> = Array.isArray(body.photos)
    ? body.photos.filter((x: any) => typeof x?.image_url === 'string' && x.image_url.trim())
    : typeof body.image_url === 'string' && body.image_url.trim()
    ? [{ image_url: body.image_url.trim(), title: baseTitle }]
    : [];

  if (rawItems.length === 0) {
    res.status(400).json({ error: 'Please select at least one photo to upload.' });
    return;
  }

  if (!Array.isArray(db.gallery_photos)) db.gallery_photos = [];
  const now = new Date().toISOString();
  const created: GalleryPhoto[] = rawItems.slice(0, 12).map((item, idx) => ({
    id: `gal-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    academy_id: ws.academyId,
    academy_name: ws.academyName,
    class_name: className,
    category,
    title: (item.title || baseTitle || `${className} Photo`).trim(),
    caption,
    image_url: item.image_url.trim(),
    event_date: eventDate,
    uploader_id: teacher.id,
    uploader_user_id: req.user?.userId || teacher.user_id || teacher.id,
    uploader_name: teacher.name || 'Faculty',
    uploader_role: isSuperAdminEmail(teacher.email) ? 'ADMIN' : 'TEACHER',
    uploader_subject: teacher.subject || 'Faculty',
    is_featured: Boolean(body.is_featured),
    liked_by: [],
    created_at: now,
  }));

  db.gallery_photos.unshift(...created);
  saveDB();

  res.status(201).json({ photos: created, count: created.length });
});

teacherRouter.post('/gallery/:photoId/like', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const photo = (db.gallery_photos || []).find(
    (p) => p.id === req.params.photoId && p.academy_id === ws.academyId
  );
  if (!photo) {
    res.status(404).json({ error: 'Gallery photo not found.' });
    return;
  }

  const actorId = req.user?.userId || teacher.id;
  if (!Array.isArray(photo.liked_by)) photo.liked_by = [];
  const idx = photo.liked_by.indexOf(actorId);
  let liked = false;
  if (idx >= 0) {
    photo.liked_by.splice(idx, 1);
  } else {
    photo.liked_by.push(actorId);
    liked = true;
  }
  saveDB();
  res.json({ liked_by: photo.liked_by, count: photo.liked_by.length, liked });
});

teacherRouter.patch('/gallery/:photoId/feature', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  if (!canTeacherUploadGallery(teacher, ws.academyId)) {
    res.status(403).json({ error: 'Only authorized gallery teachers can highlight photos.' });
    return;
  }

  const photo = (db.gallery_photos || []).find(
    (p) => p.id === req.params.photoId && p.academy_id === ws.academyId
  );
  if (!photo) {
    res.status(404).json({ error: 'Gallery photo not found.' });
    return;
  }

  photo.is_featured = typeof req.body?.is_featured === 'boolean' ? req.body.is_featured : !photo.is_featured;
  saveDB();
  res.json(photo);
});

teacherRouter.delete('/gallery/:photoId', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const idx = (db.gallery_photos || []).findIndex(
    (p) => p.id === req.params.photoId && p.academy_id === ws.academyId
  );
  if (idx < 0) {
    res.status(404).json({ error: 'Gallery photo not found.' });
    return;
  }

  const target = db.gallery_photos[idx];
  const isOwnerOrAdmin =
    teacher.id === ws.academyId ||
    teacher.is_owner ||
    teacher.role_in_academy === 'HEAD_TEACHER' ||
    isSuperAdminEmail(teacher.email);

  if (!isOwnerOrAdmin && target.uploader_id !== teacher.id) {
    res.status(403).json({ error: 'You can only remove photos you uploaded.' });
    return;
  }

  db.gallery_photos.splice(idx, 1);
  saveDB();
  res.json({ success: true });
});

// 19. Student Streaks, Class-Wise Badges (Teacher Exclusive) & School Leaderboard
function getAcademyLeaderboardScope(teacher: TeacherProfile) {
  const db = getDB();
  const ws = getTeacherWorkspace(teacher);
  const academyTeachers = new Set<string>([ws.academyId]);
  db.teachers
    .filter((t) => (t.academy_id || t.id) === ws.academyId)
    .forEach((t) => academyTeachers.add(t.id));

  const students = db.students.filter(
    (s) => s.is_active !== false && academyTeachers.has(s.teacher_id)
  );
  const studentIds = new Set(students.map((s) => s.id));
  const attendance = db.attendance.filter((a) => studentIds.has(a.student_id));
  const assignments = db.assignments.filter((a) => academyTeachers.has(a.teacher_id));
  const submissions = db.assignment_submissions.filter((s) => studentIds.has(s.student_id));
  const tests = db.tests.filter((t) => academyTeachers.has(t.teacher_id));
  const testResults = db.test_results.filter((r) => studentIds.has(r.student_id));
  const marks = db.marks.filter((m) => studentIds.has(m.student_id));
  const badgeAwards = Array.isArray(db.badge_awards)
    ? db.badge_awards.filter((b) => b.academy_id === ws.academyId)
    : [];

  const classSet = new Set<string>();
  db.classes
    .filter((c) => academyTeachers.has(c.teacher_id))
    .forEach((c) => c.name && classSet.add(c.name));
  students.forEach((s) => s.class_name && classSet.add(s.class_name));
  badgeAwards.forEach((b) => b.class_name && classSet.add(b.class_name));

  const classes = Array.from(classSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const schoolLeaderboard = buildStudentLeaderboardEntries({
    academyId: ws.academyId,
    students,
    attendance,
    assignments,
    submissions,
    tests,
    testResults,
    marks,
    badgeAwards,
  });

  return { ws, classes, students, badgeAwards, schoolLeaderboard };
}

teacherRouter.get('/leaderboard', (req: AuthenticatedRequest, res: Response) => {
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;

  const { ws, classes, badgeAwards, schoolLeaderboard } = getAcademyLeaderboardScope(teacher);
  const requestedClass = cleanParam(req.query.class_name);
  const selectedClass =
    (requestedClass && classes.find((c) => isSameClassName(c, requestedClass))) ||
    requestedClass ||
    classes[0] ||
    'Class 10';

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

  res.json({
    academy_id: ws.academyId,
    academy_name: ws.academyName,
    can_manage_badges: true,
    classes,
    selected_class: selectedClass,
    presets: BADGE_PRESETS,
    class_leaderboard: classLeaderboard,
    class_badge_holders: classBadgeHolders,
    class_badge_history: classBadgeHistory,
    school_leaderboard: schoolLeaderboard,
    school_badge_holders: schoolBadgeHolders,
  });
});

teacherRouter.post('/badges', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;

  const { ws, students } = getAcademyLeaderboardScope(teacher);
  const body = req.body || {};
  const studentId = String(body.student_id || '').trim();
  const badgeKey = (String(body.badge_key || 'custom').trim() as BadgeCategory) || 'custom';
  const preset = BADGE_PRESETS.find((p) => p.key === badgeKey);
  const badgeTitle = String(body.badge_title || preset?.title || 'Achievement Badge').trim();
  const reason = String(body.reason || preset?.defaultReason || '').trim();

  if (!studentId || !badgeTitle || !reason) {
    res.status(400).json({ error: 'Student, badge title, and reason are required.' });
    return;
  }

  const targetStudent = students.find((s) => s.id === studentId || s.student_id === studentId);
  if (!targetStudent) {
    res.status(404).json({ error: 'Student not found in your school.' });
    return;
  }

  const targetClass = String(body.class_name || targetStudent.class_name || 'Class 10').trim();
  if (!Array.isArray(db.badge_awards)) db.badge_awards = [];

  const nowIso = new Date().toISOString();
  const shouldReplace = Boolean(body.replace_previous) || badgeKey === 'class_topper';

  if (shouldReplace) {
    archivePreviousHoldersIfNeeded(db.badge_awards, {
      academyId: ws.academyId,
      className: targetClass,
      badgeKey,
      badgeTitle,
      newStudentId: targetStudent.id,
      newStudentName: targetStudent.name,
      singletonOnly: true,
      nowIso,
    });
  }

  const newAward: StudentBadgeAward = {
    id: `bdg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    academy_id: ws.academyId,
    class_name: targetStudent.class_name || targetClass,
    batch_name: targetStudent.batch_name || targetStudent.batch,
    badge_key: badgeKey,
    badge_title: badgeTitle,
    badge_icon: preset?.icon || 'star',
    student_id: targetStudent.id,
    student_code: targetStudent.student_id,
    student_name: targetStudent.name,
    student_photo: targetStudent.profile_photo || '',
    reason,
    metric_value: typeof body.metric_value === 'string' ? body.metric_value.trim() : undefined,
    is_current: true,
    is_auto: false,
    awarded_by_id: teacher.id,
    awarded_by_name: teacher.name || 'Faculty',
    awarded_at: nowIso,
  };

  db.badge_awards.unshift(newAward);
  saveDB();
  res.status(201).json(newAward);
});

teacherRouter.post('/badges/sync-class', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;

  const { ws, classes, schoolLeaderboard } = getAcademyLeaderboardScope(teacher);
  const requestedClass = cleanParam(req.body?.class_name) || classes[0];
  if (!requestedClass) {
    res.status(400).json({ error: 'Please select a class to evaluate milestones.' });
    return;
  }

  if (!Array.isArray(db.badge_awards)) db.badge_awards = [];
  const classEntries = rankClassEntries(schoolLeaderboard, requestedClass);
  const result = syncClassMilestoneBadges({
    allAwards: db.badge_awards,
    academyId: ws.academyId,
    className: requestedClass,
    classEntries,
    teacherId: teacher.id,
    teacherName: teacher.name || 'Faculty',
  });

  saveDB();
  res.json({
    success: true,
    class_name: requestedClass,
    newly_awarded_count: result.awardedCount,
    newly_awarded: result.updatedAwards,
  });
});

teacherRouter.delete('/badges/:badgeId', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const idx = (db.badge_awards || []).findIndex(
    (b) => b.id === req.params.badgeId && b.academy_id === ws.academyId
  );
  if (idx < 0) {
    res.status(404).json({ error: 'Badge record not found.' });
    return;
  }

  const target = db.badge_awards[idx];
  const hardDelete = req.query.hard === 'true' || !target.is_current;
  if (hardDelete) {
    db.badge_awards.splice(idx, 1);
  } else {
    target.is_current = false;
    target.replaced_at = new Date().toISOString();
    target.replaced_by_student_name = `Retired by ${teacher.name || 'Teacher'}`;
  }
  saveDB();
  res.json({ success: true, archived: !hardDelete });
});

// ==========================================
// 20. Academic Year Promotion & Archive Engine
// ==========================================
teacherRouter.get('/promotion/preview', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;

  const ws = getTeacherWorkspace(teacher);
  const schoolTeachers = new Set<string>([ws.academyId, teacher.id]);
  db.teachers.forEach((t) => {
    if ((t.academy_id || t.id) === ws.academyId) schoolTeachers.add(t.id);
  });

  const schoolStudents = db.students.filter((s) => schoolTeachers.has(s.teacher_id));
  const studentIds = new Set(schoolStudents.map((s) => s.id));
  const schoolClasses = db.classes.filter((c) => schoolTeachers.has(c.teacher_id));
  const schoolMarks = db.marks.filter((m) => studentIds.has(m.student_id));
  const schoolAttendance = db.attendance.filter((a) => studentIds.has(a.student_id));
  const schoolTestResults = db.test_results.filter((r) => studentIds.has(r.student_id));
  const schoolArchives = (db.academic_archives || []).filter(
    (arc) => arc.academy_id === ws.academyId
  );

  const preview = buildPromotionPreviewData({
    students: schoolStudents,
    classes: schoolClasses,
    marks: schoolMarks,
    attendance: schoolAttendance,
    testResults: schoolTestResults,
    archives: schoolArchives,
  });

  const isHeadOrAdmin = Boolean(
    teacher.is_owner ||
      teacher.id === ws.academyId ||
      teacher.role_in_academy === 'HEAD_TEACHER' ||
      isSuperAdminEmail(teacher.email)
  );

  res.json({
    academy_id: ws.academyId,
    academy_name: ws.academyName,
    can_promote: isHeadOrAdmin,
    ...preview,
  });
});

teacherRouter.post('/promotion/execute', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;

  const ws = getTeacherWorkspace(teacher);
  const isHeadOrAdmin = Boolean(
    teacher.is_owner ||
      teacher.id === ws.academyId ||
      teacher.role_in_academy === 'HEAD_TEACHER' ||
      isSuperAdminEmail(teacher.email)
  );
  if (!isHeadOrAdmin) {
    res.status(403).json({
      error: 'Only the Head Teacher or Academy Admin can run Academic Year Promotion.',
    });
    return;
  }

  const body = req.body || {};
  const fromClass = typeof body.from_class === 'string' ? body.from_class.trim() : '';
  const toClass = typeof body.to_class === 'string' ? body.to_class.trim() : '';
  const closingAcademicYear =
    typeof body.closing_academic_year === 'string' && body.closing_academic_year.trim()
      ? body.closing_academic_year.trim()
      : '2025-2026';
  const nextAcademicYear =
    typeof body.next_academic_year === 'string' && body.next_academic_year.trim()
      ? body.next_academic_year.trim()
      : '2026-2027';

  if (!fromClass) {
    res.status(400).json({ error: 'Please choose a class (or All Eligible Classes) to promote.' });
    return;
  }

  const schoolTeachers = new Set<string>([ws.academyId, teacher.id]);
  db.teachers.forEach((t) => {
    if ((t.academy_id || t.id) === ws.academyId) schoolTeachers.add(t.id);
  });

  if (!Array.isArray(db.academic_archives)) db.academic_archives = [];
  if (!Array.isArray(db.badge_awards)) db.badge_awards = [];

  try {
    const result = executeAcademicPromotion({
      academyId: ws.academyId,
      academyName: ws.academyName,
      promotedById: teacher.id,
      promotedByName: teacher.name || 'Head Teacher',
      fromClass,
      toClass: toClass || undefined,
      closingAcademicYear,
      nextAcademicYear,
      archiveAndResetActive: body.archive_and_reset_active !== false,
      deactivateGraduated: body.deactivate_graduated !== false,
      decisions: Array.isArray(body.decisions) ? body.decisions : undefined,
      students: db.students,
      classes: db.classes,
      marks: db.marks,
      attendance: db.attendance,
      testResults: db.test_results,
      badgeAwards: db.badge_awards,
      teacherIds: schoolTeachers,
      defaultTeacherId: teacher.id,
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
            : item.decision === 'graduate'
            ? `Graduated (${closingAcademicYear} Records Archived)`
            : `Academic Year Closed (${closingAcademicYear})`,
        message: `Your ${closingAcademicYear} marks and attendance are safely stored in your Archive Records.`,
        type: 'announcement',
        reference_id: result.batch.id,
        is_read: false,
        created_at: nowIso,
      });
    }

    saveDB();
    res.status(201).json({
      success: true,
      batch: result.batch,
      message: `Promoted ${result.batch.promoted_count} student(s)${
        result.batch.graduated_count > 0 ? `, graduated ${result.batch.graduated_count}` : ''
      }${result.batch.retained_count > 0 ? `, retained ${result.batch.retained_count}` : ''}. Previous marks & attendance safely archived.`,
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Unable to execute promotion batch.' });
  }
});

teacherRouter.get('/promotion/archives', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const teacher = getTeacherProfile(req, res);
  if (!teacher) return;
  const ws = getTeacherWorkspace(teacher);

  const archives = (db.academic_archives || [])
    .filter((a) => a.academy_id === ws.academyId)
    .sort((a, b) => new Date(b.promoted_at).getTime() - new Date(a.promoted_at).getTime());

  res.json({ archives });
});






