import {
  AcademicMarkEntry,
  AttendanceRecord,
  StudyChecklistTask,
  StudyExamTarget,
  StudyFocusSession,
  StudyPlannerData,
  StudyPlannerStats,
  Test,
} from '../types';

export function getLocalDateKey(dateInput?: Date | string): string {
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    return dateInput.trim();
  }
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) {
    return new Date().toISOString().split('T')[0];
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return getLocalDateKey(dt);
}

export function computeDaysUntilExam(examDate: string, todayKey?: string): number {
  const baseKey = todayKey || getLocalDateKey();
  const [y1, m1, d1] = baseKey.split('-').map((n) => parseInt(n, 10));
  const [y2, m2, d2] = (examDate || baseKey).split('-').map((n) => parseInt(n, 10));
  const start = new Date(y1, (m1 || 1) - 1, d1 || 1).getTime();
  const end = new Date(y2, (m2 || 1) - 1, d2 || 1).getTime();
  return Math.round((end - start) / (24 * 60 * 60 * 1000));
}

export function computeStudyPlannerStats(params: {
  exams: StudyExamTarget[];
  tasks: StudyChecklistTask[];
  sessions: StudyFocusSession[];
  todayKey?: string;
}): StudyPlannerStats {
  const todayKey = params.todayKey || getLocalDateKey();
  const focusSessions = (params.sessions || []).filter((s) => s.mode === 'focus');

  const activeDaySet = new Set<string>();
  const minutesByDay = new Map<string, number>();
  const pomodorosByDay = new Map<string, number>();

  for (const session of focusSessions) {
    const dk = session.date || getLocalDateKey(session.completed_at);
    if (!dk) continue;
    activeDaySet.add(dk);
    minutesByDay.set(dk, (minutesByDay.get(dk) || 0) + Math.max(0, Number(session.duration_minutes) || 0));
    pomodorosByDay.set(dk, (pomodorosByDay.get(dk) || 0) + 1);
  }

  for (const task of params.tasks || []) {
    if (task.completed) {
      const dk = task.completed_at ? getLocalDateKey(task.completed_at) : task.planned_date;
      if (dk) activeDaySet.add(dk);
    }
  }

  // Consecutive streak ending today or yesterday
  let streakDays = 0;
  let cursor = activeDaySet.has(todayKey) ? todayKey : addDaysToDateKey(todayKey, -1);
  while (activeDaySet.has(cursor)) {
    streakDays += 1;
    cursor = addDaysToDateKey(cursor, -1);
  }

  // Longest streak across all recorded active days
  const sortedDays = Array.from(activeDaySet).sort();
  let longestStreak = 0;
  let running = 0;
  let prevDay = '';
  for (const dk of sortedDays) {
    if (!prevDay || addDaysToDateKey(prevDay, 1) === dk) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestStreak) longestStreak = running;
    prevDay = dk;
  }

  const todayTasks = (params.tasks || []).filter((t) => t.planned_date === todayKey);
  const todayTasksDone = todayTasks.filter((t) => t.completed).length;

  const weeklyBars: StudyPlannerStats['weekly_bars'] = [];
  let weeklyFocusMinutes = 0;
  for (let offset = -6; offset <= 0; offset++) {
    const dk = addDaysToDateKey(todayKey, offset);
    const [y, m, d] = dk.split('-').map((n) => parseInt(n, 10));
    const dt = new Date(y, (m || 1) - 1, d || 1);
    const label = dt.toLocaleDateString(undefined, { weekday: 'short' });
    const minutes = minutesByDay.get(dk) || 0;
    const pomodoros = pomodorosByDay.get(dk) || 0;
    weeklyFocusMinutes += minutes;
    weeklyBars.push({ date: dk, label, minutes, pomodoros });
  }

  const totalFocusMinutes = focusSessions.reduce(
    (sum, s) => sum + Math.max(0, Number(s.duration_minutes) || 0),
    0
  );

  const upcomingGoals = (params.exams || [])
    .filter((e) => computeDaysUntilExam(e.exam_date, todayKey) >= 0 && (e.daily_goal_minutes || 0) > 0)
    .map((e) => Number(e.daily_goal_minutes));
  const dailyGoalMinutes = upcomingGoals.length > 0 ? Math.max(...upcomingGoals) : 100;

  return {
    streak_days: streakDays,
    longest_streak: longestStreak,
    today_focus_minutes: minutesByDay.get(todayKey) || 0,
    today_pomodoros: pomodorosByDay.get(todayKey) || 0,
    weekly_focus_minutes: weeklyFocusMinutes,
    total_focus_minutes: totalFocusMinutes,
    today_tasks_done: todayTasksDone,
    today_tasks_total: todayTasks.length,
    daily_goal_minutes: dailyGoalMinutes,
    weekly_bars: weeklyBars,
  };
}

export function buildStudyPlannerPayload(params: {
  studentId: string;
  exams: StudyExamTarget[];
  tasks: StudyChecklistTask[];
  sessions: StudyFocusSession[];
}): StudyPlannerData {
  const myExams = [...(params.exams || [])]
    .filter((e) => e.student_id === params.studentId)
    .sort((a, b) => a.exam_date.localeCompare(b.exam_date));
  const myTasks = [...(params.tasks || [])]
    .filter((t) => t.student_id === params.studentId)
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (a.priority !== b.priority) return a.priority === 'high' ? -1 : 1;
      return a.planned_date.localeCompare(b.planned_date);
    });
  const mySessions = [...(params.sessions || [])]
    .filter((s) => s.student_id === params.studentId)
    .sort((a, b) => new Date(b.completed_at).getTime() - new Date(a.completed_at).getTime());

  const stats = computeStudyPlannerStats({
    exams: myExams,
    tasks: myTasks,
    sessions: mySessions,
  });

  return {
    exams: myExams,
    tasks: myTasks,
    sessions: mySessions,
    stats,
  };
}

