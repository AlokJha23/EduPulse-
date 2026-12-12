import crypto from 'crypto';
import { Router, Response } from 'express';
import { getDB, saveDB, replaceDB, hydrateSchema } from '../db';
import {
  authenticateToken,
  requireSuperAdmin,
  AuthenticatedRequest,
  isSuperAdminEmail,
  getAcademyEnabledFeatures,
  hashPassword,
} from '../auth';
import { normalizeFeatureKeys, SCHOOL_FEATURES_CATALOG } from '../../src/utils/featureFlags';
import { computePlatformHealthRadar } from '../../src/utils/healthRadarEngine';
import {
  buildPromotionPreviewData,
  executeAcademicPromotion,
} from '../../src/utils/promotionEngine';
import { GalleryPhoto } from '../../src/types';

const TEMP_PASS_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const TEMP_PASS_LOWER = 'abcdefghjkmnpqrstuvwxyz';
const TEMP_PASS_DIGITS = '23456789';
const TEMP_PASS_SYMBOLS = '@#$!';
const TEMP_PASS_ALL = TEMP_PASS_UPPER + TEMP_PASS_LOWER + TEMP_PASS_DIGITS + TEMP_PASS_SYMBOLS;

function generateTemporaryPassword(length = 10): string {
  const chars: string[] = [
    TEMP_PASS_UPPER[crypto.randomInt(0, TEMP_PASS_UPPER.length)],
    TEMP_PASS_LOWER[crypto.randomInt(0, TEMP_PASS_LOWER.length)],
    TEMP_PASS_DIGITS[crypto.randomInt(0, TEMP_PASS_DIGITS.length)],
    TEMP_PASS_SYMBOLS[crypto.randomInt(0, TEMP_PASS_SYMBOLS.length)],
  ];
  for (let i = chars.length; i < length; i++) {
    chars.push(TEMP_PASS_ALL[crypto.randomInt(0, TEMP_PASS_ALL.length)]);
  }
  // Fisher-Yates cryptographic shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export const superAdminRouter = Router();

superAdminRouter.use(authenticateToken);
superAdminRouter.use(requireSuperAdmin);

interface SchoolGroupData {
  academy_id: string;
  academy_name: string;
  academy_code: string;
  academy_logo: string;
  owner_name: string;
  owner_email: string;
  owner_phone: string;
  is_active: boolean;
  school_profile: any;
  teachers: any[];
  teacher_ids: Set<string>;
  created_at: string;
}

function buildSchoolMap() {
  const db = getDB();
  const suspendedSet = new Set(Array.isArray(db.suspended_academies) ? db.suspended_academies : []);
  const map = new Map<string, SchoolGroupData>();

  for (const t of db.teachers) {
    const academyId = t.academy_id || t.id;
    let group = map.get(academyId);
    const userRec = db.users.find((u) => u.id === t.user_id);

    if (!group) {
      group = {
        academy_id: academyId,
        academy_name: t.academy_name || t.institution || 'Unnamed School',
        academy_code: t.academy_code || '',
        academy_logo: t.academy_logo || '',
        owner_name: t.name,
        owner_email: t.email,
        owner_phone: t.phone || '',
        is_active: !suspendedSet.has(academyId),
        school_profile: t.school_profile || {},
        teachers: [],
        teacher_ids: new Set<string>([academyId]),
        created_at: t.joined_at || userRec?.created_at || '',
      };
      map.set(academyId, group);
    }

    if (t.id === academyId || t.role_in_academy === 'HEAD_TEACHER' || t.is_owner) {
      group.academy_name = t.academy_name || t.institution || group.academy_name;
      group.academy_code = t.academy_code || group.academy_code;
      group.academy_logo = t.academy_logo || group.academy_logo;
      group.owner_name = t.name || group.owner_name;
      group.owner_email = t.email || group.owner_email;
      group.owner_phone = t.phone || group.owner_phone;
      if (t.school_profile) group.school_profile = t.school_profile;
    }

    if (!group.academy_logo && t.academy_logo) {
      group.academy_logo = t.academy_logo;
    }

    group.teacher_ids.add(t.id);
    group.teachers.push({
      ...t,
      is_active: userRec ? userRec.is_active !== false : true,
      created_at: userRec?.created_at || t.joined_at || '',
    });
  }

  return map;
}

// 1. Platform Overview & Activity Feed
superAdminRouter.get('/overview', (_req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const schoolMap = buildSchoolMap();
  const schools = Array.from(schoolMap.values());

  const activeSchools = schools.filter((s) => s.is_active).length;
  const suspendedSchools = schools.length - activeSchools;

  const activeStudents = db.students.filter((s) => s.is_active !== false).length;
  const inactiveStudents = db.students.length - activeStudents;

  const teacherUsers = db.users.filter((u) => u.role?.toUpperCase() === 'TEACHER');
  const activeTeachers = teacherUsers.filter((u) => u.is_active !== false).length;

  const sessions = Array.isArray(db.chat_sessions) ? db.chat_sessions : [];
  const totalChatMessages = sessions.reduce((acc, s) => acc + (s.messages?.length || 0), 0);
  const unreviewedSessions = sessions.filter((s) => !s.reviewed).length;

  // Build chronological recent platform activity feed
  const activity: Array<{
    id: string;
    type: 'school' | 'student' | 'chatbot' | 'material' | 'test' | 'announcement';
    title: string;
    subtitle: string;
    timestamp: string;
  }> = [];

  schools.slice(-10).forEach((s) => {
    if (s.created_at) {
      activity.push({
        id: `act-sch-${s.academy_id}`,
        type: 'school',
        title: `School Registered: ${s.academy_name}`,
        subtitle: `Head: ${s.owner_name} (${s.owner_email}) • Code: ${s.academy_code || 'N/A'}`,
        timestamp: s.created_at,
      });
    }
  });

  db.students.slice(-10).forEach((st) => {
    activity.push({
      id: `act-stu-${st.id}`,
      type: 'student',
      title: `Student Enrolled: ${st.name}`,
      subtitle: `${st.academy_name || 'School'} • ${st.class_name} (${st.student_id})`,
      timestamp: st.created_at,
    });
  });

  sessions.slice(0, 10).forEach((cs) => {
    activity.push({
      id: `act-chat-${cs.id}`,
      type: 'chatbot',
      title: `Chatbot Opened by ${cs.visitor_name}`,
      subtitle: `${cs.visitor_status || 'Visitor'}${cs.visitor_phone ? ` • ${cs.visitor_phone}` : ''} • ${cs.messages?.length || 0} msgs`,
      timestamp: cs.last_activity_at || cs.opened_at,
    });
  });

  db.materials.slice(-8).forEach((m) => {
    activity.push({
      id: `act-mat-${m.id}`,
      type: 'material',
      title: `Notes Uploaded: ${m.title}`,
      subtitle: `${m.subject} • ${m.class_name} by ${m.author_teacher_name || m.teacher_name || 'Faculty'}`,
      timestamp: m.created_at,
    });
  });

  (Array.isArray(db.password_updates) ? db.password_updates : []).slice(0, 12).forEach((pu) => {
    activity.push({
      id: `act-pwupd-${pu.id}`,
      type: 'student',
      title: `Password Updated: ${pu.student_name} (${pu.class_name} - Sec ${pu.section})`,
      subtitle: `${pu.academy_name || 'School'} • ID: ${pu.student_id} • Updated Password: ${pu.updated_password}`,
      timestamp: pu.updated_at,
    });
  });

  activity.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());

  const passwordUpdatesList = Array.isArray(db.password_updates) ? db.password_updates : [];
  const unreadPasswordUpdatesCount = passwordUpdatesList.filter((p) => !p.seen_by_admin).length;

  res.json({
    stats: {
      total_schools: schools.length,
      active_schools: activeSchools,
      suspended_schools: suspendedSchools,
      total_teachers: db.teachers.length,
      active_teachers: activeTeachers,
      total_students: db.students.length,
      active_students: activeStudents,
      inactive_students: inactiveStudents,
      total_classes: db.classes.length,
      total_materials: db.materials.length,
      total_assignments: db.assignments.length,
      total_tests: db.tests.length,
      total_test_results: db.test_results.length,
      total_announcements: db.announcements.length,
      total_doubts: db.doubts.length,
      total_attendance_records: db.attendance.length,
      total_marks_entries: db.marks.length,
      chatbot_sessions: sessions.length,
      chatbot_unreviewed: unreviewedSessions,
      chatbot_messages: totalChatMessages,
      chatbot_leads: Array.isArray(db.chat_contacts) ? db.chat_contacts.length : 0,
      password_updates_count: passwordUpdatesList.length,
      unread_password_updates_count: unreadPasswordUpdatesCount,
    },
    recent_activity: activity.slice(0, 25),
  });
});

