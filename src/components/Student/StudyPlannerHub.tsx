import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
  Flame,
  Calendar,
  Timer,
  Sparkles,
  BookOpen,
  Volume2,
  VolumeX,
  Target,
  Check,
  Clock,
  BarChart3,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import {
  StudyChecklistTask,
  StudyExamTarget,
  StudyFocusSession,
  StudyPlannerData,
} from '../../types';
import {
  addDaysToDateKey,
  computeDaysUntilExam,
  getLocalDateKey,
} from '../../utils/studyPlannerEngine';

type TimerMode = 'focus' | 'short_break' | 'long_break';

interface PersistedTimerState {
  mode: TimerMode;
  focusMinutes: number;
  breakMinutes: number;
  longBreakMinutes: number;
  isRunning: boolean;
  targetEndMs: number | null;
  pausedRemainingSec: number;
  taskId: string;
  taskTitle: string;
  subject: string;
}

const MODE_LABELS: Record<TimerMode, string> = {
  focus: 'Focus Session',
  short_break: 'Short Break',
  long_break: 'Long Break',
};

const FOCUS_PRESETS = [15, 25, 45, 50];

function playCompletionChime() {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.38);
    });
  } catch {
    // Ignore Web Audio restrictions when blocked by browser policy
  }
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const StudyPlannerHub: React.FC = () => {
  const { student } = useAuth();
  const storageKey = `academiq_pomodoro_timer_v1_${student?.id || 'local'}`;
  const todayKey = getLocalDateKey();

  const [planner, setPlanner] = useState<StudyPlannerData | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Exam creator state
  const [showExamForm, setShowExamForm] = useState(false);
  const [examName, setExamName] = useState('');
  const [examSubject, setExamSubject] = useState('');
  const [examDate, setExamDate] = useState(() => addDaysToDateKey(getLocalDateKey(), 14));
  const [dailyGoalInput, setDailyGoalInput] = useState(100);
  const [examNotes, setExamNotes] = useState('');
  const [savingExam, setSavingExam] = useState(false);

  // Task creator & filter state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskSubject, setTaskSubject] = useState('');
  const [taskDate, setTaskDate] = useState(todayKey);
  const [taskPriority, setTaskPriority] = useState<'high' | 'normal'>('normal');
  const [taskPomodoros, setTaskPomodoros] = useState(2);
  const [savingTask, setSavingTask] = useState(false);
  const [autoPlanning, setAutoPlanning] = useState(false);
  const [taskFilter, setTaskFilter] = useState<'today' | 'all' | 'completed'>('today');

  // Pomodoro state
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [timerState, setTimerState] = useState<PersistedTimerState>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedTimerState;
        if (parsed && typeof parsed.pausedRemainingSec === 'number') {
          return parsed;
        }
      }
    } catch {
      // Fallback to defaults
    }
    return {
      mode: 'focus',
      focusMinutes: 25,
      breakMinutes: 5,
      longBreakMinutes: 15,
      isRunning: false,
      targetEndMs: null,
      pausedRemainingSec: 25 * 60,
      taskId: '',
      taskTitle: '',
      subject: 'Self Study',
    };
  });

  const [remainingSec, setRemainingSec] = useState<number>(() => {
    if (timerState.isRunning && timerState.targetEndMs) {
      return Math.max(0, Math.ceil((timerState.targetEndMs - Date.now()) / 1000));
    }
    return timerState.pausedRemainingSec;
  });

  const finishingRef = useRef(false);

  const showStatus = (type: 'success' | 'error', text: string) => {
    setStatusMsg({ type, text });
    window.setTimeout(() => {
      setStatusMsg((prev) => (prev?.text === text ? null : prev));
    }, 3600);
  };

  const loadPlanner = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const data = await api.student.getStudyPlanner();
      setPlanner(data);
    } catch (err: any) {
      if (!silent) {
        showStatus('error', err?.message || 'Unable to load study planner.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadPlanner();
  }, []);

  // Persist timer snapshot
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(timerState));
    } catch {
      // Ignore quota errors
    }
  }, [storageKey, timerState]);

  const getModeDurationMinutes = (mode: TimerMode, state: PersistedTimerState): number => {
    if (mode === 'focus') return state.focusMinutes || 25;
    if (mode === 'short_break') return state.breakMinutes || 5;
    return state.longBreakMinutes || 15;
  };

  const completeActiveSession = async (manualElapsedMinutes?: number) => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    try {
      const baseMinutes = getModeDurationMinutes(timerState.mode, timerState);
      const duration = Math.max(1, manualElapsedMinutes ?? baseMinutes);

      if (soundEnabled) playCompletionChime();

      await api.student.recordStudyFocusSession({
        task_id: timerState.taskId || undefined,
        task_title: timerState.taskTitle || undefined,
        subject: timerState.subject || 'Self Study',
        mode: timerState.mode,
        duration_minutes: duration,
        date: getLocalDateKey(),
      });

      const nextMode: TimerMode = timerState.mode === 'focus' ? 'short_break' : 'focus';
      const nextSeconds = getModeDurationMinutes(nextMode, timerState) * 60;

      setTimerState((prev) => ({
        ...prev,
        mode: nextMode,
        isRunning: false,
        targetEndMs: null,
        pausedRemainingSec: nextSeconds,
      }));
      setRemainingSec(nextSeconds);

      showStatus(
        'success',
        timerState.mode === 'focus'
          ? `${duration} min focus session logged! Take a short break.`
          : 'Break finished. Ready for your next focus block.'
      );
      await loadPlanner(true);
    } catch (err: any) {
      showStatus('error', err?.message || 'Could not log focus session.');
    } finally {
      finishingRef.current = false;
    }
  };

  // Accurate interval driven by targetEndMs
  useEffect(() => {
    if (!timerState.isRunning || !timerState.targetEndMs) {
      setRemainingSec(timerState.pausedRemainingSec);
      return;
    }

    const tick = () => {
      const left = Math.max(0, Math.ceil((timerState.targetEndMs! - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0 && !finishingRef.current) {
        completeActiveSession();
      }
    };

    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [timerState.isRunning, timerState.targetEndMs, timerState.pausedRemainingSec]);

  const handleStartPause = () => {
    if (timerState.isRunning) {
      const left = timerState.targetEndMs
        ? Math.max(1, Math.ceil((timerState.targetEndMs - Date.now()) / 1000))
        : remainingSec;
      setTimerState((prev) => ({
        ...prev,
        isRunning: false,
        targetEndMs: null,
        pausedRemainingSec: left,
      }));
      setRemainingSec(left);
    } else {
      const startSec =
        remainingSec > 0 ? remainingSec : getModeDurationMinutes(timerState.mode, timerState) * 60;
      setTimerState((prev) => ({
        ...prev,
        isRunning: true,
        targetEndMs: Date.now() + startSec * 1000,
        pausedRemainingSec: startSec,
      }));
    }
  };

  const handleResetTimer = () => {
    const resetSec = getModeDurationMinutes(timerState.mode, timerState) * 60;
    setTimerState((prev) => ({
      ...prev,
      isRunning: false,
      targetEndMs: null,
      pausedRemainingSec: resetSec,
    }));
    setRemainingSec(resetSec);
  };

  const handleSwitchMode = (mode: TimerMode) => {
    const mins =
      mode === 'focus'
        ? timerState.focusMinutes
        : mode === 'short_break'
        ? timerState.breakMinutes
        : timerState.longBreakMinutes;
    const secs = mins * 60;
    setTimerState((prev) => ({
      ...prev,
      mode,
      isRunning: false,
      targetEndMs: null,
      pausedRemainingSec: secs,
    }));
    setRemainingSec(secs);
  };

  const handleSetFocusPreset = (mins: number) => {
    const secs = mins * 60;
    setTimerState((prev) => ({
      ...prev,
      mode: 'focus',
      focusMinutes: mins,
      isRunning: false,
      targetEndMs: null,
      pausedRemainingSec: secs,
    }));
    setRemainingSec(secs);
  };

  const handleBindTask = (task: StudyChecklistTask | null) => {
    const secs = timerState.focusMinutes * 60;
    setTimerState((prev) => ({
      ...prev,
      mode: 'focus',
      isRunning: false,
      targetEndMs: null,
      pausedRemainingSec: secs,
      taskId: task ? task.id : '',
      taskTitle: task ? task.title : '',
      subject: task ? task.subject || 'Self Study' : 'Self Study',
    }));
    setRemainingSec(secs);
  };

  const handleFinishEarlyLog = () => {
    const totalSec = getModeDurationMinutes(timerState.mode, timerState) * 60;
    const elapsedSec = Math.max(60, totalSec - remainingSec);
    const elapsedMins = Math.max(1, Math.round(elapsedSec / 60));
    completeActiveSession(elapsedMins);
  };

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!examName.trim() || !examDate) return;
    setSavingExam(true);
    try {
      await api.student.createStudyExam({
        exam_name: examName.trim(),
        subject: examSubject.trim() || 'All Subjects',
        exam_date: examDate,
        daily_goal_minutes: dailyGoalInput,
        notes: examNotes.trim() || undefined,
      });
      setExamName('');
      setExamSubject('');
      setExamNotes('');
      setShowExamForm(false);
      showStatus('success', 'Exam date added to your countdown planner.');
      await loadPlanner(true);
    } catch (err: any) {
      showStatus('error', err?.message || 'Failed to add target exam.');
    } finally {
      setSavingExam(false);
    }
  };

  const handleDeleteExam = async (examId: string) => {
    try {
      await api.student.deleteStudyExam(examId);
      showStatus('success', 'Exam target removed.');
      await loadPlanner(true);
    } catch (err: any) {
      showStatus('error', err?.message || 'Failed to delete exam target.');
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setSavingTask(true);
    try {
      await api.student.createStudyTask({
        title: taskTitle.trim(),
        subject: taskSubject.trim() || 'Self Study',
        planned_date: taskDate || todayKey,
        priority: taskPriority,
        target_pomodoros: taskPomodoros,
      });
      setTaskTitle('');
      setTaskSubject('');
      showStatus('success', 'Study task added to checklist.');
      await loadPlanner(true);
    } catch (err: any) {
      showStatus('error', err?.message || 'Failed to create task.');
    } finally {
      setSavingTask(false);
    }
  };

  const handleAutoPlan = async () => {
    setAutoPlanning(true);
    try {
      const res = await api.student.autoPlanStudyTasks();
      const createdCount = Array.isArray(res?.created) ? res.created.length : 0;
      showStatus(
        'success',
        createdCount > 0
          ? `Added ${createdCount} smart study tasks based on your upcoming exams & subjects.`
          : 'Today’s checklist already covers your top exam priorities.'
      );
      await loadPlanner(true);
    } catch (err: any) {
      showStatus('error', err?.message || 'Unable to generate smart plan.');
    } finally {
      setAutoPlanning(false);
    }
  };

  const handleToggleTask = async (task: StudyChecklistTask) => {
    try {
      await api.student.updateStudyTask(task.id, { completed: !task.completed });
      await loadPlanner(true);
    } catch (err: any) {
      showStatus('error', err?.message || 'Failed to update task.');
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    try {
      await api.student.deleteStudyTask(taskId);
      if (timerState.taskId === taskId) {
        setTimerState((prev) => ({ ...prev, taskId: '', taskTitle: '' }));
      }
      await loadPlanner(true);
    } catch (err: any) {
      showStatus('error', err?.message || 'Failed to remove task.');
    }
  };

  const stats = planner?.stats || {
    streak_days: 0,
    longest_streak: 0,
    today_focus_minutes: 0,
    today_pomodoros: 0,
    weekly_focus_minutes: 0,
    total_focus_minutes: 0,
    today_tasks_done: 0,
    today_tasks_total: 0,
    daily_goal_minutes: 100,
    weekly_bars: [],
  };

  const exams: StudyExamTarget[] = planner?.exams || [];
  const tasks: StudyChecklistTask[] = planner?.tasks || [];
  const sessions: StudyFocusSession[] = planner?.sessions || [];

  const filteredTasks = useMemo(() => {
    if (taskFilter === 'today') {
      return tasks.filter((t) => t.planned_date === todayKey);
    }
    if (taskFilter === 'completed') {
      return tasks.filter((t) => t.completed);
    }
    return tasks;
  }, [tasks, taskFilter, todayKey]);

  const pendingTodayTasks = useMemo(
    () => tasks.filter((t) => !t.completed),
    [tasks]
  );

  const totalModeSec = getModeDurationMinutes(timerState.mode, timerState) * 60;
  const ringProgress = totalModeSec > 0 ? Math.min(1, Math.max(0, 1 - remainingSec / totalModeSec)) : 0;
  const ringRadius = 86;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - ringProgress);

  const goalPct =
    stats.daily_goal_minutes > 0
      ? Math.min(100, Math.round((stats.today_focus_minutes / stats.daily_goal_minutes) * 100))
      : 0;

  const maxWeeklyMinutes = Math.max(
    50,
    ...stats.weekly_bars.map((b) => b.minutes)
  );

  if (loading) {
    return (
      <div className="glass-card rounded-2xl p-10 text-center text-sm font-medium text-slate-600">
        Loading study planner and focus timer...
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Timer className="w-6 h-6 text-emerald-700" />
            <span>Personal Study Planner &amp; Focus Timer</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Schedule exam countdowns, auto-plan daily checklists, and build focus streaks with 25-minute Pomodoro blocks.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            id="btn-toggle-exam-form"
            type="button"
            onClick={() => setShowExamForm((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-white/80 hover:bg-white border border-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
          >
            <Calendar className="w-4 h-4 text-emerald-700" />
            <span>{showExamForm ? 'Close Exam Form' : 'Add Exam Date'}</span>
          </button>

          <button
            id="btn-auto-plan-study-tasks"
            type="button"
            disabled={autoPlanning}
            onClick={handleAutoPlan}
            className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>{autoPlanning ? 'Planning...' : 'Smart Auto-Plan Today'}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          role="status"
          className={`px-4 py-3 rounded-xl text-xs font-semibold flex items-center justify-between border ${
            statusMsg.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4 Clean KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="glass-card rounded-2xl p-4 border border-white/60">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Study Streak
            </span>
            <Flame className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {stats.streak_days}d
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              Best {stats.longest_streak}d
            </span>
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4 border border-white/60">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Today&apos;s Focus
            </span>
            <Clock className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {stats.today_focus_minutes}m
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              Goal {stats.daily_goal_minutes}m ({goalPct}%)
            </span>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4 border border-white/60">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Today&apos;s Checklist
            </span>
            <CheckCircle2 className="w-4 h-4 text-indigo-700" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {stats.today_tasks_done} / {stats.today_tasks_total}
            </span>
            <span className="text-xs text-slate-500">completed</span>
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4 border border-white/60">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              7-Day Study Total
            </span>
            <BarChart3 className="w-4 h-4 text-rose-700" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {stats.weekly_focus_minutes}m
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              · {stats.today_pomodoros} blocks today
            </span>
          </div>
        </div>
      </div>

      {/* Add Exam Form (collapsible) */}
      {showExamForm && (
        <form
          onSubmit={handleCreateExam}
          className="glass-card rounded-2xl p-5 border border-emerald-200/80 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Target className="w-4 h-4 text-emerald-700" />
              <span>Schedule Target Exam</span>
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Exam Name *
              </label>
              <input
                id="input-exam-name"
                type="text"
                required
                placeholder="e.g., Half-Yearly Science"
                value={examName}
                onChange={(e) => setExamName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Subject
              </label>
              <input
                id="input-exam-subject"
                type="text"
                placeholder="e.g., Mathematics"
                value={examSubject}
                onChange={(e) => setExamSubject(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Exam Date *
              </label>
              <input
                id="input-exam-date"
                type="date"
                required
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Daily Goal (mins)
              </label>
              <input
                id="input-exam-goal"
                type="number"
                min={25}
                max={480}
                step={25}
                value={dailyGoalInput}
                onChange={(e) => setDailyGoalInput(Number(e.target.value) || 100)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <input
              type="text"
              placeholder="Syllabus chapters or revision note (optional)"
              value={examNotes}
              onChange={(e) => setExamNotes(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
            <button
              id="btn-save-study-exam"
              type="submit"
              disabled={savingExam}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              {savingExam ? 'Saving...' : 'Save Exam Target'}
            </button>
          </div>
        </form>
      )}

      {/* Main Workspace Grid: Focus Timer (Left) + Checklist & Exams (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Pomodoro Focus Timer & 7-Day Activity */}
        <div className="lg:col-span-5 space-y-5">
          <div className="glass-card rounded-3xl p-5 sm:p-6 border border-white/60 space-y-5">
            {/* Mode Switcher + Sound Toggle */}
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex p-1 rounded-xl bg-slate-100/90 border border-slate-200/70">
                {(['focus', 'short_break', 'long_break'] as TimerMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleSwitchMode(m)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      timerState.mode === m
                        ? 'bg-emerald-700 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m === 'focus' ? 'Focus' : m === 'short_break' ? 'Short Break' : 'Long Break'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                aria-label={soundEnabled ? 'Mute timer chime' : 'Enable timer chime'}
                className="p-2 rounded-xl bg-white/80 border border-slate-200 text-slate-600 hover:text-slate-900 cursor-pointer"
                title={soundEnabled ? 'Sound chime ON' : 'Sound chime OFF'}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-700" /> : <VolumeX className="w-4 h-4" />}
              </button>
            </div>

            {/* Circular Timer Ring */}
            <div className="flex flex-col items-center justify-center py-2">
              <div className="relative w-52 h-52 flex items-center justify-center">
                <svg className="w-52 h-52 -rotate-90" viewBox="0 0 200 200">
                  <circle
                    cx="100"
                    cy="100"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="10"
                    className="text-slate-200/80"
                  />
                  <circle
                    cx="100"
                    cy="100"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className={`transition-all duration-300 ${
                      timerState.mode === 'focus' ? 'text-emerald-700' : 'text-indigo-600'
                    }`}
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {MODE_LABELS[timerState.mode]}
                  </span>
                  <span
                    id="pomodoro-clock-display"
                    className="text-4xl sm:text-5xl font-black text-slate-900 font-mono tabular-nums tracking-tight mt-1"
                  >
                    {formatClock(remainingSec)}
                  </span>
                  <span className="text-[11px] font-medium text-emerald-800 truncate max-w-[160px] mt-1">
                    {timerState.taskTitle || timerState.subject || 'Deep Focus Block'}
                  </span>
                </div>
              </div>

              {/* Focus Duration Presets */}
              {timerState.mode === 'focus' && (
                <div className="flex items-center gap-1.5 mt-3">
                  {FOCUS_PRESETS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => handleSetFocusPreset(mins)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold tabular-nums border transition-colors cursor-pointer ${
                        timerState.focusMinutes === mins
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              )}

              {/* Controls */}
              <div className="flex items-center justify-center gap-2.5 mt-5 w-full">
                <button
                  id="btn-pomodoro-start-pause"
                  type="button"
                  onClick={handleStartPause}
                  className="flex-1 max-w-[160px] py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-xs cursor-pointer"
                >
                  {timerState.isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{timerState.isRunning ? 'Pause' : 'Start Focus'}</span>
                </button>

                <button
                  id="btn-pomodoro-reset"
                  type="button"
                  onClick={handleResetTimer}
                  className="py-2.5 px-3 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  title="Reset timer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reset</span>
                </button>

                {timerState.mode === 'focus' && (
                  <button
                    id="btn-pomodoro-complete-log"
                    type="button"
                    onClick={handleFinishEarlyLog}
                    className="py-2.5 px-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 hover:bg-indigo-100 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    title="Log completed focus block now"
                  >
                    <Check className="w-4 h-4" />
                    <span>Log</span>
                  </button>
                )}
              </div>
            </div>

            {/* Active Task Selector */}
            <div className="pt-3 border-t border-slate-200/70">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                Focus Task Linked to Timer
              </label>
              <select
                value={timerState.taskId}
                onChange={(e) => {
                  const chosen = tasks.find((t) => t.id === e.target.value) || null;
                  handleBindTask(chosen);
                }}
                className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              >
                <option value="">General Self Study ({timerState.subject || 'All Subjects'})</option>
                {pendingTodayTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.subject}: {t.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 7-Day Focus Bar Chart */}
          <div className="glass-card rounded-2xl p-5 border border-white/60 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Last 7 Days Discipline</h2>
              <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                {stats.weekly_focus_minutes} mins total
              </span>
            </div>

            <div className="grid grid-cols-7 gap-2 items-end h-28 pt-3">
              {stats.weekly_bars.map((bar) => {
                const heightPct = bar.minutes > 0 ? Math.max(14, Math.round((bar.minutes / maxWeeklyMinutes) * 100)) : 8;
                const isToday = bar.date === todayKey;
                return (
                  <div key={bar.date} className="flex flex-col items-center justify-end h-full gap-1.5">
                    <span className="text-[10px] font-semibold text-slate-500 tabular-nums">
                      {bar.minutes > 0 ? `${bar.minutes}m` : '0'}
                    </span>
                    <div className="w-full flex-1 flex items-end justify-center">
                      <div
                        className={`w-full max-w-[26px] rounded-t-lg transition-all ${
                          bar.minutes > 0
                            ? isToday
                              ? 'bg-emerald-700'
                              : 'bg-emerald-500/75'
                            : 'bg-slate-200/80'
                        }`}
                        style={{ height: `${heightPct}%` }}
                        title={`${bar.label}: ${bar.minutes} mins (${bar.pomodoros} blocks)`}
                      />
                    </div>
                    <span
                      className={`text-[10px] font-semibold ${
                        isToday ? 'text-emerald-800' : 'text-slate-500'
                      }`}
                    >
                      {bar.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Target Exams + Daily Checklist + Recent Logs */}
        <div className="lg:col-span-7 space-y-5">
          {/* Exam Countdowns */}
          <div className="glass-card rounded-2xl p-5 border border-white/60 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Target className="w-4 h-4 text-emerald-700" />
                <span>Upcoming Target Exams</span>
              </h2>
              <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                {exams.length} scheduled
              </span>
            </div>

            {exams.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-600">
                  Add your exam date to unlock automated exam countdowns and smart daily revision plans.
                </p>
                <button
                  type="button"
                  onClick={() => setShowExamForm(true)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  + Add First Exam
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {exams.map((exam) => {
                  const daysLeft = computeDaysUntilExam(exam.exam_date, todayKey);
                  const countdownLabel =
                    daysLeft === 0
                      ? 'Exam Today'
                      : daysLeft > 0
                      ? `${daysLeft}d left`
                      : `${Math.abs(daysLeft)}d ago`;
                  const urgent = daysLeft >= 0 && daysLeft <= 7;

                  return (
                    <div
                      key={exam.id}
                      className={`p-3.5 rounded-xl border bg-white/80 flex items-start justify-between gap-2 ${
                        urgent ? 'border-amber-300' : 'border-slate-200/80'
                      }`}
                    >
                      <div className="min-w-0">
                        <h3 className="text-xs font-bold text-slate-900 truncate">{exam.exam_name}</h3>
                        <p className="text-[11px] text-slate-600 mt-0.5 truncate">
                          {exam.subject} · {exam.exam_date} · Goal {exam.daily_goal_minutes || 100}m/day
                        </p>
                        {exam.notes && (
                          <p className="text-[11px] text-slate-500 mt-1 line-clamp-1">{exam.notes}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md ${
                            daysLeft < 0
                              ? 'bg-slate-100 text-slate-500'
                              : urgent
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-emerald-50 text-emerald-800'
                          }`}
                        >
                          {countdownLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteExam(exam.id)}
                          className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          aria-label={`Remove ${exam.exam_name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Daily Study Checklist */}
          <div className="glass-card rounded-2xl p-5 border border-white/60 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-indigo-700" />
                <span>Daily Study Checklist</span>
              </h2>

              <div className="inline-flex p-0.5 rounded-lg bg-slate-100 border border-slate-200/80 self-start">
                {(['today', 'all', 'completed'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setTaskFilter(tab)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize cursor-pointer ${
                      taskFilter === tab ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                    }`}
                  >
                    {tab === 'today' ? 'Today' : tab === 'all' ? 'All Tasks' : 'Done'}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Add Study Task */}
            <form onSubmit={handleCreateTask} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                id="input-study-task-title"
                type="text"
                required
                placeholder="Add topic to study (e.g., Quadratic Equations Ex 4.2)"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                className="sm:col-span-5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
              <input
                id="input-study-task-subject"
                type="text"
                placeholder="Subject"
                value={taskSubject}
                onChange={(e) => setTaskSubject(e.target.value)}
                className="sm:col-span-2 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
              <input
                type="date"
                value={taskDate}
                onChange={(e) => setTaskDate(e.target.value)}
                className="sm:col-span-2 px-2.5 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-900"
              />
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as 'high' | 'normal')}
                className="sm:col-span-1 px-2 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-800"
                title="Priority"
              >
                <option value="normal">Normal</option>
                <option value="high">High</option>
              </select>
              <button
                id="btn-add-study-task"
                type="submit"
                disabled={savingTask}
                className="sm:col-span-2 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Task</span>
              </button>
            </form>

            {/* Checklist Rows */}
            <div className="space-y-2">
              {filteredTasks.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500 bg-slate-50/70 rounded-xl border border-slate-200/70">
                  No tasks in this view. Click <strong>Smart Auto-Plan Today</strong> or add a topic above.
                </div>
              ) : (
                filteredTasks.map((task) => {
                  const isBound = timerState.taskId === task.id;
                  return (
                    <div
                      key={task.id}
                      className={`p-3 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                        task.completed
                          ? 'bg-slate-50/70 border-slate-200/60 opacity-75'
                          : isBound
                          ? 'bg-emerald-50/70 border-emerald-300'
                          : 'bg-white/90 border-slate-200/80'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => handleToggleTask(task)}
                          className="mt-0.5 text-emerald-700 hover:text-emerald-800 cursor-pointer shrink-0"
                          aria-label={task.completed ? 'Mark task incomplete' : 'Mark task complete'}
                        >
                          {task.completed ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                          ) : (
                            <Circle className="w-4 h-4 text-slate-400" />
                          )}
                        </button>

                        <div className="min-w-0">
                          <p
                            className={`text-xs font-semibold ${
                              task.completed ? 'line-through text-slate-500' : 'text-slate-900'
                            }`}
                          >
                            {task.title}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {task.subject} · {task.planned_date}
                            {task.priority === 'high' ? ' · High Priority' : ''} ·{' '}
                            <span className="tabular-nums">
                              {task.completed_pomodoros}/{task.target_pomodoros} blocks
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!task.completed && (
                          <button
                            type="button"
                            onClick={() => handleBindTask(task)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                              isBound
                                ? 'bg-emerald-700 text-white'
                                : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            }`}
                          >
                            {isBound ? 'Active' : 'Focus'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteTask(task.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          aria-label="Delete task"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Recent Focus Sessions Log */}
          {sessions.length > 0 && (
            <div className="glass-card rounded-2xl p-5 border border-white/60 space-y-3">
              <h2 className="text-sm font-bold text-slate-900">Recent Focus Logs</h2>
              <div className="divide-y divide-slate-200/70">
                {sessions.slice(0, 6).map((s) => (
                  <div key={s.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-800 truncate block">
                        {s.task_title || s.subject || 'Focus Session'}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {s.subject} · {s.date}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-emerald-800 tabular-nums shrink-0">
                      +{s.duration_minutes}m
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
