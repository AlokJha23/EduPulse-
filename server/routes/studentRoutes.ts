import { Router, Response } from 'express';
import { getDB, saveDB } from '../db';
import {
  authenticateToken,
  requireStudent,
  requireAcademyFeature,
  AuthenticatedRequest,
} from '../auth';
import {
  AssignmentSubmission,
  TestResult,
  LeaveRequest,
  CommunityPost,
  CommunityReply,
  GalleryPhoto,
  StudentBadgeAward,
  StudyExamTarget,
  StudyChecklistTask,
  StudyFocusSession,
} from '../../src/types';
import {
  buildClassmatesDirectory,
  buildStudentLeaderboardEntries,
  isSameClassName,
  rankClassEntries,
} from '../../src/utils/gamificationEngine';
import {
  buildStudyPlannerPayload,
  generateSmartDailyStudyPlan,
  getLocalDateKey,
} from '../../src/utils/studyPlannerEngine';
import { sendAdminDataUpdate } from '../services/adminSyncService';

export const studentRouter = Router();

// Apply auth & student role check to all student routes
studentRouter.use(authenticateToken);
studentRouter.use(requireStudent);

// Helper to clean query parameters (guards against 'undefined', 'null', empty strings)
function cleanParam(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null') return undefined;
  return trimmed;
}

function normalizeStr(val: unknown): string {
  return typeof val === 'string' ? val.trim().toLowerCase().replace(/\s+/g, ' ') : '';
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

function isClassMatch(itemClass: unknown, studentClass: unknown): boolean {
  if (!itemClass || isAllClasses(itemClass)) return true;
  return canonicalClass(itemClass) === canonicalClass(studentClass);
}

function isMaterialVisibleToStudent(m: any, student: any): boolean {
  if ((m.visibility === 'specific' || m.visibility === 'selected') && Array.isArray(m.target_student_ids)) {
    return m.target_student_ids.includes(student.id);
  }
  if (m.visibility === 'batch' && m.target_batch) {
    return normalizeStr(m.target_batch) === normalizeStr(student.batch || student.batch_name);
  }
  if (m.visibility === 'all' || isAllClasses(m.class_name)) {
    return true;
  }
  return (
    isClassMatch(m.class_name, student.class_name) ||
    (!!m.target_batch && normalizeStr(m.target_batch) === normalizeStr(student.batch || student.batch_name))
  );
}

function isAnnouncementVisibleToStudent(a: any, student: any): boolean {
  if (!a.target_type || a.target_type === 'all') return true;
  if (a.target_type === 'class') {
    const targetCls = a.target_class || a.target_value;
    if (!targetCls || isAllClasses(targetCls)) return true;
    return isClassMatch(targetCls, student.class_name);
  }
  if (a.target_type === 'batch') {
    const targetBatch = a.target_batch || a.target_value;
    if (!targetBatch || isAllClasses(targetBatch)) return true;
    return normalizeStr(targetBatch) === normalizeStr(student.batch || student.batch_name);
  }
  if (a.target_type === 'students' && Array.isArray(a.target_student_ids)) {
    return a.target_student_ids.includes(student.id);
  }
  return true;
}

// Helper to get student record
function getStudentRecord(req: AuthenticatedRequest) {
  const db = getDB();
  return db.students.find(
    (s) =>
      s.user_id === req.user?.userId ||
      s.student_id === req.user?.studentId ||
      s.id === req.user?.studentDocId
  );
}

// Helper to get all faculty teacher IDs for a student's academy
function getStudentAcademyTeacherIds(studentTeacherId: string): Set<string> {
  const db = getDB();
  const directTeacher = db.teachers.find(
    (t) => t.id === studentTeacherId || t.academy_id === studentTeacherId
  );
  const academyId = directTeacher?.academy_id || studentTeacherId;
  const ids = new Set<string>();
  ids.add(studentTeacherId);
  ids.add(academyId);
  db.teachers.forEach((t) => {
    if ((t.academy_id || t.id) === academyId) {
      ids.add(t.id);
    }
  });
  return ids;
}

// 1. Student Dashboard Summary
studentRouter.get('/dashboard', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);

  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const academyTeachers = getStudentAcademyTeacherIds(student.teacher_id);
  const today = new Date().toISOString().split('T')[0];

  // Today's attendance
  const todayAtt = db.attendance.find(
    (a) => a.student_id === student.id && a.date === today
  );

  // Overall attendance
  const allAtt = db.attendance.filter((a) => a.student_id === student.id);
  const presentDays = allAtt.filter((a) => a.status === 'present').length;
  const attendancePercentage =
    allAtt.length > 0 ? Math.round((presentDays / allAtt.length) * 100) : 0;

  // Assignments for this student's class across academy teachers
  const classAssignments = db.assignments.filter(
    (a) => academyTeachers.has(a.teacher_id) && isClassMatch(a.class_name, student.class_name)
  );
  const submissions = db.assignment_submissions.filter((s) => s.student_id === student.id);

  const pendingAssignments = classAssignments.filter(
    (a) => !submissions.some((s) => s.assignment_id === a.id)
  );

  // Tests
  const classTests = db.tests.filter(
    (t) => academyTeachers.has(t.teacher_id) && isClassMatch(t.class_name, student.class_name) && t.is_published
  );
  const testResults = db.test_results.filter((r) => r.student_id === student.id);
  const upcomingTests = classTests.filter(
    (t) => !testResults.some((r) => r.test_id === t.id)
  );

  // Recent materials
  const recentMaterials = db.materials
    .filter((m) => academyTeachers.has(m.teacher_id) && isMaterialVisibleToStudent(m, student))
    .slice(-6)
    .reverse();

  // Announcements
  const announcements = db.announcements
    .filter(
      (a) => academyTeachers.has(a.teacher_id) && isAnnouncementVisibleToStudent(a, student)
    )
    .slice(-4)
    .reverse();

  // Marks summary
  const studentMarks = db.marks.filter((m) => m.student_id === student.id);
  const avgMarks =
    studentMarks.length > 0
      ? Math.round(
          studentMarks.reduce((acc, curr) => acc + curr.percentage, 0) / studentMarks.length
        )
      : null;

  res.json({
    student,
    today_attendance: todayAtt ? todayAtt.status : 'not_marked',
    attendance_percentage: attendancePercentage,
    total_attendance_days: allAtt.length,
    present_days: presentDays,
    pending_assignments: pendingAssignments,
    upcoming_tests: upcomingTests,
    recent_materials: recentMaterials,
    recent_announcements: announcements,
    latest_marks: studentMarks.slice(-3).reverse(),
    average_performance: avgMarks,
  });
});

// 2. Study Materials & Notes
studentRouter.get('/materials', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const search = cleanParam(req.query.search);
  const subject = cleanParam(req.query.subject);
  const chapter = cleanParam(req.query.chapter);
  const bookmarkedOnly =
    cleanParam(req.query.bookmarked_only) === 'true' ||
    cleanParam(req.query.bookmarked) === 'true';

  const academyTeachers = getStudentAcademyTeacherIds(student.teacher_id);

  const materials = db.materials.filter(
    (m) => academyTeachers.has(m.teacher_id) && isMaterialVisibleToStudent(m, student)
  );

  // Student bookmarks
  const studentBookmarks = new Set(
    db.bookmarks.filter((b) => b.student_id === student.id).map((b) => b.material_id)
  );

  let enriched = materials.map((m) => ({
    ...m,
    is_bookmarked: studentBookmarks.has(m.id),
  }));

  if (bookmarkedOnly) {
    enriched = enriched.filter((m) => m.is_bookmarked);
  }

  if (search) {
    const q = search.toLowerCase();
    enriched = enriched.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        (m.chapter && m.chapter.toLowerCase().includes(q)) ||
        (m.topic && m.topic.toLowerCase().includes(q)) ||
        (m.subject && m.subject.toLowerCase().includes(q)) ||
        (m.description && m.description.toLowerCase().includes(q))
    );
  }

  if (subject && normalizeStr(subject) !== 'all' && normalizeStr(subject) !== 'all subjects') {
    const targetSub = normalizeStr(subject);
    enriched = enriched.filter((m) => normalizeStr(m.subject) === targetSub);
  }

  if (chapter) {
    const targetChap = normalizeStr(chapter);
    enriched = enriched.filter((m) => normalizeStr(m.chapter) === targetChap);
  }

  res.json(enriched.reverse());
});