// 2. Chatbot Sessions & Full Conversation Transcripts
superAdminRouter.get('/chatbot-sessions', (_req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const sessions = Array.isArray(db.chat_sessions) ? [...db.chat_sessions] : [];
  sessions.sort(
    (a, b) =>
      new Date(b.last_activity_at || b.opened_at).getTime() -
      new Date(a.last_activity_at || a.opened_at).getTime()
  );
  res.json({
    sessions,
    contacts: Array.isArray(db.chat_contacts) ? db.chat_contacts : [],
  });
});

superAdminRouter.patch('/chatbot-sessions/:id/review', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { reviewed } = req.body || {};
  const db = getDB();
  const session = (db.chat_sessions || []).find((s) => s.id === id);
  if (!session) {
    res.status(404).json({ error: 'Chat session not found.' });
    return;
  }
  session.reviewed = typeof reviewed === 'boolean' ? reviewed : !session.reviewed;
  saveDB();
  res.json({ success: true, session });
});

superAdminRouter.delete('/chatbot-sessions/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const db = getDB();
  db.chat_sessions = (db.chat_sessions || []).filter((s) => s.id !== id);
  saveDB();
  res.json({ success: true });
});

// 3. Registered Schools List
superAdminRouter.get('/schools', (_req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const schoolMap = buildSchoolMap();

  const schools = Array.from(schoolMap.values()).map((g) => {
    const tIds = g.teacher_ids;
    const students = db.students.filter((s) => tIds.has(s.teacher_id));
    const schoolStudentIds = new Set<string>();
    students.forEach((s) => {
      schoolStudentIds.add(s.id);
      if (s.user_id) schoolStudentIds.add(s.user_id);
    });
    const classes = db.classes.filter((c) => tIds.has(c.teacher_id));
    const materials = db.materials.filter((m) => tIds.has(m.teacher_id));
    const assignments = db.assignments.filter((a) => tIds.has(a.teacher_id));
    const tests = db.tests.filter((tst) => tIds.has(tst.teacher_id));
    const announcements = db.announcements.filter((an) => tIds.has(an.teacher_id));
    const doubts = db.doubts.filter((d) => schoolStudentIds.has(d.student_id));

    return {
      academy_id: g.academy_id,
      academy_name: g.academy_name,
      academy_code: g.academy_code,
      academy_logo: g.academy_logo,
      owner_name: g.owner_name,
      owner_email: g.owner_email,
      owner_phone: g.owner_phone,
      is_active: g.is_active,
      principal_name: g.school_profile?.principal_name || '',
      vice_principal_name: g.school_profile?.vice_principal_name || '',
      institute_type: g.school_profile?.institute_type || 'School',
      board: g.school_profile?.board || '',
      city_state: g.school_profile?.city_state || '',
      created_at: g.created_at,
      enabled_features: getAcademyEnabledFeatures(g.academy_id),
      counts: {
        teachers: g.teachers.length,
        active_teachers: g.teachers.filter((t) => t.is_active !== false).length,
        students: students.length,
        active_students: students.filter((s) => s.is_active !== false).length,
        classes: classes.length,
        materials: materials.length,
        assignments: assignments.length,
        tests: tests.length,
        announcements: announcements.length,
        doubts: doubts.length,
      },
    };
  });

  schools.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  res.json({ schools });
});

// 4. Single School Deep-Dive Inspection (Profile, Teachers, Students, Content & Activity)
superAdminRouter.get('/schools/:academyId', (req: AuthenticatedRequest, res: Response) => {
  const { academyId } = req.params;
  const db = getDB();
  const schoolMap = buildSchoolMap();
  const group = schoolMap.get(academyId);

  if (!group) {
    res.status(404).json({ error: 'Registered school not found.' });
    return;
  }

  const tIds = group.teacher_ids;
  const students = db.students
    .filter((s) => tIds.has(s.teacher_id))
    .map((s) => {
      const userRec = db.users.find((u) => u.id === s.user_id);
      return {
        ...s,
        is_active: s.is_active !== false && (userRec ? userRec.is_active !== false : true),
      };
    });

  const classes = db.classes.filter((c) => tIds.has(c.teacher_id));
  const materials = db.materials.filter((m) => tIds.has(m.teacher_id));
  const assignments = db.assignments.filter((a) => tIds.has(a.teacher_id));
  const tests = db.tests.filter((tst) => tIds.has(tst.teacher_id));
  const announcements = db.announcements.filter((an) => tIds.has(an.teacher_id));
  const schoolStudentIds = new Set<string>();
  students.forEach((s) => {
    schoolStudentIds.add(s.id);
    if (s.user_id) schoolStudentIds.add(s.user_id);
  });
  const doubts = db.doubts.filter((d) => schoolStudentIds.has(d.student_id));
  const attendanceCount = db.attendance.filter((at) => tIds.has(at.teacher_id)).length;
  const marksCount = db.marks.filter((mk) => tIds.has(mk.teacher_id)).length;
  const testResultsCount = db.test_results.filter((tr) =>
    tests.some((tst) => tst.id === tr.test_id)
  ).length;

  const enabledFeatures = getAcademyEnabledFeatures(group.academy_id);

  res.json({
    school: {
      academy_id: group.academy_id,
      academy_name: group.academy_name,
      academy_code: group.academy_code,
      academy_logo: group.academy_logo,
      owner_name: group.owner_name,
      owner_email: group.owner_email,
      owner_phone: group.owner_phone,
      is_active: group.is_active,
      school_profile: group.school_profile,
      created_at: group.created_at,
      enabled_features: enabledFeatures,
    },
    enabled_features: enabledFeatures,
    teachers: group.teachers,
    students,
    classes,
    materials,
    assignments,
    tests,
    announcements,
    doubts,
    stats: {
      attendance_count: attendanceCount,
      marks_count: marksCount,
      test_results_count: testResultsCount,
    },
  });
});

