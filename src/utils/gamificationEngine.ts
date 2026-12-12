import {
  AcademicMarkEntry,
  Assignment,
  AssignmentSubmission,
  AttendanceRecord,
  BadgeCategory,
  ClassmateMember,
  StudentBadgeAward,
  StudentLeaderboardEntry,
  StudentProfile,
  Test,
  TestResult,
} from '../types';

function norm(val: unknown): string {
  return typeof val === 'string' ? val.trim().toLowerCase().replace(/\s+/g, ' ') : '';
}

export function canonicalClassName(val: unknown): string {
  const s = norm(val);
  if (!s) return '';
  const match = s.match(/^(?:class|grade|std|standard)?\s*(\d{1,2})(?:st|nd|rd|th)?$/i);
  if (match) return `class ${parseInt(match[1], 10)}`;
  return s;
}

export function isSameClassName(a: unknown, b: unknown): boolean {
  const ca = canonicalClassName(a);
  const cb = canonicalClassName(b);
  if (!ca || !cb) return false;
  return ca === cb;
}

function isAllClassScope(val: unknown): boolean {
  const n = norm(val);
  return (
    !n ||
    n === 'all' ||
    n === 'all classes' ||
    n === 'all_classes' ||
    n === 'all students' ||
    n === 'all batches'
  );
}

export const BADGE_PRESETS: Array<{
  key: BadgeCategory;
  title: string;
  icon: NonNullable<StudentBadgeAward['badge_icon']>;
  defaultReason: string;
  singleton?: boolean;
}> = [
  {
    key: 'class_topper',
    title: 'Class Topper',
    icon: 'crown',
    defaultReason: 'Highest overall score across tests, attendance, and homework in class',
    singleton: true,
  },
  {
    key: 'attendance_90',
    title: '90%+ Attendance Star',
    icon: 'calendar',
    defaultReason: 'Maintained 90% or higher regular class attendance',
  },
  {
    key: 'timely_homework',
    title: 'Timely Homework Pro',
    icon: 'check',
    defaultReason: 'Submitted class homework on or before the due date',
  },
  {
    key: 'test_accuracy',
    title: 'Test Accuracy Master',
    icon: 'target',
    defaultReason: 'Scored 85%+ average accuracy across CBT tests & exams',
  },
  {
    key: 'daily_streak',
    title: 'Consistency Streak',
    icon: 'flame',
    defaultReason: 'Active daily attendance and learning streak of 5+ days',
  },
  {
    key: 'custom',
    title: 'Teacher Honor Badge',
    icon: 'star',
    defaultReason: 'Recognized by faculty for discipline, leadership, or class participation',
  },
];

function computeAttendanceStreakDays(records: AttendanceRecord[], submissions: AssignmentSubmission[], results: TestResult[]): number {
  const activeDates = new Set<string>();
  records.forEach((r) => {
    if ((r.status === 'present' || r.status === 'late') && r.date) {
      activeDates.add(r.date.slice(0, 10));
    }
  });
  submissions.forEach((s) => {
    const d = (s.submitted_at || '').slice(0, 10);
    if (d) activeDates.add(d);
  });
  results.forEach((r) => {
    const d = (r.completed_at || r.attempted_at || '').slice(0, 10);
    if (d) activeDates.add(d);
  });

  if (activeDates.size === 0) return 0;

  // Walk sorted attendance dates from latest backwards so multi-day gaps only break on explicit absent marks or >3 day gap
  const sortedAtt = [...records]
    .filter((r) => Boolean(r.date))
    .sort((a, b) => b.date.localeCompare(a.date));

  if (sortedAtt.length > 0) {
    let streak = 0;
    const seenDates = new Set<string>();
    for (const rec of sortedAtt) {
      const d = rec.date.slice(0, 10);
      if (seenDates.has(d)) continue;
      seenDates.add(d);
      if (rec.status === 'present' || rec.status === 'late') {
        streak += 1;
      } else if (rec.status === 'absent') {
        break;
      }
    }
    if (streak > 0) return streak;
  }

  return activeDates.size;
}

