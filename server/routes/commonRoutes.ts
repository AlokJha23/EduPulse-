import { Router, Response } from 'express';
import { getDB, saveDB } from '../db';
import { authenticateToken, AuthenticatedRequest, isSuperAdminEmail, parseUserAgentSummary } from '../auth';
import { Doubt, DoubtAttachment, DoubtReply, UserFeedbackItem } from '../../src/types';

export const commonRouter = Router();

// Apply auth to common routes
commonRouter.use(authenticateToken);

function normalizeClassVal(val?: unknown): string {
  return typeof val === 'string' ? val.trim().toLowerCase().replace(/\s+/g, ' ') : '';
}

function canonicalClassVal(val?: unknown): string {
  const s = normalizeClassVal(val);
  if (!s) return '';
  const match = s.match(/^(?:class|grade|std|standard)?\s*(\d{1,2})(?:st|nd|rd|th)?$/i);
  if (match) return `class ${parseInt(match[1], 10)}`;
  return s;
}

function isAllTargetVal(val?: unknown): boolean {
  const s = normalizeClassVal(val);
  return (
    s === '' ||
    s === 'all' ||
    s === 'all classes' ||
    s === 'all_classes' ||
    s === 'all students' ||
    s === 'all batches' ||
    s === 'all students & batches'
  );
}

function isAnnouncementVisible(a: any, student: any): boolean {
  if (!a.target_type || a.target_type === 'all') return true;
  if (a.target_type === 'class') {
    const tc = a.target_class || a.target_value;
    if (!tc || isAllTargetVal(tc)) return true;
    return canonicalClassVal(tc) === canonicalClassVal(student.class_name);
  }
  if (a.target_type === 'batch') {
    const tb = a.target_batch || a.target_value;
    if (!tb || isAllTargetVal(tb)) return true;
    return normalizeClassVal(tb) === normalizeClassVal(student.batch || student.batch_name);
  }
  if (a.target_type === 'students' && Array.isArray(a.target_student_ids)) {
    return a.target_student_ids.includes(student.id);
  }
  return true;
}

function isMaterialVisible(m: any, student: any): boolean {
  if ((m.visibility === 'specific' || m.visibility === 'selected') && Array.isArray(m.target_student_ids)) {
    return m.target_student_ids.includes(student.id);
  }
  if (m.visibility === 'batch' && m.target_batch) {
    return normalizeClassVal(m.target_batch) === normalizeClassVal(student.batch || student.batch_name);
  }
  if (m.visibility === 'all' || isAllTargetVal(m.class_name)) {
    return true;
  }
  return (
    canonicalClassVal(m.class_name) === canonicalClassVal(student.class_name) ||
    (!!m.target_batch && normalizeClassVal(m.target_batch) === normalizeClassVal(student.batch || student.batch_name))
  );
}

function getAcademyTeacherIdsForTeacher(teacherId?: string, userId?: string): Set<string> {
  const db = getDB();
  const ids = new Set<string>();
  const teacher = db.teachers.find(
    (t) => (teacherId && t.id === teacherId) || (userId && t.user_id === userId)
  );
  if (!teacher) {
    if (teacherId) ids.add(teacherId);
    return ids;
  }
  ids.add(teacher.id);
  const isPersonal = teacher.active_workspace_mode === 'personal';
  if (isPersonal) return ids;
  const academyId = teacher.academy_id || teacher.id;
  ids.add(academyId);
  db.teachers.forEach((t) => {
    if ((t.academy_id || t.id) === academyId) {
      ids.add(t.id);
    }
  });
  return ids;
}

function getAcademyTeacherIdsForStudent(studentTeacherId: string): Set<string> {
  const db = getDB();
  const directTeacher = db.teachers.find(
    (t) => t.id === studentTeacherId || t.academy_id === studentTeacherId
  );
  const academyId = directTeacher?.academy_id || studentTeacherId;
  const ids = new Set<string>([studentTeacherId, academyId]);
  db.teachers.forEach((t) => {
    if ((t.academy_id || t.id) === academyId) {
      ids.add(t.id);
    }
  });
  return ids;
}