export function generateSmartDailyStudyPlan(params: {
  studentId: string;
  academyId?: string;
  exams: StudyExamTarget[];
  existingTasks: StudyChecklistTask[];
  upcomingTests?: Test[];
  recentMarks?: AcademicMarkEntry[];
  recentAttendance?: AttendanceRecord[];
}): Array<Omit<StudyChecklistTask, 'id' | 'created_at'>> {
  const todayKey = getLocalDateKey();
  const todayExistingTitles = new Set(
    params.existingTasks
      .filter((t) => t.student_id === params.studentId && t.planned_date === todayKey)
      .map((t) => `${t.subject.trim().toLowerCase()}::${t.title.trim().toLowerCase()}`)
  );

  const suggestions: Array<Omit<StudyChecklistTask, 'id' | 'created_at'>> = [];

  const pushUnique = (item: Omit<StudyChecklistTask, 'id' | 'created_at'>) => {
    const key = `${item.subject.trim().toLowerCase()}::${item.title.trim().toLowerCase()}`;
    if (todayExistingTitles.has(key)) return;
    todayExistingTitles.add(key);
    suggestions.push(item);
  };

  // 1. Prioritize nearest upcoming target exams
  const activeExams = [...(params.exams || [])]
    .filter((e) => e.student_id === params.studentId && computeDaysUntilExam(e.exam_date, todayKey) >= 0)
    .sort((a, b) => a.exam_date.localeCompare(b.exam_date));

  for (const exam of activeExams.slice(0, 3)) {
    const daysLeft = computeDaysUntilExam(exam.exam_date, todayKey);
    const isUrgent = daysLeft <= 10;
    const actionLabel =
      daysLeft <= 3
        ? `Final revision & timed sample paper for ${exam.exam_name}`
        : daysLeft <= 10
        ? `Solve key questions & formula recap for ${exam.exam_name}`
        : `Concept notes & practice set for ${exam.exam_name}`;

    pushUnique({
      student_id: params.studentId,
      academy_id: params.academyId,
      exam_id: exam.id,
      title: actionLabel,
      subject: exam.subject || 'General',
      chapter: daysLeft === 0 ? 'Exam Day Today' : `${daysLeft}d left`,
      planned_date: todayKey,
      priority: isUrgent ? 'high' : 'normal',
      target_pomodoros: isUrgent ? 3 : 2,
      completed_pomodoros: 0,
      completed: false,
    });
  }

  // 2. Include upcoming school CBT tests if available
  for (const test of (params.upcomingTests || []).slice(0, 2)) {
    pushUnique({
      student_id: params.studentId,
      academy_id: params.academyId,
      title: `Prepare for mock test: ${test.title}`,
      subject: test.subject || 'Mock Test',
      chapter: test.chapter || 'Practice',
      planned_date: todayKey,
      priority: 'high',
      target_pomodoros: 2,
      completed_pomodoros: 0,
      completed: false,
    });
  }

  // 3. Identify lowest-scoring subject from marks for extra focus
  const subjectStats = new Map<string, { sum: number; count: number }>();
  for (const m of params.recentMarks || []) {
    if (!m.subject) continue;
    const cur = subjectStats.get(m.subject) || { sum: 0, count: 0 };
    cur.sum += Number(m.percentage || 0);
    cur.count += 1;
    subjectStats.set(m.subject, cur);
  }
  const weakestSubject = Array.from(subjectStats.entries())
    .map(([sub, val]) => ({ subject: sub, avg: val.sum / val.count }))
    .sort((a, b) => a.avg - b.avg)[0];

  if (weakestSubject && weakestSubject.avg < 80) {
    pushUnique({
      student_id: params.studentId,
      academy_id: params.academyId,
      title: `Strengthen weak topics (${Math.round(weakestSubject.avg)}% avg)`,
      subject: weakestSubject.subject,
      chapter: 'Targeted Improvement',
      planned_date: todayKey,
      priority: 'high',
      target_pomodoros: 2,
      completed_pomodoros: 0,
      completed: false,
    });
  }

  // 4. Fallback balanced revision slots if student has no exams/tests yet
  if (suggestions.length === 0) {
    pushUnique({
      student_id: params.studentId,
      academy_id: params.academyId,
      title: 'Revise today’s classroom notes & solved examples',
      subject: 'Core Revision',
      chapter: 'Daily Review',
      planned_date: todayKey,
      priority: 'normal',
      target_pomodoros: 2,
      completed_pomodoros: 0,
      completed: false,
    });
    pushUnique({
      student_id: params.studentId,
      academy_id: params.academyId,
      title: 'Practice 15 MCQs / previous questions without notes',
      subject: 'Self Practice',
      chapter: 'Active Recall',
      planned_date: todayKey,
      priority: 'normal',
      target_pomodoros: 1,
      completed_pomodoros: 0,
      completed: false,
    });
  }

  return suggestions.slice(0, 5);
}