export interface ComputeLeaderboardInput {
  academyId: string;
  students: StudentProfile[];
  attendance: AttendanceRecord[];
  assignments: Assignment[];
  submissions: AssignmentSubmission[];
  tests: Test[];
  testResults: TestResult[];
  marks: AcademicMarkEntry[];
  badgeAwards: StudentBadgeAward[];
}

export function buildStudentLeaderboardEntries(input: ComputeLeaderboardInput): StudentLeaderboardEntry[] {
  const {
    academyId,
    students,
    attendance,
    assignments,
    submissions,
    tests,
    testResults,
    marks,
    badgeAwards,
  } = input;

  const currentBadgesByStudent = new Map<string, StudentBadgeAward[]>();
  badgeAwards
    .filter((b) => b.academy_id === academyId && b.is_current)
    .forEach((b) => {
      const list = currentBadgesByStudent.get(b.student_id) || [];
      list.push(b);
      currentBadgesByStudent.set(b.student_id, list);
    });

  const rawEntries: StudentLeaderboardEntry[] = students.map((stu) => {
    const stuAtt = attendance.filter((a) => a.student_id === stu.id);
    const presentCount = stuAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
    const attendancePct = stuAtt.length > 0 ? Math.round((presentCount / stuAtt.length) * 100) : 0;

    // Homework for student's class
    const classAssigns = assignments.filter(
      (a) => isAllClassScope(a.class_name) || isSameClassName(a.class_name, stu.class_name)
    );
    const assignById = new Map(classAssigns.map((a) => [a.id, a]));
    const stuSubs = submissions.filter((s) => s.student_id === stu.id);
    let timelyCount = 0;
    stuSubs.forEach((sub) => {
      const assign = assignById.get(sub.assignment_id);
      if (!assign || !assign.due_date) {
        timelyCount += 1;
        return;
      }
      const dueTime = new Date(
        assign.due_date.length <= 10 ? `${assign.due_date}T23:59:59` : assign.due_date
      ).getTime();
      const subTime = new Date(sub.submitted_at).getTime();
      if (!Number.isFinite(dueTime) || !Number.isFinite(subTime) || subTime <= dueTime) {
        timelyCount += 1;
      }
    });
    const totalHw = Math.max(classAssigns.length, stuSubs.length);
    const timelyHwPct = totalHw > 0 ? Math.round((timelyCount / totalHw) * 100) : 0;

    // CBT Test Accuracy + Marks Accuracy
    const stuResults = testResults.filter((r) => r.student_id === stu.id);
    const stuMarks = marks.filter((m) => m.student_id === stu.id);
    const testPctList: number[] = [];
    stuResults.forEach((r) => {
      if (typeof r.percentage === 'number' && Number.isFinite(r.percentage)) {
        testPctList.push(r.percentage);
      } else {
        const total = Number(r.total_marks || r.max_marks || 0);
        const obtained = Number(r.marks_obtained ?? r.score_obtained ?? 0);
        if (total > 0) {
          testPctList.push(Math.round((obtained / total) * 100));
        }
      }
    });
    stuMarks.forEach((m) => {
      if (m.max_marks > 0) {
        testPctList.push(Math.round((m.marks_obtained / m.max_marks) * 100));
      }
    });
    const testAccuracyPct =
      testPctList.length > 0
        ? Math.round(testPctList.reduce((acc, v) => acc + v, 0) / testPctList.length)
        : 0;

    const streakDays = computeAttendanceStreakDays(stuAtt, stuSubs, stuResults);
    const activeBadges = currentBadgesByStudent.get(stu.id) || [];

    const points =
      Math.round(attendancePct * 2) +
      Math.round(timelyHwPct * 2) +
      Math.round(testAccuracyPct * 3) +
      streakDays * 15 +
      activeBadges.length * 40;

    const eligible: BadgeCategory[] = [];
    if (attendancePct >= 90 && stuAtt.length >= 1) eligible.push('attendance_90');
    if (timelyHwPct >= 80 && timelyCount >= 1) eligible.push('timely_homework');
    if (testAccuracyPct >= 85 && testPctList.length >= 1) eligible.push('test_accuracy');
    if (streakDays >= 5) eligible.push('daily_streak');

    return {
      student_id: stu.id,
      student_code: stu.student_id,
      name: stu.name,
      profile_photo: stu.profile_photo,
      class_name: stu.class_name,
      section: stu.section,
      batch_name: stu.batch_name || stu.batch,
      attendance_pct: attendancePct,
      attendance_present: presentCount,
      attendance_total: stuAtt.length,
      timely_homework_pct: timelyHwPct,
      timely_homework_count: timelyCount,
      total_homework_count: totalHw,
      test_accuracy_pct: testAccuracyPct,
      tests_taken: testPctList.length,
      streak_days: streakDays,
      points,
      rank: 0,
      badges: activeBadges,
      eligible_milestones: eligible,
    };
  });

  // Sort globally by points desc, test accuracy desc, attendance desc, name asc
  const sorted = [...rawEntries].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.test_accuracy_pct !== a.test_accuracy_pct) return b.test_accuracy_pct - a.test_accuracy_pct;
    if (b.attendance_pct !== a.attendance_pct) return b.attendance_pct - a.attendance_pct;
    return a.name.localeCompare(b.name);
  });

  sorted.forEach((entry, idx) => {
    entry.rank = idx + 1;
  });

  return sorted;
}

