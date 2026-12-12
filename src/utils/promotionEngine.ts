import {
  AcademicArchiveBatch,
  AcademicMarkEntry,
  ArchivedStudentAcademicSnapshot,
  AttendanceRecord,
  ClassGroup,
  PromotionDecision,
  StudentBadgeAward,
  StudentProfile,
  TestResult,
} from '../types';

export function normalizeClassKey(val?: string | null): string {
  const s = typeof val === 'string' ? val.trim().toLowerCase().replace(/\s+/g, ' ') : '';
  if (!s) return '';
  const m = s.match(/^(?:class|grade|std|standard)?\s*(\d{1,2})(?:st|nd|rd|th)?$/i);
  if (m) return `class ${parseInt(m[1], 10)}`;
  return s;
}

export function isSamePromoClass(a?: string | null, b?: string | null): boolean {
  const na = normalizeClassKey(a);
  const nb = normalizeClassKey(b);
  return Boolean(na && nb && na === nb);
}

export function isGraduationTarget(toClass?: string | null): boolean {
  const s = typeof toClass === 'string' ? toClass.trim().toLowerCase() : '';
  return (
    s.includes('graduat') ||
    s.includes('alumni') ||
    s.includes('pass out') ||
    s.includes('passout') ||
    s.includes('completed')
  );
}

export function getNextClassLabel(currentClass?: string | null): string {
  const raw = typeof currentClass === 'string' ? currentClass.trim() : '';
  if (!raw) return 'Class 2';
  const lower = raw.toLowerCase();

  if (lower.includes('pre-nursery') || lower.includes('play')) return 'Nursery';
  if (lower === 'nursery') return 'LKG';
  if (lower === 'lkg' || lower === 'kg1' || lower === 'kg-1') return 'UKG';
  if (lower === 'ukg' || lower === 'kg2' || lower === 'kg-2' || lower === 'kg') return 'Class 1';
  if (isGraduationTarget(raw)) return 'Graduated (Alumni)';

  const match = raw.match(/^(?:(class|grade|std|standard)\s*)?(\d{1,2})(?:st|nd|rd|th)?(.*)$/i);
  if (match) {
    const prefix = match[1] ? `${match[1][0].toUpperCase()}${match[1].slice(1).toLowerCase()} ` : 'Class ';
    const num = parseInt(match[2], 10);
    const suffix = (match[3] || '').trim();
    if (num >= 12) {
      return 'Graduated (Alumni)';
    }
    return `${prefix}${num + 1}${suffix ? ` ${suffix}` : ''}`.trim();
  }

  return `${raw} (Next)`;
}

export function computeLetterGrade(pct: number, hasData = true): string {
  if (!hasData) return '—';
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B+';
  if (pct >= 60) return 'B';
  if (pct >= 50) return 'C';
  if (pct >= 40) return 'D';
  return 'F';
}

export function computeNextAcademicYear(closingYear: string): string {
  const m = closingYear.trim().match(/^(\d{4})\s*[-–/]\s*(\d{2,4})$/);
  if (m) {
    const start = parseInt(m[1], 10);
    const nextStart = start + 1;
    const nextEnd = nextStart + 1;
    return `${nextStart}-${nextEnd}`;
  }
  const singleYear = closingYear.trim().match(/^(\d{4})$/);
  if (singleYear) {
    const y = parseInt(singleYear[1], 10) + 1;
    return `${y}-${y + 1}`;
  }
  return '2026-2027';
}

export interface PromotionPreviewStudentRow {
  student_doc_id: string;
  student_id: string;
  name: string;
  roll_number: string;
  class_name: string;
  section: string;
  batch_name?: string;
  profile_photo?: string;
  default_decision: PromotionDecision;
  suggested_next_class: string;
  marks_count: number;
  overall_marks_percentage: number;
  overall_letter_grade: string;
  cbt_count: number;
  cbt_avg_percentage: number;
  attendance_days: number;
  attendance_percentage: number;
}