// 4b. Assign / Revoke Optional Modules for a Specific School (Super Admin Only)
superAdminRouter.put('/schools/:academyId/features', (req: AuthenticatedRequest, res: Response) => {
  const { academyId } = req.params;
  const { enabled_features } = req.body || {};
  if (!Array.isArray(enabled_features)) {
    res.status(400).json({ error: 'enabled_features array is required.' });
    return;
  }

  const db = getDB();
  const schoolMap = buildSchoolMap();
  const group = schoolMap.get(academyId);
  if (!group) {
    res.status(404).json({ error: 'Registered school not found.' });
    return;
  }

  const previous = new Set(getAcademyEnabledFeatures(academyId));
  const sanitized = normalizeFeatureKeys(enabled_features);

  if (!db.academy_features) {
    db.academy_features = {};
  }
  db.academy_features[academyId] = sanitized;

  // Notify school teachers of newly granted modules
  const newlyGranted = sanitized.filter((key) => !previous.has(key));
  if (newlyGranted.length > 0) {
    const labels = newlyGranted
      .map((key) => SCHOOL_FEATURES_CATALOG.find((item) => item.key === key)?.shortLabel || key)
      .join(', ');
    const now = new Date().toISOString();
    group.teachers.forEach((t, idx) => {
      if (t.user_id) {
        db.notifications.unshift({
          id: `notif_feat_${Date.now()}_${idx}`,
          user_id: t.user_id,
          title: 'New School Modules Enabled',
          message: `Administrator enabled new modules for ${group.academy_name}: ${labels}.`,
          type: 'announcement',
          is_read: false,
          created_at: now,
        });
      }
    });
  }

  saveDB();
  res.json({
    success: true,
    academy_id: academyId,
    enabled_features: sanitized,
    message: `Module access updated for ${group.academy_name} (${sanitized.length} active).`,
  });
});

// 5. Activate / Deactivate Entire School (cascades cleanly to school teachers & students)
superAdminRouter.patch('/schools/:academyId/status', (req: AuthenticatedRequest, res: Response) => {
  const { academyId } = req.params;
  const { is_active } = req.body || {};
  if (typeof is_active !== 'boolean') {
    res.status(400).json({ error: 'is_active boolean is required.' });
    return;
  }

  const db = getDB();
  const schoolMap = buildSchoolMap();
  const group = schoolMap.get(academyId);
  if (!group) {
    res.status(404).json({ error: 'School not found.' });
    return;
  }

  if (!Array.isArray(db.suspended_academies)) {
    db.suspended_academies = [];
  }

  if (is_active) {
    db.suspended_academies = db.suspended_academies.filter((id) => id !== academyId);
  } else if (!db.suspended_academies.includes(academyId)) {
    db.suspended_academies.push(academyId);
  }

  // Cascade to all teachers and students of this school (protect super admin account)
  group.teachers.forEach((t) => {
    const userRec = db.users.find((u) => u.id === t.user_id);
    if (userRec && !isSuperAdminEmail(userRec.email)) {
      userRec.is_active = is_active;
      userRec.updated_at = new Date().toISOString();
    }
  });

  db.students.forEach((s) => {
    if (group.teacher_ids.has(s.teacher_id)) {
      s.is_active = is_active;
      const userRec = db.users.find((u) => u.id === s.user_id);
      if (userRec && !isSuperAdminEmail(userRec.email)) {
        userRec.is_active = is_active;
        userRec.updated_at = new Date().toISOString();
      }
    }
  });

  saveDB();
  res.json({
    success: true,
    academy_id: academyId,
    is_active,
    message: is_active
      ? `${group.academy_name} and all its members have been activated.`
      : `${group.academy_name} and all its members have been deactivated.`,
  });
});

// 6. All Members Directory (Teachers & Students across all schools)
superAdminRouter.get('/users', (_req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const schoolMap = buildSchoolMap();

  const members: Array<{
    user_id: string;
    member_id: string;
    role: 'TEACHER' | 'STUDENT';
    name: string;
    email: string;
    phone: string;
    code_id: string;
    academy_id: string;
    academy_name: string;
    class_info?: string;
    is_active: boolean;
    created_at: string;
    is_super_admin: boolean;
  }> = [];

  for (const t of db.teachers) {
    const userRec = db.users.find((u) => u.id === t.user_id);
    members.push({
      user_id: t.user_id,
      member_id: t.id,
      role: 'TEACHER',
      name: t.name,
      email: t.email,
      phone: t.phone || '',
      code_id: t.teacher_id,
      academy_id: t.academy_id || t.id,
      academy_name: t.academy_name || t.institution || 'Academiq',
      class_info: t.subject || 'Faculty',
      is_active: userRec ? userRec.is_active !== false : true,
      created_at: userRec?.created_at || t.joined_at || '',
      is_super_admin: isSuperAdminEmail(t.email),
    });
  }

  for (const s of db.students) {
    const userRec = db.users.find((u) => u.id === s.user_id);
    let academyId = s.teacher_id;
    let academyName = s.academy_name || 'Academiq';
    for (const g of schoolMap.values()) {
      if (g.teacher_ids.has(s.teacher_id)) {
        academyId = g.academy_id;
        academyName = g.academy_name;
        break;
      }
    }
    members.push({
      user_id: s.user_id,
      member_id: s.id,
      role: 'STUDENT',
      name: s.name,
      email: s.email,
      phone: s.phone || s.parent_phone || '',
      code_id: s.student_id,
      academy_id: academyId,
      academy_name: academyName,
      class_info: `${s.class_name}${s.section ? ` - ${s.section}` : ''}`,
      is_active: s.is_active !== false && (userRec ? userRec.is_active !== false : true),
      created_at: s.created_at,
      is_super_admin: false,
    });
  }

  members.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  res.json({ members });
});

// 7. Activate / Deactivate Individual User (Teacher or Student)
superAdminRouter.patch('/users/:userId/status', (req: AuthenticatedRequest, res: Response) => {
  const { userId } = req.params;
  const { is_active } = req.body || {};
  if (typeof is_active !== 'boolean') {
    res.status(400).json({ error: 'is_active boolean is required.' });
    return;
  }

  const db = getDB();
  const userRec = db.users.find((u) => u.id === userId);
  const studentRec = db.students.find((s) => s.user_id === userId || s.id === userId);
  const teacherRec = db.teachers.find((t) => t.user_id === userId || t.id === userId);

  if (!userRec && !studentRec && !teacherRec) {
    res.status(404).json({ error: 'Member account not found.' });
    return;
  }

  if (isSuperAdminEmail(userRec?.email || teacherRec?.email)) {
    res.status(400).json({ error: 'Platform administrator account cannot be deactivated.' });
    return;
  }

  if (userRec) {
    userRec.is_active = is_active;
    userRec.updated_at = new Date().toISOString();
  }
  if (studentRec) {
    studentRec.is_active = is_active;
  }

  saveDB();
  res.json({
    success: true,
    user_id: userId,
    is_active,
  });
});

// 8. Platform-Wide Admin Broadcast Notification
superAdminRouter.post('/broadcast', (req: AuthenticatedRequest, res: Response) => {
  const { target, academy_id, title, message } = req.body || {};
  if (!title || !String(title).trim() || !message || !String(message).trim()) {
    res.status(400).json({ error: 'Title and message are required.' });
    return;
  }

  const db = getDB();
  const schoolMap = buildSchoolMap();
  const recipientUserIds = new Set<string>();

  if (target === 'academy' && academy_id) {
    const group = schoolMap.get(academy_id);
    if (!group) {
      res.status(404).json({ error: 'Target school not found.' });
      return;
    }
    group.teachers.forEach((t) => t.user_id && recipientUserIds.add(t.user_id));
    db.students.forEach((s) => {
      if (group.teacher_ids.has(s.teacher_id) && s.user_id) {
        recipientUserIds.add(s.user_id);
      }
    });
  } else if (target === 'all_teachers') {
    db.teachers.forEach((t) => t.user_id && recipientUserIds.add(t.user_id));
  } else if (target === 'all_students') {
    db.students.forEach((s) => s.user_id && recipientUserIds.add(s.user_id));
  } else {
    db.users.forEach((u) => recipientUserIds.add(u.id));
  }

  const now = new Date().toISOString();
  let count = 0;
  recipientUserIds.forEach((uid) => {
    db.notifications.unshift({
      id: `notif_adm_${Date.now()}_${count++}`,
      user_id: uid,
      title: String(title).trim(),
      message: String(message).trim(),
      type: 'announcement',
      is_read: false,
      created_at: now,
    });
  });

  if (db.notifications.length > 2000) {
    db.notifications = db.notifications.slice(0, 2000);
  }
  saveDB();

  res.status(201).json({
    success: true,
    recipients_count: count,
    message: `Broadcast delivered to ${count} user(s).`,
  });
});