function getRequestStudent(req: AuthenticatedRequest) {
  const db = getDB();
  return db.students.find(
    (s) =>
      s.user_id === req.user?.userId ||
      (req.user?.studentId && s.student_id === req.user.studentId) ||
      (req.user?.studentDocId && s.id === req.user.studentDocId)
  );
}

function getRequestTeacher(req: AuthenticatedRequest) {
  const db = getDB();
  return db.teachers.find(
    (t) => t.user_id === req.user?.userId || (req.user?.teacherId && t.id === req.user.teacherId)
  );
}

function cleanParam(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null') return undefined;
  return trimmed;
}

function normalizeAttachments(raw: unknown): DoubtAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((att) => att && (att.url || att.dataUrl))
    .map((att) => ({
      name: String(att.name || 'Attachment'),
      url: String(att.url || att.dataUrl),
      type: att.type || 'document',
      size: att.size ? String(att.size) : undefined,
    }));
}

// Notifications
commonRouter.get('/notifications', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const userId = req.user?.userId;
  const isAdmin = isSuperAdminEmail(req.user?.email);
  const userNotifs = db.notifications.filter(
    (n) => n.user_id === userId || (isAdmin && n.user_id === 'super-admin')
  );
  res.json(userNotifs.slice().reverse());
});

commonRouter.post('/notifications/:id/read', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const db = getDB();
  const isAdmin = isSuperAdminEmail(req.user?.email);
  const notif = db.notifications.find(
    (n) => n.id === id && (n.user_id === req.user?.userId || (isAdmin && n.user_id === 'super-admin'))
  );
  if (notif) {
    notif.is_read = true;
    saveDB();
  }
  res.json({ success: true });
});

commonRouter.post('/notifications/read-all', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const isAdmin = isSuperAdminEmail(req.user?.email);
  db.notifications.forEach((n) => {
    if (n.user_id === req.user?.userId || (isAdmin && n.user_id === 'super-admin')) {
      n.is_read = true;
    }
  });
  saveDB();
  res.json({ success: true });
});

// File Storage Abstraction Endpoint
commonRouter.post('/upload', (req: AuthenticatedRequest, res: Response) => {
  const { fileName, fileType, fileData, fileSize } = req.body;

  if (!fileName) {
    res.status(400).json({ error: 'File name is required.' });
    return;
  }

  const fileUrl =
    fileData && typeof fileData === 'string' && fileData.startsWith('data:')
      ? fileData
      : `https://storage.academiq.edu/uploads/${Date.now()}_${encodeURIComponent(fileName)}`;

  res.json({
    url: fileUrl,
    name: fileName,
    type: fileType || 'application/pdf',
    size: fileSize || '1.2 MB',
    uploaded_at: new Date().toISOString(),
  });
});

// =============================================================================
// Doubts Hub API (Bi-Directional Student <-> Faculty Q&A, School-Isolated)
// =============================================================================
function getScopedDoubtAccess(req: AuthenticatedRequest) {
  const db = getDB();
  const role = (req.user?.role || '').toUpperCase();

  if (role === 'TEACHER') {
    const teacher = getRequestTeacher(req);
    if (!teacher) return null;
    const allowedTeacherIds = getAcademyTeacherIdsForTeacher(teacher.id, teacher.user_id);
    const academyStudentIds = new Set(
      db.students.filter((s) => allowedTeacherIds.has(s.teacher_id)).map((s) => s.id)
    );
    return { role: 'TEACHER' as const, teacher, student: null, allowedTeacherIds, academyStudentIds };
  }

  const student = getRequestStudent(req);
  if (!student) return null;
  const allowedTeacherIds = getAcademyTeacherIdsForStudent(student.teacher_id);
  const academyStudentIds = new Set(
    db.students.filter((s) => allowedTeacherIds.has(s.teacher_id)).map((s) => s.id)
  );
  academyStudentIds.add(student.id);
  return { role: 'STUDENT' as const, teacher: null, student, allowedTeacherIds, academyStudentIds };
}