export function buildPromotionPreviewData(params: {
  students: StudentProfile[];
  classes: ClassGroup[];
  marks: AcademicMarkEntry[];
  attendance: AttendanceRecord[];
  testResults: TestResult[];
  archives: AcademicArchiveBatch[];
}): {
  eligible_classes: Array<{
    class_name: string;
    suggested_next_class: string;
    student_count: number;
    marks_count: number;
    attendance_count: number;
    test_results_count: number;
  }>;
  students: PromotionPreviewStudentRow[];
  archives: AcademicArchiveBatch[];
} {
  const activeStudents = (params.students || []).filter(
    (s) => s.is_active !== false && !isGraduationTarget(s.class_name)
  );

  const studentRows: PromotionPreviewStudentRow[] = activeStudents
    .map((stu) => {
      const stuMarks = (params.marks || []).filter((m) => m.student_id === stu.id);
      const totalObt = stuMarks.reduce((a, m) => a + (m.marks_obtained ?? m.obtained_marks ?? 0), 0);
      const totalMax = stuMarks.reduce((a, m) => a + (m.max_marks || 0), 0);
      const marksPct =
        totalMax > 0
          ? Math.round((totalObt / totalMax) * 100)
          : stuMarks.length > 0
          ? Math.round(stuMarks.reduce((a, m) => a + (m.percentage || 0), 0) / stuMarks.length)
          : 0;

      const stuCbt = (params.testResults || []).filter((r) => r.student_id === stu.id);
      const cbtAvg =
        stuCbt.length > 0
          ? Math.round(stuCbt.reduce((a, r) => a + (r.percentage || 0), 0) / stuCbt.length)
          : 0;

      const stuAtt = (params.attendance || []).filter((a) => a.student_id === stu.id);
      const presentCount = stuAtt.filter((a) => a.status === 'present').length;
      const attPct = stuAtt.length > 0 ? Math.round((presentCount / stuAtt.length) * 100) : 0;

      const nextCls = getNextClassLabel(stu.class_name);
      const defaultDecision: PromotionDecision = isGraduationTarget(nextCls) ? 'graduate' : 'promote';

      return {
        student_doc_id: stu.id,
        student_id: stu.student_id,
        name: stu.name,
        roll_number: stu.roll_number,
        class_name: stu.class_name || 'Class 1',
        section: stu.section || 'A',
        batch_name: stu.batch_name || stu.batch,
        profile_photo: stu.profile_photo || '',
        default_decision: defaultDecision,
        suggested_next_class: nextCls,
        marks_count: stuMarks.length,
        overall_marks_percentage: marksPct,
        overall_letter_grade: computeLetterGrade(marksPct, stuMarks.length > 0),
        cbt_count: stuCbt.length,
        cbt_avg_percentage: cbtAvg,
        attendance_days: stuAtt.length,
        attendance_percentage: attPct,
      };
    })
    .sort((a, b) => {
      const clsCmp = a.class_name.localeCompare(b.class_name, undefined, { numeric: true });
      if (clsCmp !== 0) return clsCmp;
      return (a.roll_number || '').localeCompare(b.roll_number || '', undefined, { numeric: true });
    });

  const byClass = new Map<
    string,
    {
      class_name: string;
      suggested_next_class: string;
      student_count: number;
      marks_count: number;
      attendance_count: number;
      test_results_count: number;
    }
  >();

  for (const row of studentRows) {
    const cur = byClass.get(row.class_name) || {
      class_name: row.class_name,
      suggested_next_class: getNextClassLabel(row.class_name),
      student_count: 0,
      marks_count: 0,
      attendance_count: 0,
      test_results_count: 0,
    };
    cur.student_count += 1;
    cur.marks_count += row.marks_count;
    cur.attendance_count += row.attendance_days;
    cur.test_results_count += row.cbt_count;
    byClass.set(row.class_name, cur);
  }

  const eligibleClasses = Array.from(byClass.values()).sort((a, b) =>
    a.class_name.localeCompare(b.class_name, undefined, { numeric: true })
  );

  const archives = [...(params.archives || [])].sort(
    (a, b) => new Date(b.promoted_at).getTime() - new Date(a.promoted_at).getTime()
  );

  return {
    eligible_classes: eligibleClasses,
    students: studentRows,
    archives,
  };
}

export interface PromotionExecutionDecisionInput {
  student_doc_id: string;
  decision: PromotionDecision;
  to_class?: string;
  new_section?: string;
  new_roll_number?: string;
}