// 9. Admin Support Action: Generate Temporary Password Reset for Teacher or Student
superAdminRouter.post('/users/:userId/reset-password', async (req: AuthenticatedRequest, res: Response) => {
  const { userId } = req.params;
  const db = getDB();
  const schoolMap = buildSchoolMap();

  const teacherRec = db.teachers.find((t) => t.user_id === userId || t.id === userId);
  const studentRec = db.students.find((s) => s.user_id === userId || s.id === userId);
  const resolvedUserId = teacherRec?.user_id || studentRec?.user_id || userId;
  const userRec = db.users.find((u) => u.id === resolvedUserId);

  if (!userRec && !teacherRec && !studentRec) {
    res.status(404).json({ error: 'Member account not found.' });
    return;
  }

  const targetEmail = userRec?.email || teacherRec?.email || studentRec?.email || '';
  if (isSuperAdminEmail(targetEmail)) {
    res.status(400).json({ error: 'Platform administrator password cannot be reset via support tools.' });
    return;
  }

  if (!userRec) {
    res.status(404).json({ error: 'Authentication record for this member could not be found.' });
    return;
  }

  const tempPassword = generateTemporaryPassword(10);
  const now = new Date().toISOString();

  userRec.password_hash = hashPassword(tempPassword);
  userRec.must_change_password = true;
  userRec.updated_at = now;
  if (studentRec) {
    studentRec.student_updated_password = undefined;
    studentRec.password_updated_at = undefined;
  }

  const role: 'TEACHER' | 'STUDENT' = teacherRec
    ? 'TEACHER'
    : (userRec.role?.toUpperCase() === 'TEACHER' ? 'TEACHER' : 'STUDENT');
  const loginId = teacherRec?.teacher_id || studentRec?.student_id || targetEmail;
  const displayName = teacherRec?.name || studentRec?.name || userRec.name;

  let academyName = teacherRec?.academy_name || teacherRec?.institution || studentRec?.academy_name || 'Academiq';
  if (studentRec) {
    for (const g of schoolMap.values()) {
      if (g.teacher_ids.has(studentRec.teacher_id)) {
        academyName = g.academy_name;
        break;
      }
    }
  }

  db.notifications.unshift({
    id: `notif_pwd_${Date.now()}`,
    user_id: userRec.id,
    title: 'Temporary Password Issued by Administrator',
    message:
      'Your account password was reset by platform support. Please log in with your temporary password and set a permanent password.',
    type: 'announcement',
    is_read: false,
    created_at: now,
  });

  if (db.notifications.length > 2000) {
    db.notifications = db.notifications.slice(0, 2000);
  }

  saveDB();

  res.json({
    success: true,
    user_id: userRec.id,
    role,
    name: displayName,
    email: targetEmail,
    login_id: loginId,
    academy_name: academyName,
    temporary_password: tempPassword,
    must_change_password: true,
    message: `Temporary password generated for ${displayName}. Share it securely with the user.`,
  });
});