export function rankClassEntries(entries: StudentLeaderboardEntry[], className: string): StudentLeaderboardEntry[] {
  const classEntries = entries
    .filter((e) => isSameClassName(e.class_name, className))
    .map((e) => ({ ...e, eligible_milestones: [...e.eligible_milestones] }));

  classEntries.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.test_accuracy_pct !== a.test_accuracy_pct) return b.test_accuracy_pct - a.test_accuracy_pct;
    if (b.attendance_pct !== a.attendance_pct) return b.attendance_pct - a.attendance_pct;
    return a.name.localeCompare(b.name);
  });

  classEntries.forEach((e, idx) => {
    e.rank = idx + 1;
    if (idx === 0 && e.points > 0 && !e.eligible_milestones.includes('class_topper')) {
      e.eligible_milestones.unshift('class_topper');
    }
  });

  return classEntries;
}

export function archivePreviousHoldersIfNeeded(
  allAwards: StudentBadgeAward[],
  params: {
    academyId: string;
    className: string;
    badgeKey: BadgeCategory;
    badgeTitle: string;
    newStudentId: string;
    newStudentName: string;
    singletonOnly?: boolean;
    nowIso: string;
  }
) {
  const isSingleton = params.singletonOnly || params.badgeKey === 'class_topper';
  if (!isSingleton) return;

  allAwards.forEach((award) => {
    if (
      award.academy_id === params.academyId &&
      award.is_current &&
      isSameClassName(award.class_name, params.className) &&
      award.badge_key === params.badgeKey &&
      norm(award.badge_title) === norm(params.badgeTitle) &&
      award.student_id !== params.newStudentId
    ) {
      award.is_current = false;
      award.replaced_at = params.nowIso;
      award.replaced_by_student_id = params.newStudentId;
      award.replaced_by_student_name = params.newStudentName;
    }
  });
}