function doubtBelongsToScope(doubt: Doubt & { teacher_id?: string }, scope: NonNullable<ReturnType<typeof getScopedDoubtAccess>>): boolean {
  if (scope.academyStudentIds.has(doubt.student_id)) return true;
  if (doubt.teacher_id && scope.allowedTeacherIds.has(doubt.teacher_id)) return true;
  return false;
}

commonRouter.get('/doubts', (req: AuthenticatedRequest, res: Response) => {
  const scope = getScopedDoubtAccess(req);
  if (!scope) {
    res.json([]);
    return;
  }

  const db = getDB();
  const subject = cleanParam(req.query.subject);
  const status = cleanParam(req.query.status);
  const studentIdFilter = cleanParam(req.query.student_id);

  let list = (db.doubts || []).filter((d) => doubtBelongsToScope(d as any, scope));

  if (subject && normalizeClassVal(subject) !== 'all' && normalizeClassVal(subject) !== 'all subjects') {
    const targetSub = normalizeClassVal(subject);
    list = list.filter((d) => normalizeClassVal(d.subject) === targetSub);
  }

  if (status && normalizeClassVal(status) !== 'all') {
    if (status === 'open') {
      list = list.filter((d) => d.status !== 'resolved');
    } else {
      list = list.filter((d) => d.status === status);
    }
  }

  if (studentIdFilter) {
    list = list.filter((d) => d.student_id === studentIdFilter);
  }

  const enriched = list
    .map((d) => {
      const stu = db.students.find((s) => s.id === d.student_id);
      return {
        ...d,
        student_photo: d.student_photo || stu?.profile_photo || '',
        student_class: d.student_class || stu?.class_name || '',
        student_section: d.student_section || stu?.section || '',
        student_roll: d.student_roll || stu?.roll_number || '',
      };
    })
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  res.json(enriched);
});