// 10. Admin Support Action: Read-Only Preview School View (Zero Mutation Diagnostics)
superAdminRouter.get('/schools/:academyId/preview', (req: AuthenticatedRequest, res: Response) => {
  const { academyId } = req.params;
  const db = getDB();
  const schoolMap = buildSchoolMap();
  const group = schoolMap.get(academyId);

  if (!group) {
    res.status(404).json({ error: 'Registered school not found.' });
    return;
  }

  const tIds = group.teacher_ids;
  const enabledFeatures = getAcademyEnabledFeatures(group.academy_id);

  // Sanitized teachers & students (strictly exclude any auth/password fields)
  const teachers = group.teachers.map((t) => ({
    id: t.id,
    user_id: t.user_id,
    teacher_id: t.teacher_id,
    name: t.name,
    email: t.email,
    phone: t.phone || '',
    subject: t.subject || 'General Academics',
    role_in_academy: t.role_in_academy || 'FACULTY',
    is_active: t.is_active !== false,
    joined_at: t.joined_at || t.created_at || '',
  }));

  const rawStudents = db.students.filter((s) => tIds.has(s.teacher_id));
  const students = rawStudents.map((s) => {
    const userRec = db.users.find((u) => u.id === s.user_id);
    return {
      id: s.id,
      user_id: s.user_id,
      student_id: s.student_id,
      name: s.name,
      email: s.email,
      phone: s.phone || s.parent_phone || '',
      parent_name: s.parent_name || '',
      parent_phone: s.parent_phone || '',
      class_name: s.class_name,
      section: s.section || '',
      roll_number: s.roll_number || '',
      profile_photo: s.profile_photo || '',
      is_active: s.is_active !== false && (userRec ? userRec.is_active !== false : true),
      must_change_password: !!userRec?.must_change_password,
      created_at: s.created_at,
    };
  });

  const schoolStudentIdSet = new Set<string>();
  const studentById = new Map<string, (typeof students)[number]>();
  students.forEach((s) => {
    schoolStudentIdSet.add(s.id);
    studentById.set(s.id, s);
    if (s.user_id) {
      schoolStudentIdSet.add(s.user_id);
      studentById.set(s.user_id, s);
    }
  });

  const classes = db.classes
    .filter((c) => tIds.has(c.teacher_id))
    .map((c) => {
      const enrolledCount = students.filter(
        (s) =>
          (s.class_name || '').trim().toLowerCase() === (c.name || '').trim().toLowerCase() &&
          (!c.section || !s.section || s.section.trim().toLowerCase() === c.section.trim().toLowerCase())
      ).length;
      return {
        id: c.id,
        name: c.name,
        section: c.section || '',
        subject: c.subject || '',
        batch: c.batch || '',
        academic_year: c.academic_year || '',
        enrolled_count: enrolledCount,
      };
    });

  // Attendance analytics
  const schoolAttendance = db.attendance.filter(
    (a) => tIds.has(a.teacher_id) || schoolStudentIdSet.has(a.student_id)
  );
  const todayStr = new Date().toISOString().split('T')[0];
  const todayAttendance = schoolAttendance.filter((a) => a.date === todayStr);
  const presentTotal = schoolAttendance.filter((a) => a.status === 'present').length;
  const overallAttendancePct =
    schoolAttendance.length > 0 ? Math.round((presentTotal / schoolAttendance.length) * 100) : 0;

  const recentAttendance = [...schoolAttendance]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 40)
    .map((a) => {
      const st = studentById.get(a.student_id);
      return {
        id: a.id,
        date: a.date,
        status: a.status,
        class_name: a.class_name,
        remarks: a.remarks || '',
        student_name: st?.name || a.student_name || 'Student',
        student_code: st?.student_id || '',
      };
    });

  const materials = db.materials
    .filter((m) => tIds.has(m.teacher_id))
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
    .map((m) => ({
      id: m.id,
      title: m.title,
      subject: m.subject,
      class_name: m.class_name,
      material_type: m.material_type || 'notes',
      author_teacher_name: m.author_teacher_name || m.teacher_name || 'Faculty',
      created_at: m.created_at,
    }));

  const rawAssignments = db.assignments.filter((a) => tIds.has(a.teacher_id));
  const assignmentIds = new Set(rawAssignments.map((a) => a.id));
  const schoolAssignmentSubmissions = db.assignment_submissions.filter((sub) =>
    assignmentIds.has(sub.assignment_id)
  );
  const assignments = [...rawAssignments]
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
    .map((a) => {
      const subs = schoolAssignmentSubmissions.filter((sub) => sub.assignment_id === a.id);
      const gradedCount = subs.filter(
        (sub) => sub.status === 'graded' || sub.marks_obtained != null
      ).length;
      return {
        id: a.id,
        title: a.title,
        subject: a.subject,
        class_name: a.class_name,
        due_date: a.due_date,
        max_marks: a.max_marks,
        submission_count: subs.length,
        graded_count: gradedCount,
        created_at: a.created_at,
      };
    });

  const rawTests = db.tests.filter((tst) => tIds.has(tst.teacher_id));
  const testIds = new Set(rawTests.map((tst) => tst.id));
  const schoolTestResults = db.test_results.filter((tr) => testIds.has(tr.test_id));
  const tests = [...rawTests]
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
    .map((tst) => {
      const results = schoolTestResults.filter((tr) => tr.test_id === tst.id);
      const questionCount = db.test_questions.filter((q) => q.test_id === tst.id).length;
      const avgPct =
        results.length > 0
          ? Math.round(results.reduce((sum, r) => sum + (Number(r.percentage) || 0), 0) / results.length)
          : null;
      return {
        id: tst.id,
        title: tst.title,
        subject: tst.subject,
        class_name: tst.class_name,
        total_marks: tst.total_marks ?? tst.max_marks ?? 0,
        duration_minutes: tst.duration_minutes,
        is_published: tst.is_published,
        question_count: questionCount,
        submission_count: results.length,
        avg_score_pct: avgPct,
        created_at: tst.created_at,
      };
    });

  const avgTestPct =
    schoolTestResults.length > 0
      ? Math.round(
          schoolTestResults.reduce((sum, r) => sum + (Number(r.percentage) || 0), 0) /
            schoolTestResults.length
        )
      : 0;

  const schoolMarks = db.marks
    .filter((mk) => tIds.has(mk.teacher_id) || schoolStudentIdSet.has(mk.student_id))
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

  const recentMarks = schoolMarks.slice(0, 40).map((mk) => {
    const st = studentById.get(mk.student_id);
    return {
      id: mk.id,
      student_name: st?.name || mk.student_name || 'Student',
      student_code: st?.student_id || '',
      class_name: mk.class_name || st?.class_name || '',
      subject: mk.subject,
      exam_name: mk.exam_name,
      marks_obtained: mk.marks_obtained ?? mk.obtained_marks ?? 0,
      max_marks: mk.max_marks,
      date: mk.exam_date || mk.created_at,
    };
  });

  const announcements = db.announcements
    .filter((an) => tIds.has(an.teacher_id))
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

  const doubts = db.doubts
    .filter((d) => schoolStudentIdSet.has(d.student_id))
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
    .map((d) => {
      const st = studentById.get(d.student_id);
      const lastReply = Array.isArray(d.replies) && d.replies.length > 0 ? d.replies[d.replies.length - 1] : null;
      return {
        id: d.id,
        student_name: d.student_name || st?.name || 'Student',
        class_name: d.student_class || st?.class_name || '',
        subject: d.subject,
        title: d.title,
        description: d.description,
        latest_reply: lastReply?.content || '',
        status: d.status,
        created_at: d.created_at,
      };
    });

  const leaveRequests = (db.leave_requests || []).filter(
    (lv) => lv.academy_id === group.academy_id || schoolStudentIdSet.has(lv.student_id)
  );
  const ptmSchedules = (db.ptm_schedules || []).filter(
    (p) => p.academy_id === group.academy_id || tIds.has(p.teacher_id)
  );
  const questionBankCount = (db.question_bank || []).filter(
    (qb) => qb.academy_id === group.academy_id || tIds.has(qb.teacher_id)
  ).length;

  res.json({
    preview_mode: true,
    read_only: true,
    school: {
      academy_id: group.academy_id,
      academy_name: group.academy_name,
      academy_code: group.academy_code,
      academy_logo: group.academy_logo,
      owner_name: group.owner_name,
      owner_email: group.owner_email,
      owner_phone: group.owner_phone,
      is_active: group.is_active,
      school_profile: group.school_profile,
      enabled_features: enabledFeatures,
      created_at: group.created_at,
    },
    kpis: {
      total_teachers: teachers.length,
      active_teachers: teachers.filter((t) => t.is_active).length,
      total_students: students.length,
      active_students: students.filter((s) => s.is_active).length,
      inactive_students: students.filter((s) => !s.is_active).length,
      total_classes: classes.length,
      total_materials: materials.length,
      total_assignments: assignments.length,
      total_assignment_submissions: schoolAssignmentSubmissions.length,
      total_tests: tests.length,
      published_tests: tests.filter((t) => t.is_published).length,
      total_test_submissions: schoolTestResults.length,
      avg_test_percentage: avgTestPct,
      total_announcements: announcements.length,
      total_marks_entries: schoolMarks.length,
      open_doubts: doubts.filter((d) => d.status !== 'resolved').length,
      resolved_doubts: doubts.filter((d) => d.status === 'resolved').length,
      overall_attendance_pct: overallAttendancePct,
      attendance_today: {
        date: todayStr,
        present: todayAttendance.filter((a) => a.status === 'present').length,
        absent: todayAttendance.filter((a) => a.status === 'absent').length,
        late: todayAttendance.filter((a) => a.status === 'late').length,
        total_marked: todayAttendance.length,
      },
      leave_requests_pending: leaveRequests.filter((lv) => lv.status === 'pending').length,
      ptm_slots_count: ptmSchedules.length,
      question_bank_count: questionBankCount,
    },
    teachers,
    students,
    classes,
    recent_attendance: recentAttendance,
    materials,
    assignments,
    tests,
    recent_marks: recentMarks,
    announcements,
    doubts,
    leave_requests: leaveRequests.slice(0, 30),
    ptm_schedules: ptmSchedules.slice(0, 30),
  });
});

// 11. Per-School Custom Branding, Stamp & Signature Studio
superAdminRouter.put('/schools/:academyId/branding', (req: AuthenticatedRequest, res: Response) => {
  const { academyId } = req.params;
  const body = req.body || {};
  const db = getDB();
  const schoolMap = buildSchoolMap();
  const group = schoolMap.get(academyId);

  if (!group) {
    res.status(404).json({ error: 'Registered school not found.' });
    return;
  }

  const now = new Date().toISOString();
  const currentProfile = group.school_profile || {};
  const accentColor =
    typeof body.branding_accent_color === 'string' && /^#[0-9a-fA-F]{3,6}$/.test(body.branding_accent_color.trim())
      ? body.branding_accent_color.trim()
      : currentProfile.branding_accent_color || '#59213e';

  const updatedProfile = {
    ...currentProfile,
    academy_id: academyId,
    academy_name: group.academy_name,
    academy_code: group.academy_code,
    academy_logo: group.academy_logo,
    principal_name:
      body.principal_name !== undefined ? String(body.principal_name).trim() : currentProfile.principal_name || '',
    branding_accent_color: accentColor,
    principal_signature_png:
      body.principal_signature_png !== undefined
        ? String(body.principal_signature_png)
        : currentProfile.principal_signature_png || '',
    official_stamp_png:
      body.official_stamp_png !== undefined
        ? String(body.official_stamp_png)
        : currentProfile.official_stamp_png || '',
    watermark_text:
      body.watermark_text !== undefined ? String(body.watermark_text).trim().slice(0, 36) : currentProfile.watermark_text || '',
    stamp_label:
      body.stamp_label !== undefined ? String(body.stamp_label).trim().slice(0, 28) : currentProfile.stamp_label || 'OFFICIAL SEAL',
    updated_at: now,
  };

  db.teachers.forEach((t) => {
    if ((t.academy_id || t.id) === academyId) {
      t.school_profile = updatedProfile;
    }
  });

  saveDB();
  res.json({
    success: true,
    academy_id: academyId,
    school_profile: updatedProfile,
    message: `Custom branding, stamp & principal signature saved for ${group.academy_name}.`,
  });
});

