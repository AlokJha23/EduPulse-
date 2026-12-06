import crypto from 'crypto';
import { Router, Response } from 'express';
import { getDB, saveDB } from '../db';
import {
  authenticateToken,
  requireSuperAdmin,
  AuthenticatedRequest,
  isSuperAdminEmail,
  getAcademyEnabledFeatures,
  hashPassword,
} from '../auth';
import { adminAuth } from '../../src/lib/firebase-admin';
import { normalizeFeatureKeys, SCHOOL_FEATURES_CATALOG } from '../../src/utils/featureFlags';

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

  activity.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());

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

  // Best-effort sync for educators who originally authenticated via Firebase Email/Password
  try {
    await adminAuth.updateUser(userRec.id, { password: tempPassword });
  } catch {
    // Non-Firebase or local-DB-only accounts authenticate cleanly via bcrypt password_hash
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