commonRouter.post('/doubts', (req: AuthenticatedRequest, res: Response) => {
  const scope = getScopedDoubtAccess(req);
  if (!scope) {
    res.status(403).json({ error: 'Account profile not found for posting doubts.' });
    return;
  }

  const { subject, chapter, topic, title, description, priority, attachments } = req.body;
  if (!title || !String(title).trim() || !description || !String(description).trim()) {
    res.status(400).json({ error: 'Please provide both a doubt title and question description.' });
    return;
  }

  const db = getDB();
  const now = new Date().toISOString();
  const student = scope.student;
  const teacher = scope.teacher;
  const user = db.users.find((u) => u.id === req.user?.userId);

  const newDoubt: Doubt & { teacher_id?: string } = {
    id: `dbt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    student_id: student ? student.id : teacher!.id,
    teacher_id: student ? student.teacher_id : teacher!.id,
    student_name: student ? student.name : `${teacher!.name} (Faculty)`,
    student_roll: student?.roll_number || '',
    student_class: student?.class_name || 'All Classes',
    student_section: student?.section || 'A',
    student_photo: student?.profile_photo || user?.profile_photo || '',
    subject: (subject && String(subject).trim()) || 'All Subjects',
    chapter: chapter ? String(chapter).trim() : '',
    topic: topic ? String(topic).trim() : '',
    title: String(title).trim(),
    description: String(description).trim(),
    attachments: normalizeAttachments(attachments),
    status: 'open',
    priority: priority === 'urgent' ? 'urgent' : 'normal',
    upvotes: 0,
    upvoted_by: [],
    replies: [],
    created_at: now,
    updated_at: now,
  };

  if (!Array.isArray(db.doubts)) db.doubts = [];
  db.doubts.unshift(newDoubt);

  // Notify all faculty in the student's school/academy
  if (student) {
    const academyTeachers = db.teachers.filter((t) => scope.allowedTeacherIds.has(t.id));
    academyTeachers.forEach((tch) => {
      db.notifications.push({
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        user_id: tch.user_id,
        title: `New Student Doubt (${newDoubt.subject})`,
        message: `${student.name} (${student.class_name}) asked: "${newDoubt.title}"`,
        type: 'doubt',
        reference_id: newDoubt.id,
        is_read: false,
        created_at: now,
      });
    });
  }

  saveDB();
  res.status(201).json(newDoubt);
});

commonRouter.post('/doubts/:id/reply', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const scope = getScopedDoubtAccess(req);
  if (!scope) {
    res.status(403).json({ error: 'Account profile not found.' });
    return;
  }

  const db = getDB();
  const doubt = (db.doubts || []).find((d) => d.id === id);
  if (!doubt || !doubtBelongsToScope(doubt as any, scope)) {
    res.status(404).json({ error: 'Doubt not found in your school.' });
    return;
  }

  const { content, attachments, is_solution } = req.body;
  const cleanAttachments = normalizeAttachments(attachments);
  if ((!content || !String(content).trim()) && cleanAttachments.length === 0) {
    res.status(400).json({ error: 'Reply content or attachment is required.' });
    return;
  }

  const user = db.users.find((u) => u.id === req.user?.userId);
  const now = new Date().toISOString();
  const isTeacherAuthor = scope.role === 'TEACHER';

  const reply: DoubtReply = {
    id: `rpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    doubt_id: doubt.id,
    author_id: req.user?.userId || '',
    author_name: isTeacherAuthor
      ? `${scope.teacher!.name} (Faculty)`
      : scope.student!.name,
    author_role: isTeacherAuthor ? 'TEACHER' : 'STUDENT',
    author_photo:
      (isTeacherAuthor ? scope.teacher?.profile_photo : scope.student?.profile_photo) ||
      user?.profile_photo ||
      '',
    content: String(content || '').trim(),
    attachments: cleanAttachments,
    is_solution: isTeacherAuthor ? !!is_solution : false,
    created_at: now,
  };

  if (!Array.isArray(doubt.replies)) doubt.replies = [];
  doubt.replies.push(reply);

  if (isTeacherAuthor && is_solution) {
    doubt.status = 'resolved';
  } else if (doubt.status === 'open') {
    doubt.status = 'in_progress';
  } else if (!isTeacherAuthor && doubt.status === 'resolved') {
    doubt.status = 'in_progress';
  }
  doubt.updated_at = now;

  // Cross-notify between teacher and student
  if (isTeacherAuthor) {
    const targetStudent = db.students.find((s) => s.id === doubt.student_id);
    if (targetStudent && targetStudent.user_id) {
      db.notifications.push({
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        user_id: targetStudent.user_id,
        title: reply.is_solution ? 'Doubt Solved by Faculty' : 'New Faculty Reply on Doubt',
        message: `${scope.teacher!.name} replied to "${doubt.title}"`,
        type: 'doubt',
        reference_id: doubt.id,
        is_read: false,
        created_at: now,
      });
    }
  } else {
    const academyTeachers = db.teachers.filter((t) => scope.allowedTeacherIds.has(t.id));
    academyTeachers.forEach((tch) => {
      db.notifications.push({
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        user_id: tch.user_id,
        title: 'Student Follow-up on Doubt',
        message: `${scope.student!.name} replied on "${doubt.title}"`,
        type: 'doubt',
        reference_id: doubt.id,
        is_read: false,
        created_at: now,
      });
    });
  }

  saveDB();
  res.status(201).json(reply);
});

commonRouter.post('/doubts/:id/upvote', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const scope = getScopedDoubtAccess(req);
  if (!scope || !req.user?.userId) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  const db = getDB();
  const doubt = (db.doubts || []).find((d) => d.id === id);
  if (!doubt || !doubtBelongsToScope(doubt as any, scope)) {
    res.status(404).json({ error: 'Doubt not found.' });
    return;
  }

  if (!Array.isArray(doubt.upvoted_by)) doubt.upvoted_by = [];
  const userId = req.user.userId;
  const existingIdx = doubt.upvoted_by.indexOf(userId);
  let hasUpvoted = false;

  if (existingIdx >= 0) {
    doubt.upvoted_by.splice(existingIdx, 1);
    doubt.upvotes = Math.max(0, (doubt.upvotes || 1) - 1);
    hasUpvoted = false;
  } else {
    doubt.upvoted_by.push(userId);
    doubt.upvotes = (doubt.upvotes || 0) + 1;
    hasUpvoted = true;
  }

  saveDB();
  res.json({ upvotes: doubt.upvotes, hasUpvoted });
});