// 12. School Health Score & Inactive Alert Radar
superAdminRouter.get('/health-radar', (_req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const report = computePlatformHealthRadar(db);
  res.json(report);
});

// 13. Encrypted Vault Export Snapshot & Restore (.academiq support)
superAdminRouter.get('/vault/export', (_req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  res.json({
    schema_version: 1,
    exported_at: new Date().toISOString(),
    source: 'server',
    db,
  });
});

superAdminRouter.post('/vault/restore', (req: AuthenticatedRequest, res: Response) => {
  const { db: incomingDb, mode } = req.body || {};
  if (!incomingDb || typeof incomingDb !== 'object') {
    res.status(400).json({ error: 'Invalid vault snapshot payload: missing db object.' });
    return;
  }

  const restoreMode = mode === 'merge' ? 'merge' : 'replace';
  const normalizedIncoming = hydrateSchema(incomingDb);
  const currentDb = getDB();

  if (restoreMode === 'replace') {
    // Ensure current super-admin account remains valid if not already in restored users
    const reqUserEmail = req.user?.email;
    if (reqUserEmail && !normalizedIncoming.users.some((u) => u.email?.toLowerCase() === reqUserEmail.toLowerCase())) {
      const existingAdminUser = currentDb.users.find((u) => u.email?.toLowerCase() === reqUserEmail.toLowerCase());
      if (existingAdminUser) normalizedIncoming.users.unshift(existingAdminUser);
      const existingAdminTeacher = currentDb.teachers.find((t) => t.email?.toLowerCase() === reqUserEmail.toLowerCase());
      if (existingAdminTeacher) normalizedIncoming.teachers.unshift(existingAdminTeacher);
    }
    const next = replaceDB(normalizedIncoming);
    res.json({
      success: true,
      mode: 'replace',
      summary: {
        users: next.users.length,
        teachers: next.teachers.length,
        students: next.students.length,
        tests: next.tests.length,
        marks: next.marks.length,
        attendance: next.attendance.length,
      },
      message: 'Full platform snapshot restored cleanly.',
    });
    return;
  }

  // Smart Merge mode: append missing records by id
  const mergeArray = <T extends { id?: string }>(target: T[], incoming: T[]) => {
    const seen = new Set(target.map((x) => x?.id).filter(Boolean));
    for (const item of incoming) {
      if (item && (!item.id || !seen.has(item.id))) {
        target.push(item);
        if (item.id) seen.add(item.id);
      }
    }
  };

  mergeArray(currentDb.users, normalizedIncoming.users);
  mergeArray(currentDb.teachers, normalizedIncoming.teachers);
  mergeArray(currentDb.students, normalizedIncoming.students);
  mergeArray(currentDb.classes, normalizedIncoming.classes);
  mergeArray(currentDb.materials, normalizedIncoming.materials);
  mergeArray(currentDb.assignments, normalizedIncoming.assignments);
  mergeArray(currentDb.assignment_submissions, normalizedIncoming.assignment_submissions);
  mergeArray(currentDb.tests, normalizedIncoming.tests);
  mergeArray(currentDb.test_questions, normalizedIncoming.test_questions);
  mergeArray(currentDb.test_results, normalizedIncoming.test_results);
  mergeArray(currentDb.marks, normalizedIncoming.marks);
  mergeArray(currentDb.announcements, normalizedIncoming.announcements);
  mergeArray(currentDb.notifications, normalizedIncoming.notifications);
  mergeArray(currentDb.faculty_memos, normalizedIncoming.faculty_memos);
  mergeArray(currentDb.doubts, normalizedIncoming.doubts);
  mergeArray(currentDb.bookmarks, normalizedIncoming.bookmarks);
  mergeArray(currentDb.chat_contacts, normalizedIncoming.chat_contacts);
  mergeArray(currentDb.chat_sessions, normalizedIncoming.chat_sessions);
  mergeArray(currentDb.question_bank, normalizedIncoming.question_bank);
  mergeArray(currentDb.leave_requests, normalizedIncoming.leave_requests);
  mergeArray(currentDb.ptm_schedules, normalizedIncoming.ptm_schedules);
  mergeArray(currentDb.admit_card_configs, normalizedIncoming.admit_card_configs);
  mergeArray(currentDb.community_posts, normalizedIncoming.community_posts);
  mergeArray(currentDb.gallery_photos, normalizedIncoming.gallery_photos);
  mergeArray(currentDb.badge_awards, normalizedIncoming.badge_awards);
  mergeArray(currentDb.study_exams, normalizedIncoming.study_exams);
  mergeArray(currentDb.study_tasks, normalizedIncoming.study_tasks);
  mergeArray(currentDb.study_sessions, normalizedIncoming.study_sessions);
  mergeArray(currentDb.academic_archives, normalizedIncoming.academic_archives);
  mergeArray(currentDb.login_activities, normalizedIncoming.login_activities);
  mergeArray(currentDb.feedback_reports, normalizedIncoming.feedback_reports);
  mergeArray(currentDb.password_updates, normalizedIncoming.password_updates);

  currentDb.academy_features = {
    ...(currentDb.academy_features || {}),
    ...(normalizedIncoming.academy_features || {}),
  };
  currentDb.suspended_academies = Array.from(
    new Set([...(currentDb.suspended_academies || []), ...(normalizedIncoming.suspended_academies || [])])
  );

  saveDB();
  res.json({
    success: true,
    mode: 'merge',
    summary: {
      users: currentDb.users.length,
      teachers: currentDb.teachers.length,
      students: currentDb.students.length,
      tests: currentDb.tests.length,
      marks: currentDb.marks.length,
      attendance: currentDb.attendance.length,
    },
    message: 'Vault data merged into active platform database.',
  });
});