// Bookmark Toggle
studentRouter.post('/materials/:id/bookmark', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const existingIdx = db.bookmarks.findIndex(
    (b) => b.student_id === student.id && b.material_id === id
  );

  const material = db.materials.find((m) => m.id === id);
  let isBookmarked = false;

  if (existingIdx >= 0) {
    db.bookmarks.splice(existingIdx, 1);
    if (material && material.bookmarks_count && material.bookmarks_count > 0) {
      material.bookmarks_count -= 1;
    }
    isBookmarked = false;
  } else {
    db.bookmarks.push({
      id: `bmk-${Date.now()}`,
      student_id: student.id,
      material_id: id,
      created_at: new Date().toISOString(),
    });
    if (material) {
      material.bookmarks_count = (material.bookmarks_count || 0) + 1;
    }
    isBookmarked = true;
  }

  saveDB();
  res.json({ is_bookmarked: isBookmarked });
});

// 3. Assignments & Homework
studentRouter.get('/assignments', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const academyTeachers = getStudentAcademyTeacherIds(student.teacher_id);
  const classAssignments = db.assignments.filter(
    (a) => academyTeachers.has(a.teacher_id) && isClassMatch(a.class_name, student.class_name)
  );

  const submissions = db.assignment_submissions.filter((s) => s.student_id === student.id);

  const list = classAssignments.map((asg) => {
    const sub = submissions.find((s) => s.assignment_id === asg.id);
    const normalizedSub = sub
      ? {
          ...sub,
          marks_obtained: sub.marks_obtained ?? sub.marks,
        }
      : null;
    const isOverdue = new Date(asg.due_date).getTime() < Date.now() && !sub;

    return {
      ...asg,
      submission: normalizedSub,
      my_submission: normalizedSub,
      status: sub ? sub.status : isOverdue ? 'overdue' : 'pending',
    };
  });

  res.json(list.reverse());
});

// Submit Homework
studentRouter.post('/assignments/:id/submit', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { content_text, file_url, file_name } = req.body;

  if (!content_text && !file_url) {
    res.status(400).json({ error: 'Please provide text solutions or an uploaded file.' });
    return;
  }

  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const academyTeachers = getStudentAcademyTeacherIds(student.teacher_id);
  const assignment = db.assignments.find(
    (a) => a.id === id && academyTeachers.has(a.teacher_id)
  );
  if (!assignment) {
    res.status(404).json({ error: 'Assignment not found.' });
    return;
  }

  const existingSub = db.assignment_submissions.find(
    (s) => s.assignment_id === id && s.student_id === student.id
  );

  const isLate = new Date(assignment.due_date).getTime() < Date.now();

  if (existingSub) {
    existingSub.content_text = content_text || existingSub.content_text;
    existingSub.file_url = file_url || existingSub.file_url;
    existingSub.file_name = file_name || existingSub.file_name;
    existingSub.submitted_at = new Date().toISOString();
    existingSub.status = isLate ? 'late' : 'submitted';
  } else {
    const newSub: AssignmentSubmission = {
      id: `sub-${Date.now()}`,
      assignment_id: id,
      student_id: student.id,
      student_name: student.name,
      student_roll: student.roll_number,
      teacher_id: assignment.teacher_id,
      content_text: content_text || '',
      file_url: file_url || undefined,
      file_name: file_name || undefined,
      submitted_at: new Date().toISOString(),
      status: isLate ? 'late' : 'submitted',
    };
    db.assignment_submissions.push(newSub);
  }

  // Notify all teachers in the student's academy (creator + co-faculty)
  const teachersToNotify = db.teachers.filter(
    (t) => academyTeachers.has(t.id) || t.id === assignment.teacher_id
  );
  teachersToNotify.forEach((tch) => {
    db.notifications.push({
      id: `notif-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      user_id: tch.user_id,
      title: 'New Student Submission',
      message: `${student.name} submitted assignment: "${assignment.title}".`,
      type: 'assignment',
      reference_id: assignment.id,
      is_read: false,
      created_at: new Date().toISOString(),
    });
  });

  saveDB();

  sendAdminDataUpdate('HOMEWORK_SUBMITTED', `Homework Submission: ${student.name} (#${student.roll_number}) submitted "${assignment.title}"`, {
    student_id: student.student_id,
    student_name: student.name,
    class_name: student.class_name,
    assignment_title: assignment.title,
    submitted_at: new Date().toISOString(),
    is_late: isLate,
  }).catch(() => {});

  res.status(201).json({ success: true, message: 'Assignment submitted successfully!' });
});

// 4. Online Tests & Quizzes
studentRouter.get('/tests', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const academyTeachers = getStudentAcademyTeacherIds(student.teacher_id);
  const classTests = db.tests.filter(
    (t) =>
      academyTeachers.has(t.teacher_id) &&
      isClassMatch(t.class_name, student.class_name) &&
      t.is_published
  );

  const results = db.test_results.filter((r) => r.student_id === student.id);

  const list = classTests.map((t) => {
    const resItem = results.find((r) => r.test_id === t.id);
    const questionsCount = db.test_questions.filter((q) => q.test_id === t.id).length;

    return {
      ...t,
      questions_count: questionsCount,
      is_completed: !!resItem,
      result: resItem || null,
    };
  });

  res.json(list.reverse());
});

// Start / Take Test (Fetch questions with answers stripped for security)
studentRouter.get('/tests/:id/take', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const academyTeachers = getStudentAcademyTeacherIds(student.teacher_id);
  const test = db.tests.find(
    (t) =>
      t.id === id &&
      academyTeachers.has(t.teacher_id) &&
      isClassMatch(t.class_name, student.class_name)
  );

  if (!test) {
    res.status(404).json({ error: 'Test not found or not assigned to your class.' });
    return;
  }

  // Check if already taken
  const existingResult = db.test_results.find(
    (r) => r.test_id === id && r.student_id === student.id
  );

  const questions = db.test_questions.filter((q) => q.test_id === id);

  // Strip correct answer if test not completed yet
  const safeQuestions = questions.map((q) => ({
    id: q.id,
    test_id: q.test_id,
    section: q.section,
    question_text: q.question_text,
    question_type: q.question_type,
    image_url: q.image_url,
    diagram_url: q.diagram_url,
    option_a: q.option_a,
    option_a_image: q.option_a_image,
    option_b: q.option_b,
    option_b_image: q.option_b_image,
    option_c: q.option_c,
    option_c_image: q.option_c_image,
    option_d: q.option_d,
    option_d_image: q.option_d_image,
    marks: q.marks,
    positive_marks: q.positive_marks ?? q.marks ?? 4,
    negative_marks: q.negative_marks ?? 0,
    // Only send correct_option and explanation if already completed
    correct_option: existingResult ? q.correct_option : undefined,
    explanation: existingResult ? q.explanation : undefined,
  }));

  res.json({
    test,
    questions: safeQuestions,
    existing_result: existingResult || null,
  });
});