commonRouter.patch('/doubts/:id/status', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { status } = req.body;
  const scope = getScopedDoubtAccess(req);
  if (!scope || scope.role !== 'TEACHER') {
    res.status(403).json({ error: 'Only faculty can update doubt resolution status.' });
    return;
  }

  if (!['open', 'in_progress', 'resolved'].includes(status)) {
    res.status(400).json({ error: 'Invalid status value.' });
    return;
  }

  const db = getDB();
  const doubt = (db.doubts || []).find((d) => d.id === id);
  if (!doubt || !doubtBelongsToScope(doubt as any, scope)) {
    res.status(404).json({ error: 'Doubt not found.' });
    return;
  }

  doubt.status = status;
  doubt.updated_at = new Date().toISOString();

  if (status === 'resolved') {
    const targetStudent = db.students.find((s) => s.id === doubt.student_id);
    if (targetStudent && targetStudent.user_id) {
      db.notifications.push({
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        user_id: targetStudent.user_id,
        title: 'Doubt Marked Resolved',
        message: `Your doubt "${doubt.title}" was marked resolved by ${scope.teacher!.name}.`,
        type: 'doubt',
        reference_id: doubt.id,
        is_read: false,
        created_at: new Date().toISOString(),
      });
    }
  }

  saveDB();
  res.json(doubt);
});