// 14. Super Admin Cross-School Peer Community Monitor & Moderation
superAdminRouter.get('/communities', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const schoolMap = buildSchoolMap();
  const academyIdFilter = typeof req.query.academy_id === 'string' ? req.query.academy_id.trim() : '';
  const classFilter = typeof req.query.class_name === 'string' ? req.query.class_name.trim() : '';
  const categoryFilter = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

  const allPosts = Array.isArray(db.community_posts) ? db.community_posts : [];

  const schoolsSummary = Array.from(schoolMap.values()).map((s) => ({
    academy_id: s.academy_id,
    academy_name: s.academy_name,
    academy_code: s.academy_code,
    post_count: allPosts.filter((p) => p.academy_id === s.academy_id).length,
  }));

  const classSet = new Set<string>(['General', ...Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`)]);
  db.classes.forEach((c) => c.name && classSet.add(c.name));
  allPosts.forEach((p) => p.class_name && classSet.add(p.class_name));

  let posts = [...allPosts];
  if (academyIdFilter && academyIdFilter !== 'all') {
    posts = posts.filter((p) => p.academy_id === academyIdFilter);
  }
  if (classFilter && classFilter !== 'all') {
    posts = posts.filter((p) => (p.class_name || '').trim().toLowerCase() === classFilter.toLowerCase());
  }
  if (categoryFilter && categoryFilter !== 'all') {
    posts = posts.filter((p) => p.category === categoryFilter);
  }
  if (search) {
    posts = posts.filter(
      (p) =>
        (p.title || '').toLowerCase().includes(search) ||
        (p.content || '').toLowerCase().includes(search) ||
        (p.author_name || '').toLowerCase().includes(search) ||
        (p.academy_name || '').toLowerCase().includes(search)
    );
  }

  posts.sort((a, b) => {
    if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) {
      return a.is_pinned ? -1 : 1;
    }
    return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
  });

  res.json({
    schools: schoolsSummary,
    classes: Array.from(classSet),
    posts,
  });
});

superAdminRouter.post('/communities', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const body = req.body || {};
  const academyId = String(body.academy_id || '').trim();
  const schoolMap = buildSchoolMap();
  const school = schoolMap.get(academyId);

  if (!academyId || !school) {
    res.status(400).json({ error: 'Please select a registered school to post in.' });
    return;
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  const attachments = Array.isArray(body.attachments) ? body.attachments : [];
  if (!title && !content && attachments.length === 0) {
    res.status(400).json({ error: 'Post message or attachment is required.' });
    return;
  }

  const adminUser = db.users.find((u) => u.id === req.user?.userId);
  const now = new Date().toISOString();
  const newPost = {
    id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    academy_id: school.academy_id,
    academy_name: school.academy_name,
    class_name: typeof body.class_name === 'string' && body.class_name.trim() ? body.class_name.trim() : 'General',
    author_id: req.user?.userId || 'super-admin',
    author_user_id: req.user?.userId || 'super-admin',
    author_name: adminUser?.name || 'Platform Admin',
    author_role: 'ADMIN' as const,
    author_subject: 'Platform Owner',
    category: body.category || 'school_talk',
    title: title || 'Platform Notice',
    content,
    attachments,
    poll: null,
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

superAdminRouter.post('/communities/:postId/reply', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const post = (db.community_posts || []).find((p) => p.id === req.params.postId);
  if (!post) {
    res.status(404).json({ error: 'Community post not found.' });
    return;
  }

  const body = req.body || {};
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  const attachments = Array.isArray(body.attachments) ? body.attachments : [];
  if (!content && attachments.length === 0) {
    res.status(400).json({ error: 'Reply content is required.' });
    return;
  }

  const adminUser = db.users.find((u) => u.id === req.user?.userId);
  const reply = {
    id: `cmr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    post_id: post.id,
    author_id: req.user?.userId || 'super-admin',
    author_user_id: req.user?.userId || 'super-admin',
    author_name: adminUser?.name || 'Platform Admin',
    author_role: 'ADMIN' as const,
    author_subject: 'Platform Owner',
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

superAdminRouter.patch('/communities/:postId/moderate', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const post = (db.community_posts || []).find((p) => p.id === req.params.postId);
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

superAdminRouter.delete('/communities/:postId', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const idx = (db.community_posts || []).findIndex((p) => p.id === req.params.postId);
  if (idx < 0) {
    res.status(404).json({ error: 'Community post not found.' });
    return;
  }

  db.community_posts.splice(idx, 1);
  saveDB();
  res.json({ success: true });
});

superAdminRouter.delete('/communities/:postId/replies/:replyId', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const post = (db.community_posts || []).find((p) => p.id === req.params.postId);
  if (!post) {
    res.status(404).json({ error: 'Community post not found.' });
    return;
  }

  post.replies = (post.replies || []).filter((r) => r.id !== req.params.replyId);
  saveDB();
  res.json({ success: true });
});

// 15. Super Admin Cross-School Photo Gallery Monitor & Upload
superAdminRouter.get('/gallery', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const schoolMap = buildSchoolMap();
  const academyIdFilter = typeof req.query.academy_id === 'string' ? req.query.academy_id.trim() : '';
  const classFilter = typeof req.query.class_name === 'string' ? req.query.class_name.trim() : '';
  const categoryFilter = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

  const allPhotos = Array.isArray(db.gallery_photos) ? db.gallery_photos : [];
  const schoolsSummary = Array.from(schoolMap.values()).map((s) => ({
    academy_id: s.academy_id,
    academy_name: s.academy_name,
    academy_code: s.academy_code,
    photo_count: allPhotos.filter((p) => p.academy_id === s.academy_id).length,
  }));

  const classSet = new Set<string>(['General', ...Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`)]);
  db.classes.forEach((c) => c.name && classSet.add(c.name));
  allPhotos.forEach((p) => p.class_name && classSet.add(p.class_name));

  let photos = [...allPhotos];
  if (academyIdFilter && academyIdFilter !== 'all') {
    photos = photos.filter((p) => p.academy_id === academyIdFilter);
  }
  if (classFilter && classFilter !== 'all') {
    photos = photos.filter((p) => (p.class_name || '').trim().toLowerCase() === classFilter.toLowerCase());
  }
  if (categoryFilter && categoryFilter !== 'all') {
    photos = photos.filter((p) => p.category === categoryFilter);
  }
  if (search) {
    photos = photos.filter(
      (p) =>
        (p.title || '').toLowerCase().includes(search) ||
        (p.caption || '').toLowerCase().includes(search) ||
        (p.uploader_name || '').toLowerCase().includes(search) ||
        (p.academy_name || '').toLowerCase().includes(search)
    );
  }

  photos.sort((a, b) => {
    if (Boolean(a.is_featured) !== Boolean(b.is_featured)) return a.is_featured ? -1 : 1;
    return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
  });

  res.json({
    schools: schoolsSummary,
    classes: Array.from(classSet),
    photos,
  });
});

superAdminRouter.post('/gallery', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const body = req.body || {};
  const academyId = String(body.academy_id || '').trim();
  const schoolMap = buildSchoolMap();
  const school = schoolMap.get(academyId);

  if (!academyId || !school) {
    res.status(400).json({ error: 'Please select a registered school to upload gallery photos.' });
    return;
  }

  const className = typeof body.class_name === 'string' && body.class_name.trim() ? body.class_name.trim() : 'General';
  const category = (typeof body.category === 'string' ? body.category : 'events') as GalleryPhoto['category'];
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

  const adminUser = db.users.find((u) => u.id === req.user?.userId);
  if (!Array.isArray(db.gallery_photos)) db.gallery_photos = [];
  const now = new Date().toISOString();
  const created: GalleryPhoto[] = rawItems.slice(0, 12).map((item, idx) => ({
    id: `gal-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    academy_id: school.academy_id,
    academy_name: school.academy_name,
    class_name: className,
    category,
    title: (item.title || baseTitle || `${className} Photo`).trim(),
    caption,
    image_url: item.image_url.trim(),
    event_date: eventDate,
    uploader_id: req.user?.userId || 'super-admin',
    uploader_user_id: req.user?.userId || 'super-admin',
    uploader_name: adminUser?.name || 'Platform Admin',
    uploader_role: 'ADMIN',
    uploader_subject: 'Platform Owner',
    is_featured: Boolean(body.is_featured),
    liked_by: [],
    created_at: now,
  }));

  db.gallery_photos.unshift(...created);
  saveDB();
  res.status(201).json({ photos: created, count: created.length });
});

superAdminRouter.delete('/gallery/:photoId', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const idx = (db.gallery_photos || []).findIndex((p) => p.id === req.params.photoId);
  if (idx < 0) {
    res.status(404).json({ error: 'Gallery photo not found.' });
    return;
  }
  db.gallery_photos.splice(idx, 1);
  saveDB();
  res.json({ success: true });
});

// 16. Super Admin Cross-School Academic Year Promotion & Archives
superAdminRouter.get('/promotion/archives', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const academyFilter = typeof req.query.academy_id === 'string' ? req.query.academy_id.trim() : '';
  let archives = Array.isArray(db.academic_archives) ? [...db.academic_archives] : [];
  if (academyFilter && academyFilter !== 'all') {
    archives = archives.filter((a) => a.academy_id === academyFilter);
  }
  archives.sort((a, b) => new Date(b.promoted_at).getTime() - new Date(a.promoted_at).getTime());
  res.json({ archives });
});