// Submit Test Answers
studentRouter.post('/tests/:id/submit', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const rawPayload = req.body;

  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const academyTeachers = getStudentAcademyTeacherIds(student.teacher_id);
  const test = db.tests.find(
    (t) =>
      t.id === id &&
      academyTeachers.has(t.teacher_id) &&
      isClassMatch(t.class_name, student.class_name)
  );
  if (!test) {
    res.status(404).json({ error: 'Test not found or access denied.' });
    return;
  }

  const existingResult = db.test_results.find(
    (r) => r.test_id === id && r.student_id === student.id
  );
  if (existingResult) {
    res.status(400).json({ error: 'You have already submitted this test.' });
    return;
  }

  // Normalize answer format (supports { answers: ... }, flat { qId: 'A' }, or array)
  const answerMap: Record<string, string> = {};
  const rawAnswers = rawPayload && typeof rawPayload === 'object' && 'answers' in rawPayload
    ? rawPayload.answers
    : rawPayload;

  if (Array.isArray(rawAnswers)) {
    rawAnswers.forEach((a: any) => {
      if (a?.question_id && a?.selected_option) {
        answerMap[a.question_id] = String(a.selected_option);
      }
    });
  } else if (rawAnswers && typeof rawAnswers === 'object') {
    Object.entries(rawAnswers).forEach(([k, v]) => {
      if (typeof v === 'string' && v.trim()) {
        answerMap[k] = v.trim();
      }
    });
  }

  const questions = db.test_questions.filter((q) => q.test_id === id);

  let marksObtained = 0;
  let totalMaxMarks = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unattemptedCount = 0;
  const sectionScores: Record<string, { score: number; max: number; correct: number; total: number }> = {};

  questions.forEach((q, idx) => {
    const posMarks = Number(q.positive_marks ?? q.marks ?? 4);
    const negMarks = Number(q.negative_marks ?? 0);
    const secName = q.section || test.subject || 'General';
    if (!sectionScores[secName]) {
      sectionScores[secName] = { score: 0, max: 0, correct: 0, total: 0 };
    }
    sectionScores[secName].max += posMarks;
    sectionScores[secName].total += 1;
    totalMaxMarks += posMarks;

    const studentChoice = answerMap[q.id] || answerMap[String(idx)];
    if (!studentChoice) {
      unattemptedCount++;
    } else if (
      q.question_type === 'mcq' &&
      studentChoice.toUpperCase() === (q.correct_option || '').toUpperCase()
    ) {
      marksObtained += posMarks;
      correctCount++;
      sectionScores[secName].score += posMarks;
      sectionScores[secName].correct += 1;
    } else if (q.question_type === 'mcq') {
      marksObtained -= negMarks;
      incorrectCount++;
      sectionScores[secName].score -= negMarks;
    }
  });

  const safeMarks = Math.max(0, marksObtained);
  const percentage = totalMaxMarks > 0 ? Math.max(0, Math.round((safeMarks / totalMaxMarks) * 100)) : 0;
  const attemptedCount = questions.length - unattemptedCount;
  const accuracy = attemptedCount > 0 ? Math.round((correctCount / attemptedCount) * 100) : 0;

  let grade = 'F';
  if (percentage >= 90) grade = 'A+';
  else if (percentage >= 80) grade = 'A';
  else if (percentage >= 70) grade = 'B';
  else if (percentage >= 60) grade = 'C';
  else if (percentage >= 50) grade = 'D';

  const newResult: TestResult = {
    id: `res-${Date.now()}`,
    test_id: id,
    test_title: test.title,
    student_id: student.id,
    student_name: student.name,
    student_roll: student.roll_number,
    teacher_id: test.teacher_id,
    marks_obtained: safeMarks,
    score_obtained: safeMarks,
    max_marks: totalMaxMarks,
    total_marks: totalMaxMarks,
    percentage,
    grade,
    passed: percentage >= 40,
    total_attempted: attemptedCount,
    correct_count: correctCount,
    incorrect_count: incorrectCount,
    unattempted_count: unattemptedCount,
    accuracy,
    section_scores: sectionScores,
    student_answers: answerMap,
    status: 'graded',
    remarks:
      percentage >= 80
        ? 'Great performance!'
        : percentage >= 50
        ? 'Good effort, review incorrect questions.'
        : 'Needs revision.',
    attempted_at: new Date().toISOString(),
    completed_at: new Date().toISOString(),
  };

  db.test_results.push(newResult);

  // Compute rank within this test
  const allTestResults = db.test_results
    .filter((r) => r.test_id === id)
    .sort((a, b) => (b.marks_obtained ?? 0) - (a.marks_obtained ?? 0));
  const rank = allTestResults.findIndex((r) => r.id === newResult.id) + 1;
  newResult.rank = rank > 0 ? rank : 1;
  newResult.percentile =
    allTestResults.length > 1
      ? Math.round(((allTestResults.length - newResult.rank) / (allTestResults.length - 1)) * 100)
      : 100;

  // Notify all teachers in the student's academy (creator + co-faculty)
  const teachersToNotify = db.teachers.filter(
    (t) => academyTeachers.has(t.id) || t.id === test.teacher_id
  );
  teachersToNotify.forEach((tch) => {
    db.notifications.push({
      id: `notif-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      user_id: tch.user_id,
      title: 'Student Attempted Test',
      message: `${student.name} completed "${test.title}" (${safeMarks}/${totalMaxMarks} - ${grade}).`,
      type: 'test',
      reference_id: test.id,
      is_read: false,
      created_at: new Date().toISOString(),
    });
  });

  saveDB();

  sendAdminDataUpdate('TEST_COMPLETED', `Student Test Result: ${student.name} scored ${safeMarks}/${totalMaxMarks} (${percentage}% - ${grade}) on "${test.title}"`, {
    student_id: student.student_id,
    student_name: student.name,
    test_title: test.title,
    marks_obtained: safeMarks,
    max_marks: totalMaxMarks,
    percentage,
    grade,
    attempted_at: newResult.attempted_at,
  }).catch(() => {});

  // Return questions with answers revealed for immediate review scorecard
  const solutionQuestions = questions.map((q) => ({
    ...q,
    positive_marks: q.positive_marks ?? q.marks ?? 4,
    negative_marks: q.negative_marks ?? 0,
  }));

  res.status(201).json({
    result: newResult,
    questions: solutionQuestions,
    message: 'Test submitted and automatically evaluated!',
  });
});

// 5. Attendance (Student's own record view only)
studentRouter.get('/attendance', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const records = db.attendance
    .filter((a) => a.student_id === student.id)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const total = records.length;
  const present = records.filter((a) => a.status === 'present').length;
  const absent = records.filter((a) => a.status === 'absent').length;
  const late = records.filter((a) => a.status === 'late').length;
  const leave = records.filter((a) => a.status === 'leave').length;

  const percentage = total > 0 ? Math.round((present / total) * 100) : 0;

  res.json({
    records,
    summary: {
      total_days: total,
      present,
      absent,
      late,
      leave,
      percentage,
    },
  });
});

// 6. Marks & Progress
studentRouter.get('/marks', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const marks = db.marks
    .filter((m) => m.student_id === student.id)
    .sort((a, b) => new Date(b.exam_date).getTime() - new Date(a.exam_date).getTime());

  const testResults = db.test_results
    .filter((r) => r.student_id === student.id)
    .sort((a, b) => new Date(b.attempted_at || b.completed_at || '').getTime() - new Date(a.attempted_at || a.completed_at || '').getTime());

  const avgPercentage =
    marks.length > 0
      ? Math.round(marks.reduce((acc, curr) => acc + curr.percentage, 0) / marks.length)
      : null;

  res.json({
    academic_marks: marks,
    test_results: testResults,
    overall_percentage: avgPercentage,
  });
});

// 7. Announcements
studentRouter.get('/announcements', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const academyTeachers = getStudentAcademyTeacherIds(student.teacher_id);
  const announcements = db.announcements.filter(
    (a) => academyTeachers.has(a.teacher_id) && isAnnouncementVisibleToStudent(a, student)
  );

  res.json(announcements.reverse());
});

function getStudentSchoolBranding(student: ReturnType<typeof getStudentRecord>) {
  const db = getDB();
  if (!student) {
    return {
      academyName: 'Academiq Campus',
      academyCode: '',
      academyLogo: '',
      teacher: null,
    };
  }
  const directTeacher = db.teachers.find(
    (t) => t.id === student.teacher_id || t.academy_id === student.teacher_id
  );
  const academyId = directTeacher?.academy_id || directTeacher?.id || student.teacher_id;
  const peers = db.teachers.filter((t) => (t.academy_id || t.id) === academyId);
  const owner =
    peers.find((t) => t.id === academyId) ||
    peers.find((t) => t.role_in_academy === 'HEAD_TEACHER') ||
    directTeacher;

  return {
    academyName:
      owner?.academy_name ||
      owner?.institution ||
      student.academy_name ||
      directTeacher?.academy_name ||
      directTeacher?.institution ||
      'Academiq Campus',
    academyCode: owner?.academy_code || student.academy_code || directTeacher?.academy_code || '',
    academyLogo:
      owner?.academy_logo ||
      peers.find((t) => !!t.academy_logo)?.academy_logo ||
      student.academy_logo ||
      directTeacher?.academy_logo ||
      '',
    teacher: directTeacher || owner || null,
  };
}

// 8. Profile & Allowed Updates
studentRouter.get('/profile', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const user = db.users.find((u) => u.id === student.user_id);
  const branding = getStudentSchoolBranding(student);
  const teacher = branding.teacher;

  const { student_updated_password: _hiddenPwd, ...safeStudent } = student;
  const enrichedStudent = {
    ...safeStudent,
    phone: student.phone || user?.phone || '',
    profile_photo: student.profile_photo || user?.profile_photo || '',
    academy_name: branding.academyName,
    academy_code: branding.academyCode,
    academy_logo: branding.academyLogo,
  };

  res.json({
    student: enrichedStudent,
    teacher: teacher ? { name: teacher.name, email: teacher.email, subject: teacher.subject } : null,
    account: user ? { email: user.email, name: user.name, phone: user.phone, profile_photo: user.profile_photo } : null,
  });
});

studentRouter.put('/profile', (req: AuthenticatedRequest, res: Response) => {
  const {
    phone,
    parent_phone,
    address,
    profile_photo,
    dob,
    emergency_contact,
    blood_group,
    bio,
  } = req.body;
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  if (phone !== undefined) student.phone = String(phone).trim();
  if (parent_phone !== undefined) student.parent_phone = String(parent_phone).trim();
  if (address !== undefined) student.address = String(address).trim();
  if (profile_photo !== undefined) student.profile_photo = String(profile_photo).trim();
  if (dob !== undefined) student.dob = String(dob).trim();
  if (emergency_contact !== undefined) student.emergency_contact = String(emergency_contact).trim();
  if (blood_group !== undefined) student.blood_group = String(blood_group).trim();
  if (bio !== undefined) student.bio = String(bio).trim();

  const user = db.users.find((u) => u.id === student.user_id);
  if (user) {
    if (phone !== undefined) user.phone = student.phone;
    if (profile_photo !== undefined) user.profile_photo = student.profile_photo;
    user.updated_at = new Date().toISOString();
  }

  const branding = getStudentSchoolBranding(student);
  const { student_updated_password: _hiddenPwd, ...safeStudent } = student;
  const enrichedStudent = {
    ...safeStudent,
    academy_name: branding.academyName,
    academy_code: branding.academyCode,
    academy_logo: branding.academyLogo,
  };

  saveDB();
  const { password_hash, ...safeUser } = user || {};
  res.json({ student: enrichedStudent, user: safeUser, message: 'Profile updated successfully.' });
});

// 9. Student School / Tuition Public Directory (Strictly Filtered by Admin Settings)
const STUDENT_FIELD_LABELS: Record<string, string> = {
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

studentRouter.get('/school-profile', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const branding = getStudentSchoolBranding(student);
  const directTeacher = branding.teacher;
  const academyId = directTeacher?.academy_id || directTeacher?.id || student.teacher_id;
  const peers = db.teachers.filter((t) => (t.academy_id || t.id) === academyId);
  const owner =
    peers.find((t) => t.id === academyId) ||
    peers.find((t) => t.role_in_academy === 'HEAD_TEACHER') ||
    directTeacher;

  const sp = owner?.school_profile || peers.find((t) => !!t.school_profile)?.school_profile;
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

  const visibleExtras = allowedKeys
    .filter((key) => Boolean(STUDENT_FIELD_LABELS[key]) && Boolean(fullValues[key]))
    .map((key) => ({
      key,
      label: STUDENT_FIELD_LABELS[key],
      value: fullValues[key],
    }));

  res.json({
    school_profile: {
      academy_name: branding.academyName,
      academy_logo: branding.academyLogo,
      principal_name: sp?.principal_name || '',
      vice_principal_name: sp?.vice_principal_name || '',
      branding_accent_color: sp?.branding_accent_color || '',
      principal_signature_png: sp?.principal_signature_png || '',
      official_stamp_png: sp?.official_stamp_png || '',
      watermark_text: sp?.watermark_text || '',
      visible_extras: visibleExtras,
    },
  });
});

// ==========================================
// 10. Admin-Allocated Optional Student Modules (Strictly Feature-Gated)
// ==========================================

function resolveStudentAcademyId(student: NonNullable<ReturnType<typeof getStudentRecord>>): string {
  const db = getDB();
  const ownerTeacher = db.teachers.find(
    (t) => t.id === student.teacher_id || t.academy_id === student.teacher_id
  );
  return ownerTeacher?.academy_id || student.teacher_id;
}

// 10A. ID Card & Exam Admit Card Data (`id_admit_cards`)
studentRouter.get(
  '/admit-card',
  requireAcademyFeature('id_admit_cards'),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDB();
    const student = getStudentRecord(req);
    if (!student) {
      res.status(404).json({ error: 'Student record not found.' });
      return;
    }

    const branding = getStudentSchoolBranding(student);
    const academyId = resolveStudentAcademyId(student);
    const ownerTeacher = db.teachers.find((t) => (t.academy_id || t.id) === academyId && t.school_profile);
    const sp = ownerTeacher?.school_profile;

    const admitConfigs = (db.admit_card_configs || [])
      .filter(
        (c) =>
          c.academy_id === academyId &&
          (isAllClasses(c.class_name) || isClassMatch(c.class_name, student.class_name))
      )
      .reverse();

    res.json({
      student: {
        ...student,
        academy_name: branding.academyName,
        academy_code: branding.academyCode,
        academy_logo: branding.academyLogo,
      },
      school: {
        academy_name: branding.academyName,
        academy_code: branding.academyCode,
        academy_logo: branding.academyLogo,
        principal_name: sp?.principal_name || '',
        contact_phone: sp?.contact_phone || '',
        address: [sp?.address, sp?.city_state].filter(Boolean).join(', '),
        branding_accent_color: sp?.branding_accent_color || '',
        principal_signature_png: sp?.principal_signature_png || '',
        official_stamp_png: sp?.official_stamp_png || '',
        watermark_text: sp?.watermark_text || '',
      },
      admit_configs: admitConfigs,
    });
  }
);

// 10B. Student Leave & PTM Management (`leave_ptm`)
studentRouter.get(
  '/leaves',
  requireAcademyFeature('leave_ptm'),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDB();
    const student = getStudentRecord(req);
    if (!student) {
      res.status(404).json({ error: 'Student record not found.' });
      return;
    }

    const leaves = (db.leave_requests || [])
      .filter((l) => l.student_id === student.id)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    res.json(leaves);
  }
);

studentRouter.post(
  '/leaves',
  requireAcademyFeature('leave_ptm'),
  (req: AuthenticatedRequest, res: Response) => {
    const { from_date, to_date, leave_type, reason } = req.body || {};
    if (!from_date || !to_date || !reason || !String(reason).trim()) {
      res.status(400).json({ error: 'From date, to date, and leave reason are required.' });
      return;
    }

    const db = getDB();
    const student = getStudentRecord(req);
    if (!student) {
      res.status(404).json({ error: 'Student record not found.' });
      return;
    }

    if (!Array.isArray(db.leave_requests)) {
      db.leave_requests = [];
    }

    const academyId = resolveStudentAcademyId(student);
    const academyTeachers = getStudentAcademyTeacherIds(student.teacher_id);
    const allowedType =
      leave_type === 'sick' || leave_type === 'family' || leave_type === 'academic'
        ? leave_type
        : 'other';

    const newLeave: LeaveRequest = {
      id: `leave-${Date.now()}`,
      academy_id: academyId,
      student_id: student.id,
      student_code: student.student_id,
      student_name: student.name,
      roll_number: student.roll_number,
      class_name: student.class_name,
      section: student.section,
      from_date: String(from_date).trim(),
      to_date: String(to_date).trim(),
      leave_type: allowedType,
      reason: String(reason).trim(),
      status: 'pending',
      created_at: new Date().toISOString(),
    };

    db.leave_requests.push(newLeave);

    const facultyToNotify = db.teachers.filter((t) => academyTeachers.has(t.id));
    const now = new Date().toISOString();
    facultyToNotify.forEach((tch, idx) => {
      if (tch.user_id) {
        db.notifications.unshift({
          id: `notif-lreq-${Date.now()}-${idx}`,
          user_id: tch.user_id,
          title: 'New Student Leave Request',
          message: `${student.name} (${student.class_name}) requested leave from ${newLeave.from_date} to ${newLeave.to_date}.`,
          type: 'announcement',
          is_read: false,
          created_at: now,
        });
      }
    });

    saveDB();
    res.status(201).json(newLeave);
  }
);

studentRouter.get(
  '/ptm',
  requireAcademyFeature('leave_ptm'),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDB();
    const student = getStudentRecord(req);
    if (!student) {
      res.status(404).json({ error: 'Student record not found.' });
      return;
    }

    const academyId = resolveStudentAcademyId(student);
    const list = (db.ptm_schedules || [])
      .filter((p) => {
        if (p.academy_id !== academyId) return false;
        if (p.target_student_id) return p.target_student_id === student.id;
        if (p.class_name && !isAllClasses(p.class_name)) return isClassMatch(p.class_name, student.class_name);
        return true;
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    res.json(list);
  }
);

// 10C. Parent Read-Only Weekly Summary (`parent_weekly_report`)
studentRouter.get(
  '/parent-summary',
  requireAcademyFeature('parent_weekly_report'),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDB();
    const student = getStudentRecord(req);
    if (!student) {
      res.status(404).json({ error: 'Student record not found.' });
      return;
    }

    const branding = getStudentSchoolBranding(student);
    const academyTeachers = getStudentAcademyTeacherIds(student.teacher_id);
    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;

    const allAtt = db.attendance.filter((a) => a.student_id === student.id);
    const presentTotal = allAtt.filter((a) => a.status === 'present').length;
    const attendancePercentage = allAtt.length > 0 ? Math.round((presentTotal / allAtt.length) * 100) : 0;

    const weeklyAtt = allAtt
      .filter((a) => new Date(a.date).getTime() >= sevenDaysAgoMs)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    const weeklyPresent = weeklyAtt.filter((a) => a.status === 'present').length;

    const classAssignments = db.assignments.filter(
      (a) => academyTeachers.has(a.teacher_id) && isClassMatch(a.class_name, student.class_name)
    );
    const submissions = db.assignment_submissions.filter((s) => s.student_id === student.id);

    const marks = db.marks
      .filter((m) => m.student_id === student.id)
      .sort((a, b) => new Date(b.exam_date).getTime() - new Date(a.exam_date).getTime());
    const avgMarksPct =
      marks.length > 0
        ? Math.round(marks.reduce((acc, m) => acc + (m.percentage || 0), 0) / marks.length)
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

    let latestRank: number | null = null;
    if (testResults[0]) {
      const peers = db.test_results
        .filter((r) => r.test_id === testResults[0].test_id)
        .sort((a, b) => (b.marks_obtained ?? b.score_obtained ?? 0) - (a.marks_obtained ?? a.score_obtained ?? 0));
      const idx = peers.findIndex((r) => r.student_id === student.id);
      latestRank = idx >= 0 ? idx + 1 : testResults[0].rank || 1;
    }

    const ownerTeacher = db.teachers.find((t) => academyTeachers.has(t.id) && t.school_profile);
    const sp = ownerTeacher?.school_profile;

    res.json({
      student_name: student.name,
      student_id: student.student_id,
      roll_number: student.roll_number,
      class_name: student.class_name,
      section: student.section,
      parent_name: student.parent_name || 'Guardian',
      parent_phone: student.parent_phone || '',
      school_name: branding.academyName,
      school_logo: branding.academyLogo,
      principal_name: sp?.principal_name || '',
      branding_accent_color: sp?.branding_accent_color || '',
      principal_signature_png: sp?.principal_signature_png || '',
      official_stamp_png: sp?.official_stamp_png || '',
      watermark_text: sp?.watermark_text || '',
      attendance_percentage: attendancePercentage,
      weekly_present: weeklyPresent,
      weekly_total: weeklyAtt.length,
      weekly_attendance_log: weeklyAtt.slice(0, 7),
      assignments_completed: submissions.length,
      assignments_total: classAssignments.length,
      avg_marks_percentage: avgMarksPct,
      cbt_avg_percentage: cbtAvgPct,
      latest_rank: latestRank,
      recent_marks: marks.slice(0, 8).map((m) => ({
        subject: m.subject,
        exam_name: m.exam_name,
        obtained: m.obtained_marks ?? m.marks_obtained ?? 0,
        max: m.max_marks,
        percentage: m.percentage,
        grade: m.grade,
        exam_date: m.exam_date,
      })),
      recent_tests: testResults.slice(0, 8).map((r) => ({
        test_id: r.test_id,
        title: r.test_title || 'CBT Test',
        score: r.marks_obtained ?? r.score_obtained ?? 0,
        max: r.max_marks ?? r.total_marks ?? 100,
        percentage: r.percentage,
        rank: r.rank,
        percentile: r.percentile,
      })),
    });
  }
);

// 10D. CBT Test Rank, Leaderboard & Weak-Topic Analysis (`cbt_rank_analytics`)
studentRouter.get(
  '/cbt-analytics',
  requireAcademyFeature('cbt_rank_analytics'),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDB();
    const student = getStudentRecord(req);
    if (!student) {
      res.status(404).json({ error: 'Student record not found.' });
      return;
    }

    const myResults = db.test_results
      .filter((r) => r.student_id === student.id)
      .sort(
        (a, b) =>
          new Date(b.attempted_at || b.completed_at || 0).getTime() -
          new Date(a.attempted_at || a.completed_at || 0).getTime()
      );

    const topicMap = new Map<string, { topic: string; earned: number; max: number; correct: number; total: number }>();

    const testComparisons = myResults.map((myRes) => {
      const test = db.tests.find((t) => t.id === myRes.test_id);
      const allForTest = db.test_results
        .filter((r) => r.test_id === myRes.test_id)
        .sort((a, b) => (b.marks_obtained ?? b.score_obtained ?? 0) - (a.marks_obtained ?? a.score_obtained ?? 0));

      const myRankIdx = allForTest.findIndex((r) => r.student_id === student.id);
      const myRank = myRankIdx >= 0 ? myRankIdx + 1 : 1;
      const percentile =
        allForTest.length > 1
          ? Math.round(((allForTest.length - myRank) / (allForTest.length - 1)) * 100)
          : 100;
      const topperPercentage = allForTest[0]?.percentage ?? myRes.percentage;
      const classAvgPercentage =
        allForTest.length > 0
          ? Math.round(allForTest.reduce((acc, r) => acc + (r.percentage || 0), 0) / allForTest.length)
          : myRes.percentage;

      // Section / Chapter breakdown for weak-topic chart
      if (myRes.section_scores && Object.keys(myRes.section_scores).length > 0) {
        Object.entries(myRes.section_scores).forEach(([sec, sc]) => {
          const existing = topicMap.get(sec) || {
            topic: sec,
            earned: 0,
            max: 0,
            correct: 0,
            total: 0,
          };
          existing.earned += Number(sc?.score || 0);
          existing.max += Number(sc?.max || 0);
          existing.correct += Number(sc?.correct || 0);
          existing.total += Number(sc?.total || 0);
          topicMap.set(sec, existing);
        });
      } else {
        const fallbackTopic = test?.chapter || test?.subject || 'General';
        const existing = topicMap.get(fallbackTopic) || {
          topic: fallbackTopic,
          earned: 0,
          max: 0,
          correct: 0,
          total: 0,
        };
        existing.earned += myRes.marks_obtained ?? myRes.score_obtained ?? 0;
        existing.max += myRes.max_marks ?? myRes.total_marks ?? 100;
        existing.correct += myRes.correct_count ?? 0;
        existing.total += myRes.total_attempted ?? 0;
        topicMap.set(fallbackTopic, existing);
      }

      return {
        test_id: myRes.test_id,
        test_title: test?.title || myRes.test_title || 'CBT Test',
        subject: test?.subject || 'General',
        my_score: myRes.marks_obtained ?? myRes.score_obtained ?? 0,
        max_marks: myRes.max_marks ?? myRes.total_marks ?? 100,
        my_percentage: myRes.percentage,
        topper_percentage: topperPercentage,
        class_avg_percentage: classAvgPercentage,
        rank: myRank,
        total_participants: allForTest.length,
        percentile,
        accuracy: myRes.accuracy ?? 0,
        attempted_at: myRes.attempted_at || myRes.completed_at,
      };
    });

    const topicBreakdown = Array.from(topicMap.values())
      .map((item) => {
        const pct = item.max > 0 ? Math.max(0, Math.round((item.earned / item.max) * 100)) : 0;
        const accuracy = item.total > 0 ? Math.round((item.correct / item.total) * 100) : pct;
        return {
          topic: item.topic,
          percentage: pct,
          accuracy,
          correct: item.correct,
          total: item.total,
          status: pct < 50 ? 'weak' : pct < 75 ? 'moderate' : 'strong',
        };
      })
      .sort((a, b) => a.percentage - b.percentage);

    const bestRank =
      testComparisons.length > 0 ? Math.min(...testComparisons.map((t) => t.rank)) : null;
    const avgPercentile =
      testComparisons.length > 0
        ? Math.round(testComparisons.reduce((acc, t) => acc + t.percentile, 0) / testComparisons.length)
        : 0;

    res.json({
      total_tests: testComparisons.length,
      best_rank: bestRank,
      avg_percentile: avgPercentile,
      test_comparisons: testComparisons,
      topic_breakdown: topicBreakdown,
      weak_topics: topicBreakdown.filter((t) => t.percentage < 60),
    });
  }
);

studentRouter.get(
  '/tests/:id/leaderboard',
  requireAcademyFeature('cbt_rank_analytics'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const db = getDB();
    const student = getStudentRecord(req);
    if (!student) {
      res.status(404).json({ error: 'Student record not found.' });
      return;
    }

    const academyTeachers = getStudentAcademyTeacherIds(student.teacher_id);
    const test = db.tests.find((t) => t.id === id && academyTeachers.has(t.teacher_id));
    if (!test) {
      res.status(404).json({ error: 'Test not found.' });
      return;
    }

    const ranked = db.test_results
      .filter((r) => r.test_id === id)
      .sort((a, b) => (b.marks_obtained ?? b.score_obtained ?? 0) - (a.marks_obtained ?? a.score_obtained ?? 0))
      .map((r, index, arr) => ({
        rank: index + 1,
        percentile: arr.length > 1 ? Math.round(((arr.length - (index + 1)) / (arr.length - 1)) * 100) : 100,
        is_me: r.student_id === student.id,
        student_name: r.student_name,
        student_roll: r.student_roll || '—',
        marks_obtained: r.marks_obtained ?? r.score_obtained ?? 0,
        max_marks: r.max_marks ?? r.total_marks ?? 100,
        percentage: r.percentage,
        accuracy: r.accuracy ?? 0,
      }));

    res.json({
      test,
      participants: ranked.length,
      topper_percentage: ranked[0]?.percentage ?? 0,
      average_percentage:
        ranked.length > 0 ? Math.round(ranked.reduce((acc, r) => acc + r.percentage, 0) / ranked.length) : 0,
      leaderboard: ranked.slice(0, 50),
      my_entry: ranked.find((r) => r.is_me) || null,
    });
  }
);

function getStudentSchoolMeta(student: any) {
  const db = getDB();
  const directTeacher = db.teachers.find(
    (t) => t.id === student.teacher_id || t.academy_id === student.teacher_id
  );
  const academyId = directTeacher?.academy_id || student.teacher_id;
  const academyName = directTeacher?.academy_name || directTeacher?.institution || student.academy_name || 'Academiq Campus';
  const detectedClass = typeof student.class_name === 'string' && student.class_name.trim()
    ? student.class_name.trim()
    : 'General';

  return {
    academyId,
    academyName,
    detectedClass,
    classes: [detectedClass],
  };
}

function isSameStudentClass(postClass: unknown, studentClass: string): boolean {
  return canonicalClass(postClass) === canonicalClass(studentClass);
}

// 13. Auto-Detected Class Peer Chat & Student Community Hub (Strictly scoped to Student's Own Class)
studentRouter.get('/community', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const meta = getStudentSchoolMeta(student);
  const categoryFilter = cleanParam(req.query.category);
  const search = cleanParam(req.query.search)?.toLowerCase();

  // Strictly auto-scoped to student's own school AND student's own detected class
  let posts = (db.community_posts || []).filter(
    (p) => p.academy_id === meta.academyId && isSameStudentClass(p.class_name, meta.detectedClass)
  );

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
    academy_id: meta.academyId,
    academy_name: meta.academyName,
    default_class: meta.detectedClass,
    detected_class: meta.detectedClass,
    classes: meta.classes,
    posts,
  });
});

studentRouter.post('/community', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const body = req.body || {};
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  const attachments = Array.isArray(body.attachments) ? body.attachments : [];

  if (!title && !content && attachments.length === 0 && !body.poll) {
    res.status(400).json({ error: 'Please write a message, attach a file, or add a poll.' });
    return;
  }

  const meta = getStudentSchoolMeta(student);
  const now = new Date().toISOString();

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

  const newPost: CommunityPost = {
    id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    academy_id: meta.academyId,
    academy_name: meta.academyName,
    class_name: meta.detectedClass, // Always auto-locked to student's detected class
    author_id: student.id,
    author_user_id: req.user?.userId || student.user_id || student.id,
    author_name: student.name || 'Student',
    author_role: 'STUDENT',
    author_photo: student.profile_photo || '',
    author_class: meta.detectedClass,
    category: body.category || 'notes_share',
    title: title || '',
    content,
    attachments,
    poll: sanitizedPoll,
    is_pinned: false,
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

studentRouter.post('/community/:postId/reply', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const meta = getStudentSchoolMeta(student);
  const post = (db.community_posts || []).find(
    (p) =>
      p.id === req.params.postId &&
      p.academy_id === meta.academyId &&
      isSameStudentClass(p.class_name, meta.detectedClass)
  );
  if (!post) {
    res.status(404).json({ error: 'Community post not found in your class.' });
    return;
  }

  if (post.is_locked) {
    res.status(403).json({ error: 'This thread has been locked by a teacher or admin.' });
    return;
  }

  const body = req.body || {};
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  const attachments = Array.isArray(body.attachments) ? body.attachments : [];
  if (!content && attachments.length === 0) {
    res.status(400).json({ error: 'Reply content or file attachment is required.' });
    return;
  }

  const reply: CommunityReply = {
    id: `cmr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    post_id: post.id,
    author_id: student.id,
    author_user_id: req.user?.userId || student.user_id || student.id,
    author_name: student.name || 'Student',
    author_role: 'STUDENT',
    author_photo: student.profile_photo || '',
    author_class: meta.detectedClass,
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

studentRouter.post('/community/:postId/helpful', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const meta = getStudentSchoolMeta(student);
  const post = (db.community_posts || []).find(
    (p) =>
      p.id === req.params.postId &&
      p.academy_id === meta.academyId &&
      isSameStudentClass(p.class_name, meta.detectedClass)
  );
  if (!post) {
    res.status(404).json({ error: 'Community post not found in your class.' });
    return;
  }

  const actorId = req.user?.userId || student.id;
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

studentRouter.post('/community/:postId/vote', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const meta = getStudentSchoolMeta(student);
  const post = (db.community_posts || []).find(
    (p) =>
      p.id === req.params.postId &&
      p.academy_id === meta.academyId &&
      isSameStudentClass(p.class_name, meta.detectedClass)
  );
  if (!post || !post.poll) {
    res.status(404).json({ error: 'Poll not found in your class.' });
    return;
  }

  const optionId = String(req.body?.optionId || '');
  const voterId = req.user?.userId || student.id;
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

studentRouter.delete('/community/:postId', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const meta = getStudentSchoolMeta(student);
  const idx = (db.community_posts || []).findIndex(
    (p) =>
      p.id === req.params.postId &&
      p.academy_id === meta.academyId &&
      isSameStudentClass(p.class_name, meta.detectedClass) &&
      (p.author_user_id === req.user?.userId || p.author_id === student.id)
  );
  if (idx < 0) {
    res.status(404).json({ error: 'Post not found or you can only delete your own post.' });
    return;
  }

  db.community_posts.splice(idx, 1);
  saveDB();
  res.json({ success: true });
});

// 14. Auto-Detected Class Photo Gallery (View-Only for Students: Own Class + School Events)
function isGalleryPhotoVisibleToStudent(photo: GalleryPhoto, studentClass: string): boolean {
  return (
    isSameStudentClass(photo.class_name, studentClass) ||
    normalizeStr(photo.class_name) === 'general'
  );
}

studentRouter.get('/gallery', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const meta = getStudentSchoolMeta(student);
  const classFilter = cleanParam(req.query.class_name);
  const categoryFilter = cleanParam(req.query.category);
  const search = cleanParam(req.query.search)?.toLowerCase();

  let photos = (db.gallery_photos || []).filter(
    (p) => p.academy_id === meta.academyId && isGalleryPhotoVisibleToStudent(p, meta.detectedClass)
  );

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

  res.json({
    academy_id: meta.academyId,
    academy_name: meta.academyName,
    detected_class: meta.detectedClass,
    classes: [meta.detectedClass, 'General'],
    can_upload: false,
    photos,
  });
});

studentRouter.post('/gallery/:photoId/like', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const meta = getStudentSchoolMeta(student);
  const photo = (db.gallery_photos || []).find(
    (p) =>
      p.id === req.params.photoId &&
      p.academy_id === meta.academyId &&
      isGalleryPhotoVisibleToStudent(p, meta.detectedClass)
  );
  if (!photo) {
    res.status(404).json({ error: 'Gallery photo not found.' });
    return;
  }

  const actorId = req.user?.userId || student.id;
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

// 15. Student Streaks, Own-Class Badges/History & School-Wide Leaderboard (Strictly Read-Only for Students)
studentRouter.get('/leaderboard', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const meta = getStudentSchoolMeta(student);
  const academyTeachers = getStudentAcademyTeacherIds(student.teacher_id);

  const schoolStudents = db.students.filter(
    (s) => s.is_active !== false && academyTeachers.has(s.teacher_id)
  );
  const schoolStudentIds = new Set(schoolStudents.map((s) => s.id));
  const attendance = db.attendance.filter((a) => schoolStudentIds.has(a.student_id));
  const assignments = db.assignments.filter((a) => academyTeachers.has(a.teacher_id));
  const submissions = db.assignment_submissions.filter((s) => schoolStudentIds.has(s.student_id));
  const tests = db.tests.filter((t) => academyTeachers.has(t.teacher_id));
  const testResults = db.test_results.filter((r) => schoolStudentIds.has(r.student_id));
  const marks = db.marks.filter((m) => schoolStudentIds.has(m.student_id));
  const badgeAwards: StudentBadgeAward[] = Array.isArray(db.badge_awards)
    ? db.badge_awards.filter((b) => b.academy_id === meta.academyId)
    : [];

  const schoolLeaderboard = buildStudentLeaderboardEntries({
    academyId: meta.academyId,
    students: schoolStudents,
    attendance,
    assignments,
    submissions,
    tests,
    testResults,
    marks,
    badgeAwards,
  });

  // Strict own-class isolation for the Class-Wise section
  const classLeaderboard = rankClassEntries(schoolLeaderboard, meta.detectedClass);
  const classBadgeHolders = badgeAwards
    .filter((b) => b.is_current && isSameClassName(b.class_name, meta.detectedClass))
    .sort((a, b) => new Date(b.awarded_at).getTime() - new Date(a.awarded_at).getTime());

  const classBadgeHistory = badgeAwards
    .filter((b) => !b.is_current && isSameClassName(b.class_name, meta.detectedClass))
    .sort(
      (a, b) =>
        new Date(b.replaced_at || b.awarded_at).getTime() -
        new Date(a.replaced_at || a.awarded_at).getTime()
    );

  // School-wide leaderboard & Hall of Fame visible to all students in the school
  const schoolBadgeHolders = badgeAwards
    .filter((b) => b.is_current)
    .sort((a, b) => new Date(b.awarded_at).getTime() - new Date(a.awarded_at).getTime());

  res.json({
    academy_id: meta.academyId,
    academy_name: meta.academyName,
    detected_class: meta.detectedClass,
    current_student_id: student.id,
    can_manage_badges: false,
    class_leaderboard: classLeaderboard,
    class_badge_holders: classBadgeHolders,
    class_badge_history: classBadgeHistory,
    school_leaderboard: schoolLeaderboard,
    school_badge_holders: schoolBadgeHolders,
  });
});

// 16. Own-Class All Members Directory (Strictly Same Class Only: Name, Photo & Badges if Any)
studentRouter.get('/classmates', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const meta = getStudentSchoolMeta(student);
  const academyTeachers = getStudentAcademyTeacherIds(student.teacher_id);
  const schoolStudents = db.students.filter(
    (s) => s.is_active !== false && academyTeachers.has(s.teacher_id)
  );
  const badgeAwards: StudentBadgeAward[] = Array.isArray(db.badge_awards)
    ? db.badge_awards.filter((b) => b.academy_id === meta.academyId)
    : [];

  const classmates = buildClassmatesDirectory({
    academyId: meta.academyId,
    students: schoolStudents,
    detectedClass: meta.detectedClass,
    badgeAwards,
  });

  res.json({
    academy_id: meta.academyId,
    academy_name: meta.academyName,
    detected_class: meta.detectedClass,
    current_student_id: student.id,
    classmates,
  });
});

// 17. Personal Study Planner & Pomodoro Focus Timer (Student Private Productivity Suite)
studentRouter.get('/study-planner', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const payload = buildStudyPlannerPayload({
    studentId: student.id,
    exams: Array.isArray(db.study_exams) ? db.study_exams : [],
    tasks: Array.isArray(db.study_tasks) ? db.study_tasks : [],
    sessions: Array.isArray(db.study_sessions) ? db.study_sessions : [],
  });

  res.json(payload);
});

studentRouter.post('/study-planner/exams', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const body = req.body || {};
  const examName = typeof body.exam_name === 'string' ? body.exam_name.trim() : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const examDate = typeof body.exam_date === 'string' ? body.exam_date.trim() : '';

  if (!examName || !subject || !examDate) {
    res.status(400).json({ error: 'Exam name, subject, and target exam date are required.' });
    return;
  }

  const meta = getStudentSchoolMeta(student);
  if (!Array.isArray(db.study_exams)) db.study_exams = [];

  const created: StudyExamTarget = {
    id: `exm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    student_id: student.id,
    academy_id: meta.academyId,
    exam_name: examName,
    subject,
    exam_date: examDate,
    daily_goal_minutes: Math.max(25, Math.min(480, Number(body.daily_goal_minutes) || 100)),
    notes: typeof body.notes === 'string' ? body.notes.trim() : undefined,
    created_at: new Date().toISOString(),
  };

  db.study_exams.push(created);
  saveDB();
  res.status(201).json(created);
});

studentRouter.delete('/study-planner/exams/:examId', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }
  const idx = (db.study_exams || []).findIndex(
    (e) => e.id === req.params.examId && e.student_id === student.id
  );
  if (idx < 0) {
    res.status(404).json({ error: 'Exam target not found.' });
    return;
  }
  db.study_exams.splice(idx, 1);
  saveDB();
  res.json({ success: true });
});

studentRouter.post('/study-planner/tasks', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const body = req.body || {};
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const subject = typeof body.subject === 'string' && body.subject.trim() ? body.subject.trim() : 'General';
  if (!title) {
    res.status(400).json({ error: 'Study task title is required.' });
    return;
  }

  const meta = getStudentSchoolMeta(student);
  if (!Array.isArray(db.study_tasks)) db.study_tasks = [];

  const created: StudyChecklistTask = {
    id: `tsk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    student_id: student.id,
    academy_id: meta.academyId,
    exam_id: typeof body.exam_id === 'string' && body.exam_id.trim() ? body.exam_id.trim() : undefined,
    title,
    subject,
    chapter: typeof body.chapter === 'string' && body.chapter.trim() ? body.chapter.trim() : undefined,
    planned_date: typeof body.planned_date === 'string' && body.planned_date.trim()
      ? body.planned_date.trim()
      : getLocalDateKey(),
    priority: body.priority === 'high' ? 'high' : 'normal',
    target_pomodoros: Math.max(1, Math.min(10, Number(body.target_pomodoros) || 2)),
    completed_pomodoros: 0,
    completed: false,
    created_at: new Date().toISOString(),
  };

  db.study_tasks.unshift(created);
  saveDB();
  res.status(201).json(created);
});

studentRouter.post('/study-planner/tasks/auto-plan', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const meta = getStudentSchoolMeta(student);
  const academyTeachers = getStudentAcademyTeacherIds(student.teacher_id);
  const testResults = db.test_results.filter((r) => r.student_id === student.id);
  const upcomingTests = db.tests.filter(
    (t) =>
      academyTeachers.has(t.teacher_id) &&
      isClassMatch(t.class_name, student.class_name) &&
      t.is_published &&
      !testResults.some((r) => r.test_id === t.id)
  );
  const recentMarks = db.marks.filter((m) => m.student_id === student.id);

  if (!Array.isArray(db.study_tasks)) db.study_tasks = [];
  const generated = generateSmartDailyStudyPlan({
    studentId: student.id,
    academyId: meta.academyId,
    exams: Array.isArray(db.study_exams) ? db.study_exams : [],
    existingTasks: db.study_tasks,
    upcomingTests,
    recentMarks,
  });

  const nowIso = new Date().toISOString();
  const createdTasks: StudyChecklistTask[] = generated.map((item, idx) => ({
    ...item,
    id: `tsk-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
    created_at: nowIso,
  }));

  db.study_tasks.unshift(...createdTasks);
  saveDB();
  res.status(201).json({
    created: createdTasks,
    count: createdTasks.length,
  });
});

studentRouter.patch('/study-planner/tasks/:taskId', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const task = (db.study_tasks || []).find(
    (t) => t.id === req.params.taskId && t.student_id === student.id
  );
  if (!task) {
    res.status(404).json({ error: 'Study task not found.' });
    return;
  }

  const body = req.body || {};
  if (typeof body.completed === 'boolean') {
    task.completed = body.completed;
    task.completed_at = body.completed ? new Date().toISOString() : undefined;
  }
  if (typeof body.title === 'string' && body.title.trim()) task.title = body.title.trim();
  if (typeof body.subject === 'string' && body.subject.trim()) task.subject = body.subject.trim();
  if (body.priority === 'high' || body.priority === 'normal') task.priority = body.priority;
  if (typeof body.completed_pomodoros === 'number') {
    task.completed_pomodoros = Math.max(0, body.completed_pomodoros);
  }

  saveDB();
  res.json(task);
});

studentRouter.delete('/study-planner/tasks/:taskId', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }
  const idx = (db.study_tasks || []).findIndex(
    (t) => t.id === req.params.taskId && t.student_id === student.id
  );
  if (idx < 0) {
    res.status(404).json({ error: 'Study task not found.' });
    return;
  }
  db.study_tasks.splice(idx, 1);
  saveDB();
  res.json({ success: true });
});

studentRouter.post('/study-planner/sessions', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const body = req.body || {};
  const mode: StudyFocusSession['mode'] =
    body.mode === 'short_break' || body.mode === 'long_break' ? body.mode : 'focus';
  const durationMinutes = Math.max(1, Math.min(180, Number(body.duration_minutes) || 25));
  const meta = getStudentSchoolMeta(student);

  if (!Array.isArray(db.study_sessions)) db.study_sessions = [];
  const nowIso = new Date().toISOString();

  const session: StudyFocusSession = {
    id: `fcs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    student_id: student.id,
    academy_id: meta.academyId,
    task_id: typeof body.task_id === 'string' && body.task_id.trim() ? body.task_id.trim() : undefined,
    task_title: typeof body.task_title === 'string' && body.task_title.trim() ? body.task_title.trim() : undefined,
    subject: typeof body.subject === 'string' && body.subject.trim() ? body.subject.trim() : 'General Study',
    mode,
    duration_minutes: durationMinutes,
    date: typeof body.date === 'string' && body.date.trim() ? body.date.trim() : getLocalDateKey(),
    completed_at: nowIso,
  };

  db.study_sessions.unshift(session);

  if (mode === 'focus' && session.task_id && Array.isArray(db.study_tasks)) {
    const linkedTask = db.study_tasks.find(
      (t) => t.id === session.task_id && t.student_id === student.id
    );
    if (linkedTask) {
      linkedTask.completed_pomodoros = (linkedTask.completed_pomodoros || 0) + 1;
    }
  }

  saveDB();
  const planner = buildStudyPlannerPayload({
    studentId: student.id,
    exams: Array.isArray(db.study_exams) ? db.study_exams : [],
    tasks: Array.isArray(db.study_tasks) ? db.study_tasks : [],
    sessions: db.study_sessions,
  });

  res.status(201).json({ session, stats: planner.stats });
});

// 18. Student Own Archived Academic Years (Promoted Previous Marks & Attendance)
studentRouter.get('/archives', (req: AuthenticatedRequest, res: Response) => {
  const db = getDB();
  const student = getStudentRecord(req);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const archives = Array.isArray(db.academic_archives) ? db.academic_archives : [];
  const myArchives: any[] = [];

  for (const batch of archives) {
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

  myArchives.sort(
    (a, b) => new Date(b.promoted_at).getTime() - new Date(a.promoted_at).getTime()
  );

  res.json({ archives: myArchives });
});