export function executeAcademicPromotion(params: {
  academyId: string;
  academyName: string;
  promotedById: string;
  promotedByName: string;
  fromClass: string; // specific class name OR 'ALL'
  toClass?: string; // overrides suggested next class when promoting single class
  closingAcademicYear: string;
  nextAcademicYear: string;
  archiveAndResetActive?: boolean;
  deactivateGraduated?: boolean;
  decisions?: PromotionExecutionDecisionInput[];
  // Live arrays mutated safely and returned
  students: StudentProfile[];
  classes: ClassGroup[];
  marks: AcademicMarkEntry[];
  attendance: AttendanceRecord[];
  testResults: TestResult[];
  badgeAwards: StudentBadgeAward[];
  teacherIds: Set<string>;
  defaultTeacherId: string;
}): {
  batch: AcademicArchiveBatch;
  remainingMarks: AcademicMarkEntry[];
  remainingAttendance: AttendanceRecord[];
  remainingTestResults: TestResult[];
  promotedStudentUserIds: Array<{ user_id: string; student_name: string; new_class: string; decision: PromotionDecision }>;
} {
  const nowIso = new Date().toISOString();
  const isAllMode = !params.fromClass || params.fromClass.trim().toUpperCase() === 'ALL';
  const resetActiveRecords = params.archiveAndResetActive !== false;
  const deactivateGraduated = params.deactivateGraduated !== false;

  const decisionMap = new Map<string, PromotionExecutionDecisionInput>();
  for (const d of params.decisions || []) {
    if (d?.student_doc_id) decisionMap.set(d.student_doc_id, d);
  }

  const candidateStudents = params.students.filter((s) => {
    if (!params.teacherIds.has(s.teacher_id)) return false;
    if (s.is_active === false || isGraduationTarget(s.class_name)) return false;
    if (isAllMode) return true;
    return isSamePromoClass(s.class_name, params.fromClass);
  });

  if (candidateStudents.length === 0) {
    throw new Error(
      isAllMode
        ? 'No active students found to promote in this school.'
        : `No active students found in ${params.fromClass}.`
    );
  }

  const archivedStudentIdsToClear = new Set<string>();
  const studentSnapshots: ArchivedStudentAcademicSnapshot[] = [];
  const promotedNotifications: Array<{
    user_id: string;
    student_name: string;
    new_class: string;
    decision: PromotionDecision;
  }> = [];

  let promotedCount = 0;
  let retainedCount = 0;
  let graduatedCount = 0;
  const targetClassesEnsured = new Set<string>();

  for (const stu of candidateStudents) {
    const custom = decisionMap.get(stu.id);
    const defaultNext = !isAllMode && params.toClass?.trim()
      ? params.toClass.trim()
      : getNextClassLabel(stu.class_name);

    const resolvedTarget = (custom?.to_class && custom.to_class.trim()) || defaultNext;
    let decision: PromotionDecision =
      custom?.decision || (isGraduationTarget(resolvedTarget) ? 'graduate' : 'promote');

    if (decision === 'promote' && isGraduationTarget(resolvedTarget)) {
      decision = 'graduate';
    }

    const stuMarks = params.marks.filter((m) => m.student_id === stu.id);
    const stuAtt = params.attendance.filter((a) => a.student_id === stu.id);
    const stuResults = params.testResults.filter((r) => r.student_id === stu.id);
    const stuBadges = params.badgeAwards.filter((b) => b.student_id === stu.id && b.is_current);

    const totalObt = stuMarks.reduce((a, m) => a + (m.marks_obtained ?? m.obtained_marks ?? 0), 0);
    const totalMax = stuMarks.reduce((a, m) => a + (m.max_marks || 0), 0);
    const marksPct =
      totalMax > 0
        ? Math.round((totalObt / totalMax) * 100)
        : stuMarks.length > 0
        ? Math.round(stuMarks.reduce((a, m) => a + (m.percentage || 0), 0) / stuMarks.length)
        : 0;

    const cbtAvg =
      stuResults.length > 0
        ? Math.round(stuResults.reduce((a, r) => a + (r.percentage || 0), 0) / stuResults.length)
        : 0;

    const presentDays = stuAtt.filter((a) => a.status === 'present').length;
    const absentDays = stuAtt.filter((a) => a.status === 'absent').length;
    const lateDays = stuAtt.filter((a) => a.status === 'late').length;
    const leaveDays = stuAtt.filter((a) => a.status === 'leave').length;
    const attPct = stuAtt.length > 0 ? Math.round((presentDays / stuAtt.length) * 100) : 0;

    const prevClass = stu.class_name;
    const prevSection = stu.section;
    const prevBatch = stu.batch_name || stu.batch;

    let finalNewClass = prevClass;
    if (decision === 'promote') {
      finalNewClass = resolvedTarget;
      stu.class_name = finalNewClass;
      if (custom?.new_section && custom.new_section.trim()) {
        stu.section = custom.new_section.trim();
      }
      if (custom?.new_roll_number && custom.new_roll_number.trim()) {
        stu.roll_number = custom.new_roll_number.trim();
      }
      targetClassesEnsured.add(finalNewClass);
      promotedCount += 1;
    } else if (decision === 'graduate') {
      finalNewClass = isGraduationTarget(resolvedTarget) ? resolvedTarget : 'Graduated (Alumni)';
      stu.class_name = finalNewClass;
      if (deactivateGraduated) {
        stu.is_active = false;
      }
      graduatedCount += 1;
    } else {
      finalNewClass = prevClass;
      retainedCount += 1;
    }

    studentSnapshots.push({
      student_doc_id: stu.id,
      student_id: stu.student_id,
      name: stu.name,
      roll_number: stu.roll_number,
      previous_class: prevClass,
      previous_section: prevSection,
      previous_batch: prevBatch,
      new_class: finalNewClass,
      new_section: stu.section,
      new_batch: stu.batch_name || stu.batch,
      decision,
      overall_marks_percentage: marksPct,
      overall_letter_grade: computeLetterGrade(marksPct, stuMarks.length > 0),
      cbt_avg_percentage: cbtAvg,
      attendance_percentage: attPct,
      present_days: presentDays,
      absent_days: absentDays,
      late_days: lateDays,
      leave_days: leaveDays,
      total_attendance_days: stuAtt.length,
      archived_marks: stuMarks.map((m) => ({ ...m })),
      archived_test_results: stuResults.map((r) => ({ ...r })),
      archived_attendance: stuAtt.map((a) => ({ ...a })),
      archived_badges: stuBadges.map((b) => ({ ...b })),
    });

    // Mark historical records of archived students for optional session reset
    if (resetActiveRecords) {
      archivedStudentIdsToClear.add(stu.id);
    }

    if (stu.user_id) {
      promotedNotifications.push({
        user_id: stu.user_id,
        student_name: stu.name,
        new_class: finalNewClass,
        decision,
      });
    }
  }

  // Ensure destination ClassGroup rows exist & update academic_year
  for (const targetCls of targetClassesEnsured) {
    const existingCls = params.classes.find(
      (c) => params.teacherIds.has(c.teacher_id) && isSamePromoClass(c.name, targetCls)
    );
    if (existingCls) {
      existingCls.academic_year = params.nextAcademicYear;
    } else {
      params.classes.push({
        id: `cls-promo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        teacher_id: params.defaultTeacherId,
        name: targetCls,
        section: 'Section A',
        subject: 'All Subjects',
        batch: 'Regular Batch',
        academic_year: params.nextAcademicYear,
        description: `Promoted session ${params.nextAcademicYear} for ${targetCls}`,
        student_count: 0,
      });
    }
  }

  // Archive active class badges for promoted students so their new class starts fresh while keeping trophy record in archive
  if (resetActiveRecords && archivedStudentIdsToClear.size > 0) {
    for (const b of params.badgeAwards) {
      if (b.is_current && archivedStudentIdsToClear.has(b.student_id)) {
        b.is_current = false;
        b.replaced_at = nowIso;
        b.replaced_by_student_name = `Archived (${params.closingAcademicYear})`;
      }
    }
  }

  const remainingMarks = resetActiveRecords
    ? params.marks.filter((m) => !archivedStudentIdsToClear.has(m.student_id))
    : params.marks;
  const remainingAttendance = resetActiveRecords
    ? params.attendance.filter((a) => !archivedStudentIdsToClear.has(a.student_id))
    : params.attendance;
  const remainingTestResults = resetActiveRecords
    ? params.testResults.filter((r) => !archivedStudentIdsToClear.has(r.student_id))
    : params.testResults;

  const summaryToClass = isAllMode
    ? 'Next Respective Classes'
    : (params.toClass?.trim() || getNextClassLabel(params.fromClass));

  const batch: AcademicArchiveBatch = {
    id: `arch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    academy_id: params.academyId,
    academy_name: params.academyName,
    closing_academic_year: params.closingAcademicYear.trim(),
    next_academic_year: params.nextAcademicYear.trim(),
    from_class: isAllMode ? 'All Eligible Classes' : params.fromClass,
    to_class: summaryToClass,
    promoted_at: nowIso,
    promoted_by_id: params.promotedById,
    promoted_by_name: params.promotedByName,
    total_processed: studentSnapshots.length,
    promoted_count: promotedCount,
    retained_count: retainedCount,
    graduated_count: graduatedCount,
    records_cleared_for_new_session: resetActiveRecords,
    student_snapshots: studentSnapshots,
  };

  return {
    batch,
    remainingMarks,
    remainingAttendance,
    remainingTestResults,
    promotedStudentUserIds: promotedNotifications,
  };
}