// Global Search (Fast & Multi-Tenant Isolated)
commonRouter.get('/search', (req: AuthenticatedRequest, res: Response) => {
  const { q } = req.query;
  if (!q || typeof q !== 'string' || q.trim() === '') {
    res.json({ results: [] });
    return;
  }

  const query = q.trim().toLowerCase();
  const db = getDB();
  const role = (req.user?.role || '').toUpperCase();
  const results: Array<{ id: string; title: string; subtitle: string; type: string; url?: string }> = [];

  if (role === 'TEACHER') {
    const allowedIds = getAcademyTeacherIdsForTeacher(req.user?.teacherId, req.user?.userId);
    const academyStudentIds = new Set(
      db.students.filter((s) => allowedIds.has(s.teacher_id)).map((s) => s.id)
    );

    // Search students
    db.students
      .filter((s) => allowedIds.has(s.teacher_id))
      .filter(
        (s) =>
          s.name.toLowerCase().includes(query) ||
          s.student_id.toLowerCase().includes(query) ||
          (s.roll_number || '').toLowerCase().includes(query) ||
          (s.class_name || '').toLowerCase().includes(query) ||
          (s.email || '').toLowerCase().includes(query)
      )
      .slice(0, 15)
      .forEach((s) => {
        results.push({
          id: s.id,
          title: s.name,
          subtitle: `Student (${s.student_id}) • Roll #${s.roll_number} • ${s.class_name} ${s.section}`,
          type: 'student',
        });
      });

    // Search study materials
    db.materials
      .filter((m) => allowedIds.has(m.teacher_id))
      .filter(
        (m) =>
          m.title.toLowerCase().includes(query) ||
          (m.chapter || '').toLowerCase().includes(query) ||
          (m.topic || '').toLowerCase().includes(query) ||
          (m.subject || '').toLowerCase().includes(query) ||
          (m.class_name || '').toLowerCase().includes(query)
      )
      .slice(0, 15)
      .forEach((m) => {
        results.push({
          id: m.id,
          title: m.title,
          subtitle: `Study Note • ${m.subject} (${m.class_name} - ${m.chapter})`,
          type: 'material',
        });
      });

    // Search assignments
    db.assignments
      .filter((a) => allowedIds.has(a.teacher_id))
      .filter(
        (a) =>
          a.title.toLowerCase().includes(query) ||
          (a.subject || '').toLowerCase().includes(query) ||
          (a.class_name || '').toLowerCase().includes(query)
      )
      .slice(0, 10)
      .forEach((a) => {
        results.push({
          id: a.id,
          title: a.title,
          subtitle: `Assignment • ${a.subject} (${a.class_name})`,
          type: 'assignment',
        });
      });

    // Search CBT tests
    db.tests
      .filter((t) => allowedIds.has(t.teacher_id))
      .filter(
        (t) =>
          t.title.toLowerCase().includes(query) ||
          (t.subject || '').toLowerCase().includes(query) ||
          (t.class_name || '').toLowerCase().includes(query)
      )
      .slice(0, 10)
      .forEach((t) => {
        results.push({
          id: t.id,
          title: t.title,
          subtitle: `CBT Test • ${t.subject} (${t.class_name})`,
          type: 'test',
        });
      });

    // Search announcements
    db.announcements
      .filter((a) => allowedIds.has(a.teacher_id))
      .filter(
        (a) =>
          a.title.toLowerCase().includes(query) ||
          a.message.toLowerCase().includes(query)
      )
      .slice(0, 8)
      .forEach((a) => {
        results.push({
          id: a.id,
          title: a.title,
          subtitle: `Announcement • ${a.priority || 'normal'}`,
          type: 'announcement',
        });
      });

    // Search doubts
    (db.doubts || [])
      .filter((d) => academyStudentIds.has(d.student_id) || ((d as any).teacher_id && allowedIds.has((d as any).teacher_id)))
      .filter(
        (d) =>
          d.title.toLowerCase().includes(query) ||
          d.description.toLowerCase().includes(query) ||
          (d.subject || '').toLowerCase().includes(query) ||
          (d.student_name || '').toLowerCase().includes(query)
      )
      .slice(0, 8)
      .forEach((d) => {
        results.push({
          id: d.id,
          title: d.title,
          subtitle: `Doubt (${d.subject}) • ${d.student_name}`,
          type: 'doubt',
        });
      });
  } else if (role === 'STUDENT') {
    const student = getRequestStudent(req);
    if (!student) {
      res.json({ results: [] });
      return;
    }

    const academyTeachers = getAcademyTeacherIdsForStudent(student.teacher_id);
    const academyStudentIds = new Set(
      db.students.filter((s) => academyTeachers.has(s.teacher_id)).map((s) => s.id)
    );
    const stuClassNorm = canonicalClassVal(student.class_name);

    // Search study materials within student's school & class
    db.materials
      .filter((m) => academyTeachers.has(m.teacher_id) && isMaterialVisible(m, student))
      .filter(
        (m) =>
          m.title.toLowerCase().includes(query) ||
          (m.chapter || '').toLowerCase().includes(query) ||
          (m.topic || '').toLowerCase().includes(query) ||
          (m.subject || '').toLowerCase().includes(query)
      )
      .slice(0, 15)
      .forEach((m) => {
        results.push({
          id: m.id,
          title: m.title,
          subtitle: `Study Note • ${m.subject} (${m.chapter})`,
          type: 'material',
        });
      });

    // Search assignments within student's school & class
    db.assignments
      .filter(
        (a) =>
          academyTeachers.has(a.teacher_id) &&
          (isAllTargetVal(a.class_name) || canonicalClassVal(a.class_name) === stuClassNorm)
      )
      .filter(
        (a) =>
          a.title.toLowerCase().includes(query) ||
          (a.subject || '').toLowerCase().includes(query)
      )
      .slice(0, 10)
      .forEach((a) => {
        results.push({
          id: a.id,
          title: a.title,
          subtitle: `Homework • ${a.subject}`,
          type: 'assignment',
        });
      });

    // Search published tests within student's school & class
    db.tests
      .filter(
        (t) =>
          academyTeachers.has(t.teacher_id) &&
          t.is_published &&
          (isAllTargetVal(t.class_name) || canonicalClassVal(t.class_name) === stuClassNorm)
      )
      .filter(
        (t) =>
          t.title.toLowerCase().includes(query) ||
          (t.subject || '').toLowerCase().includes(query)
      )
      .slice(0, 10)
      .forEach((t) => {
        results.push({
          id: t.id,
          title: t.title,
          subtitle: `Online Test • ${t.subject}`,
          type: 'test',
        });
      });

    // Search announcements within student's school
    db.announcements
      .filter((a) => academyTeachers.has(a.teacher_id) && isAnnouncementVisible(a, student))
      .filter(
        (a) =>
          a.title.toLowerCase().includes(query) ||
          a.message.toLowerCase().includes(query)
      )
      .slice(0, 10)
      .forEach((a) => {
        results.push({
          id: a.id,
          title: a.title,
          subtitle: 'Announcement',
          type: 'announcement',
        });
      });

    // Search doubts within student's school
    (db.doubts || [])
      .filter((d) => academyStudentIds.has(d.student_id))
      .filter(
        (d) =>
          d.title.toLowerCase().includes(query) ||
          d.description.toLowerCase().includes(query) ||
          (d.subject || '').toLowerCase().includes(query)
      )
      .slice(0, 8)
      .forEach((d) => {
        results.push({
          id: d.id,
          title: d.title,
          subtitle: `Doubt • ${d.subject}`,
          type: 'doubt',
        });
      });
  }

  res.json({ results });
});