export function syncClassMilestoneBadges(params: {
  allAwards: StudentBadgeAward[];
  academyId: string;
  className: string;
  classEntries: StudentLeaderboardEntry[];
  teacherId: string;
  teacherName: string;
}): { awardedCount: number; updatedAwards: StudentBadgeAward[] } {
  const { allAwards, academyId, className, classEntries, teacherId, teacherName } = params;
  const nowIso = new Date().toISOString();
  const newlyAwarded: StudentBadgeAward[] = [];

  const grantOrUpdate = (
    entry: StudentLeaderboardEntry,
    key: BadgeCategory,
    title: string,
    icon: StudentBadgeAward['badge_icon'],
    reason: string,
    metricValue: string,
    singleton = false
  ) => {
    if (singleton) {
      archivePreviousHoldersIfNeeded(allAwards, {
        academyId,
        className,
        badgeKey: key,
        badgeTitle: title,
        newStudentId: entry.student_id,
        newStudentName: entry.name,
        singletonOnly: true,
        nowIso,
      });
    }

    const existingCurrent = allAwards.find(
      (a) =>
        a.academy_id === academyId &&
        a.is_current &&
        isSameClassName(a.class_name, className) &&
        a.badge_key === key &&
        a.student_id === entry.student_id
    );

    if (existingCurrent) {
      existingCurrent.reason = reason;
      existingCurrent.metric_value = metricValue;
      return;
    }

    const award: StudentBadgeAward = {
      id: `bdg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      academy_id: academyId,
      class_name: entry.class_name || className,
      batch_name: entry.batch_name,
      badge_key: key,
      badge_title: title,
      badge_icon: icon,
      student_id: entry.student_id,
      student_code: entry.student_code,
      student_name: entry.name,
      student_photo: entry.profile_photo,
      reason,
      metric_value: metricValue,
      is_current: true,
      is_auto: true,
      awarded_by_id: teacherId,
      awarded_by_name: teacherName,
      awarded_at: nowIso,
    };

    allAwards.unshift(award);
    newlyAwarded.push(award);
  };

  classEntries.forEach((entry) => {
    if (entry.attendance_pct >= 90 && entry.attendance_total >= 1) {
      grantOrUpdate(
        entry,
        'attendance_90',
        '90%+ Attendance Star',
        'calendar',
        `${entry.attendance_pct}% attendance (${entry.attendance_present}/${entry.attendance_total} days)`,
        `${entry.attendance_pct}%`
      );
    }
    if (entry.timely_homework_pct >= 80 && entry.timely_homework_count >= 1) {
      grantOrUpdate(
        entry,
        'timely_homework',
        'Timely Homework Pro',
        'check',
        `${entry.timely_homework_pct}% timely submissions (${entry.timely_homework_count}/${entry.total_homework_count})`,
        `${entry.timely_homework_pct}%`
      );
    }
    if (entry.test_accuracy_pct >= 85 && entry.tests_taken >= 1) {
      grantOrUpdate(
        entry,
        'test_accuracy',
        'Test Accuracy Master',
        'target',
        `${entry.test_accuracy_pct}% average accuracy across ${entry.tests_taken} assessment(s)`,
        `${entry.test_accuracy_pct}%`
      );
    }
    if (entry.streak_days >= 5) {
      grantOrUpdate(
        entry,
        'daily_streak',
        'Consistency Streak',
        'flame',
        `${entry.streak_days}-day active attendance & learning streak`,
        `${entry.streak_days}d`
      );
    }
    if (entry.rank === 1 && entry.points > 0) {
      grantOrUpdate(
        entry,
        'class_topper',
        'Class Topper',
        'crown',
        `Rank #1 in ${className} with ${entry.points} pts (${entry.test_accuracy_pct}% test avg, ${entry.attendance_pct}% attendance)`,
        `#1 · ${entry.points} pts`,
        true
      );
    }
  });

  return { awardedCount: newlyAwarded.length, updatedAwards: newlyAwarded };
}

export function buildClassmatesDirectory(params: {
  academyId: string;
  students: StudentProfile[];
  detectedClass: string;
  badgeAwards: StudentBadgeAward[];
}): ClassmateMember[] {
  const { academyId, students, detectedClass, badgeAwards } = params;
  const activeBadgesByStudent = new Map<string, StudentBadgeAward[]>();

  badgeAwards
    .filter((b) => b.academy_id === academyId && b.is_current && isSameClassName(b.class_name, detectedClass))
    .forEach((b) => {
      const list = activeBadgesByStudent.get(b.student_id) || [];
      list.push(b);
      activeBadgesByStudent.set(b.student_id, list);
    });

  return students
    .filter((s) => s.is_active !== false && isSameClassName(s.class_name, detectedClass))
    .map((s) => ({
      id: s.id,
      student_id: s.student_id,
      name: s.name,
      profile_photo: s.profile_photo || '',
      class_name: s.class_name,
      section: s.section,
      batch_name: s.batch_name || s.batch,
      badges: activeBadgesByStudent.get(s.id) || [],
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