superAdminRouter.get('/schools/:academyId/promotion/preview', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const schoolMap = buildSchoolMap();
  const group = schoolMap.get(req.params.academyId);
  if (!group) {
    res.status(404).json({ error: 'School not found.' });
    return;
  }

  const schoolStudents = db.students.filter((s) => group.teacher_ids.has(s.teacher_id));
  const studentIds = new Set(schoolStudents.map((s) => s.id));
  const schoolClasses = db.classes.filter((c) => group.teacher_ids.has(c.teacher_id));
  const schoolMarks = db.marks.filter((m) => studentIds.has(m.student_id));
  const schoolAttendance = db.attendance.filter((a) => studentIds.has(a.student_id));
  const schoolTestResults = db.test_results.filter((r) => studentIds.has(r.student_id));
  const schoolArchives = (db.academic_archives || []).filter(
    (a) => a.academy_id === group.academy_id
  );

  const preview = buildPromotionPreviewData({
    students: schoolStudents,
    classes: schoolClasses,
    marks: schoolMarks,
    attendance: schoolAttendance,
    testResults: schoolTestResults,
    archives: schoolArchives,
  });

  res.json({
    academy_id: group.academy_id,
    academy_name: group.academy_name,
    can_promote: true,
    ...preview,
  });
});

superAdminRouter.post('/schools/:academyId/promotion/execute', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const schoolMap = buildSchoolMap();
  const group = schoolMap.get(req.params.academyId);
  if (!group) {
    res.status(404).json({ error: 'School not found.' });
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
    res.status(400).json({ error: 'Please select a class (or All Eligible Classes) to promote.' });
    return;
  }

  const adminUser = db.users.find((u) => u.id === req.user?.userId);
  if (!Array.isArray(db.academic_archives)) db.academic_archives = [];
  if (!Array.isArray(db.badge_awards)) db.badge_awards = [];

  try {
    const result = executeAcademicPromotion({
      academyId: group.academy_id,
      academyName: group.academy_name,
      promotedById: req.user?.userId || 'super-admin',
      promotedByName: adminUser?.name || 'Platform Admin',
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
      teacherIds: group.teacher_ids,
      defaultTeacherId: group.teachers[0]?.id || group.academy_id,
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
      message: `Promoted ${result.batch.promoted_count} student(s) in ${group.academy_name}. Previous marks & attendance safely archived.`,
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Unable to execute promotion batch.' });
  }
});

// 17. Super Admin Global Security & Login Device Activity Oversight
superAdminRouter.get('/security-activity', (_req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const schoolMap = buildSchoolMap();
  const activities = [...(db.login_activities || [])].sort(
    (a, b) => new Date(b.logged_in_at).getTime() - new Date(a.logged_in_at).getTime()
  );

  const userSummaries = db.users.map((u) => {
    const teacherRec = db.teachers.find((t) => t.user_id === u.id);
    const studentRec = db.students.find((s) => s.user_id === u.id);
    const userLogs = activities.filter((a) => a.user_id === u.id);
    const latest = userLogs[0];

    let academyName = teacherRec?.academy_name || teacherRec?.institution || studentRec?.academy_name || '';
    if (studentRec) {
      for (const g of schoolMap.values()) {
        if (g.teacher_ids.has(studentRec.teacher_id)) {
          academyName = g.academy_name;
          break;
        }
      }
    }

    return {
      user_id: u.id,
      name: teacherRec?.name || studentRec?.name || u.name,
      email: u.email,
      role: isSuperAdminEmail(u.email) ? 'ADMIN' : (u.role?.toUpperCase() === 'TEACHER' ? 'TEACHER' : 'STUDENT'),
      login_id: teacherRec?.teacher_id || studentRec?.student_id || u.email,
      academy_name: academyName || 'Academiq Platform',
      is_active: u.is_active !== false && (studentRec ? studentRec.is_active !== false : true),
      is_super_admin: isSuperAdminEmail(u.email),
      session_version: u.session_version || 1,
      last_login_at: u.last_login_at || latest?.logged_in_at || null,
      last_device_label: latest?.device_label || 'No recorded login yet',
      last_ip_address: latest?.ip_address || '—',
      total_logins: userLogs.length,
      active_sessions: userLogs.filter((l) => !l.revoked && l.session_version === (u.session_version || 1)).length,
    };
  });

  userSummaries.sort((a, b) => {
    const aTime = a.last_login_at ? new Date(a.last_login_at).getTime() : 0;
    const bTime = b.last_login_at ? new Date(b.last_login_at).getTime() : 0;
    return bTime - aTime;
  });

  res.json({
    user_summaries: userSummaries,
    history: activities.slice(0, 250),
  });
});

superAdminRouter.post('/users/:userId/logout-all', (req: AuthenticatedRequest, res: Response) => {
  const { userId } = req.params;
  const db = getDB();
  const userRec = db.users.find((u) => u.id === userId);
  if (!userRec) {
    res.status(404).json({ error: 'User account not found.' });
    return;
  }

  const now = new Date().toISOString();
  userRec.session_version = (userRec.session_version || 1) + 1;
  userRec.updated_at = now;

  (db.login_activities || []).forEach((entry) => {
    if (entry.user_id === userRec.id && !entry.revoked) {
      entry.revoked = true;
      entry.revoked_at = now;
    }
  });

  saveDB();
  res.json({
    success: true,
    user_id: userRec.id,
    session_version: userRec.session_version,
    message: `All active sessions for ${userRec.name} have been signed out.`,
  });
});

// 18. Super Admin Feedback & Bug Reports Inbox
superAdminRouter.get('/feedback', (_req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const feedback = [...(db.feedback_reports || [])].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  res.json({
    feedback,
    counts: {
      total: feedback.length,
      open: feedback.filter((f) => f.status === 'open').length,
      reviewed: feedback.filter((f) => f.status === 'reviewed').length,
      resolved: feedback.filter((f) => f.status === 'resolved').length,
    },
  });
});

superAdminRouter.patch('/feedback/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { status, admin_note } = req.body || {};
  const db = getDB();
  const item = (db.feedback_reports || []).find((f) => f.id === id);
  if (!item) {
    res.status(404).json({ error: 'Feedback entry not found.' });
    return;
  }

  if (status === 'open' || status === 'reviewed' || status === 'resolved') {
    item.status = status;
  }
  if (admin_note !== undefined) {
    item.admin_note = String(admin_note).trim().slice(0, 600);
  }
  item.updated_at = new Date().toISOString();

  saveDB();
  res.json({ success: true, feedback: item });
});

// 19. Super Admin All-Schools Student Password Updates Log & Notifications
superAdminRouter.get('/password-updates', (_req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const updates = [...(db.password_updates || [])].sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
  );
  const unreadCount = updates.filter((u) => !u.seen_by_admin).length;
  res.json({
    updates,
    unread_count: unreadCount,
  });
});

superAdminRouter.post('/password-updates/mark-seen', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.body || {};
  const db = getDB();
  if (!Array.isArray(db.password_updates)) {
    db.password_updates = [];
  }

  db.password_updates.forEach((item) => {
    if (!id || item.id === id) {
      item.seen_by_admin = true;
    }
  });

  // Also sync notification drawer read status for security notifications
  (db.notifications || []).forEach((n) => {
    if (
      n.type === 'security' &&
      (!id || n.reference_id === id) &&
      (n.user_id === req.user?.userId || n.user_id === 'super-admin')
    ) {
      n.is_read = true;
    }
  });

  saveDB();
  res.json({
    success: true,
    unread_count: db.password_updates.filter((u) => !u.seen_by_admin).length,
  });
});