// =============================================================================
// User Feedback & Bug Report Submissions
// =============================================================================
commonRouter.post('/feedback', (req: AuthenticatedRequest, res: Response) => {
  const { category, rating, subject, message, current_view } = req.body || {};
  if (!subject || !String(subject).trim() || !message || !String(message).trim()) {
    res.status(400).json({ error: 'Please provide both a subject and feedback message.' });
    return;
  }

  const db = getDB();
  const user = db.users.find((u) => u.id === req.user?.userId);
  const teacher = getRequestTeacher(req);
  const student = getRequestStudent(req);
  const ua = parseUserAgentSummary(req);

  let academyId: string | undefined;
  let academyName: string | undefined;
  if (teacher) {
    academyId = teacher.academy_id || teacher.id;
    academyName = teacher.academy_name || teacher.institution;
  } else if (student) {
    const ownerTeacher = db.teachers.find(
      (t) => t.id === student.teacher_id || t.academy_id === student.teacher_id
    );
    academyId = ownerTeacher?.academy_id || student.teacher_id;
    academyName = student.academy_name || ownerTeacher?.academy_name || ownerTeacher?.institution;
  }

  const normalizedCat: UserFeedbackItem['category'] =
    category === 'bug' || category === 'feature' || category === 'ui_theme' ? category : 'general';
  const upperRole = (user?.role || req.user?.role || '').toUpperCase();
  const userRole: UserFeedbackItem['user_role'] = isSuperAdminEmail(user?.email || req.user?.email)
    ? 'ADMIN'
    : upperRole === 'TEACHER'
    ? 'TEACHER'
    : 'STUDENT';

  const now = new Date().toISOString();
  const item: UserFeedbackItem = {
    id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    user_id: user?.id || req.user?.userId,
    user_name: teacher?.name || student?.name || user?.name || req.user?.name || 'User',
    user_email: user?.email || req.user?.email || '',
    user_role: userRole,
    academy_id: academyId,
    academy_name: academyName,
    category: normalizedCat,
    rating: typeof rating === 'number' && rating >= 1 && rating <= 5 ? rating : undefined,
    subject: String(subject).trim().slice(0, 140),
    message: String(message).trim().slice(0, 2000),
    current_view: current_view ? String(current_view).trim().slice(0, 60) : undefined,
    device_label: ua.device_label,
    status: 'open',
    created_at: now,
    updated_at: now,
  };

  if (!Array.isArray(db.feedback_reports)) {
    db.feedback_reports = [];
  }
  db.feedback_reports.unshift(item);

  // Notify platform owner account
  const adminUsers = db.users.filter((u) => isSuperAdminEmail(u.email));
  adminUsers.forEach((adm) => {
    db.notifications.unshift({
      id: `notif-fb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      user_id: adm.id,
      title: `New ${normalizedCat === 'bug' ? 'Bug Report' : 'Feedback'}: ${item.subject}`,
      message: `${item.user_name} (${item.academy_name || item.user_role}) submitted feedback.`,
      type: 'announcement',
      reference_id: item.id,
      is_read: false,
      created_at: now,
    });
  });

  saveDB();
  res.status(201).json({
    success: true,
    feedback: item,
    message: 'Thank you! Your feedback has been submitted successfully.',
  });
});

commonRouter.get('/feedback/my', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const list = (db.feedback_reports || [])
    .filter((f) => f.user_id && f.user_id === req.user?.userId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  res.json({ feedback: list });
});

