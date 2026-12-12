import React, { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { BadgeCategory, StudentBadgeAward, StudentLeaderboardEntry } from '../../types';
import {
  Award,
  CalendarCheck,
  CheckCircle2,
  Crown,
  Flame,
  History,
  Plus,
  RefreshCw,
  School,
  Star,
  Target,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';

interface StreaksBadgesHubProps {
  mode: 'teacher' | 'student';
}

interface PresetOption {
  key: BadgeCategory;
  title: string;
  icon: NonNullable<StudentBadgeAward['badge_icon']>;
  defaultReason: string;
  singleton?: boolean;
}

const DEFAULT_PRESETS: PresetOption[] = [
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

function BadgeIconGlyph({
  icon,
  className = 'w-4 h-4',
}: {
  icon?: StudentBadgeAward['badge_icon'] | BadgeCategory;
  className?: string;
}) {
  switch (icon) {
    case 'crown':
    case 'class_topper':
      return <Crown className={className} />;
    case 'calendar':
    case 'attendance_90':
      return <CalendarCheck className={className} />;
    case 'check':
    case 'timely_homework':
      return <CheckCircle2 className={className} />;
    case 'target':
    case 'test_accuracy':
      return <Target className={className} />;
    case 'flame':
    case 'daily_streak':
      return <Flame className={className} />;
    case 'trophy':
      return <Trophy className={className} />;
    default:
      return <Star className={className} />;
  }
}

function StudentAvatar({ name, photo }: { name: string; photo?: string }) {
  const [imgErr, setImgErr] = useState(false);
  const initials = (name || 'S')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  if (photo && !imgErr) {
    return (
      <img
        src={photo}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgErr(true)}
        className="w-10 h-10 rounded-xl object-cover border border-white/60 shrink-0 bg-white/80"
      />
    );
  }
  return (
    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-900/15 to-emerald-900/15 border border-white/50 text-slate-800 font-bold text-xs flex items-center justify-center shrink-0">
      {initials || 'ST'}
    </div>
  );
}

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const StreaksBadgesHub: React.FC<StreaksBadgesHubProps> = ({ mode }) => {
  const isTeacher = mode === 'teacher';

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [savingBadge, setSavingBadge] = useState(false);
  const [selectedClass, setSelectedClass] = useState<string>('');
  const [data, setData] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [scopeFocus, setScopeFocus] = useState<'both' | 'class' | 'school'>('both');

  // Teacher Award Modal state
  const [showAwardModal, setShowAwardModal] = useState(false);
  const [awardStudentId, setAwardStudentId] = useState('');
  const [awardBadgeKey, setAwardBadgeKey] = useState<BadgeCategory>('class_topper');
  const [awardTitle, setAwardTitle] = useState('Class Topper');
  const [awardReason, setAwardReason] = useState(DEFAULT_PRESETS[0].defaultReason);
  const [awardMetric, setAwardMetric] = useState('');
  const [replacePrevious, setReplacePrevious] = useState(true);

  const loadData = async (cls?: string) => {
    setErrorMsg(null);
    try {
      setLoading(true);
      const res = isTeacher
        ? await api.teacher.getLeaderboard(cls)
        : await api.student.getLeaderboard();
      setData(res);
      if (isTeacher && res?.selected_class) {
        setSelectedClass(res.selected_class);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load leaderboard and badges.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [mode]);

  const showToast = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(null), 3500);
  };

  const handleClassSwitch = (cls: string) => {
    setSelectedClass(cls);
    loadData(cls);
  };

  const handleSyncMilestones = async () => {
    if (!isTeacher) return;
    setSyncing(true);
    setErrorMsg(null);
    try {
      const targetClass = selectedClass || data?.selected_class;
      const res = await api.teacher.syncClassBadges(targetClass);
      await loadData(targetClass);
      showToast(
        res?.newly_awarded_count > 0
          ? `Awarded ${res.newly_awarded_count} milestone badge(s) for ${targetClass}.`
          : `Milestones checked for ${targetClass}. All eligible students are up to date.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not sync class milestones.');
    } finally {
      setSyncing(false);
    }
  };

  const openAwardModalFor = (presetStudentId?: string, presetKey?: BadgeCategory) => {
    if (!isTeacher) return;
    const key = presetKey || 'class_topper';
    const preset = DEFAULT_PRESETS.find((p) => p.key === key) || DEFAULT_PRESETS[0];
    const classEntries: StudentLeaderboardEntry[] = data?.class_leaderboard || [];
    setAwardStudentId(presetStudentId || classEntries[0]?.student_id || '');
    setAwardBadgeKey(key);
    setAwardTitle(preset.title);
    setAwardReason(preset.defaultReason);
    setAwardMetric('');
    setReplacePrevious(Boolean(preset.singleton));
    setShowAwardModal(true);
  };

  const handlePresetChange = (key: BadgeCategory) => {
    setAwardBadgeKey(key);
    const preset = DEFAULT_PRESETS.find((p) => p.key === key);
    if (preset) {
      setAwardTitle(preset.title);
      setAwardReason(preset.defaultReason);
      setReplacePrevious(Boolean(preset.singleton));
    }
  };

  const handleAwardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isTeacher) return;
    if (!awardStudentId || !awardTitle.trim() || !awardReason.trim()) {
      setErrorMsg('Please choose a student, badge title, and reason.');
      return;
    }
    setSavingBadge(true);
    setErrorMsg(null);
    try {
      const targetClass = selectedClass || data?.selected_class;
      await api.teacher.awardBadge({
        student_id: awardStudentId,
        class_name: targetClass,
        badge_key: awardBadgeKey,
        badge_title: awardTitle.trim(),
        reason: awardReason.trim(),
        metric_value: awardMetric.trim() || undefined,
        replace_previous: replacePrevious,
      });
      setShowAwardModal(false);
      await loadData(targetClass);
      showToast('Class badge updated successfully.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to award badge.');
    } finally {
      setSavingBadge(false);
    }
  };

  const handleArchiveBadge = async (badgeId: string) => {
    if (!isTeacher) return;
    try {
      await api.teacher.revokeBadge(badgeId, false);
      await loadData(selectedClass || data?.selected_class);
      showToast('Badge moved to holder history.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to archive badge.');
    }
  };

  if (loading && !data) {
    return (
      <div className="glass-card rounded-2xl p-8 text-center text-sm text-slate-600">
        Loading streaks, badges, and class leaderboard...
      </div>
    );
  }

  const activeClass = isTeacher
    ? data?.selected_class || selectedClass || 'Class 10'
    : data?.detected_class || 'Your Class';
  const availableClasses: string[] = Array.isArray(data?.classes) ? data.classes : [];
  const classLeaderboard: StudentLeaderboardEntry[] = Array.isArray(data?.class_leaderboard)
    ? data.class_leaderboard
    : [];
  const classBadgeHolders: StudentBadgeAward[] = Array.isArray(data?.class_badge_holders)
    ? data.class_badge_holders
    : [];
  const classBadgeHistory: StudentBadgeAward[] = Array.isArray(data?.class_badge_history)
    ? data.class_badge_history
    : [];
  const schoolLeaderboard: StudentLeaderboardEntry[] = Array.isArray(data?.school_leaderboard)
    ? data.school_leaderboard
    : [];
  const schoolBadgeHolders: StudentBadgeAward[] = Array.isArray(data?.school_badge_holders)
    ? data.school_badge_holders
    : [];
  const currentStudentId: string = data?.current_student_id || '';

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Header Toolbar */}
      <div className="glass-card rounded-2xl p-5 border border-white/55 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Streaks, Badges &amp; Leaderboard
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            {data?.academy_name || 'Academiq Campus'} · Class-first achievements for 90%+ attendance, timely homework, test accuracy &amp; toppers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick View Jump */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white/55 border border-white/60">
            {[
              { id: 'both', label: 'Class + School' },
              { id: 'class', label: 'Class Wise' },
              { id: 'school', label: 'Whole School' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScopeFocus(tab.id as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  scopeFocus === tab.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {isTeacher && (
            <>
              <select
                value={activeClass}
                onChange={(e) => handleClassSwitch(e.target.value)}
                aria-label="Select class"
                className="px-3 py-2 rounded-xl bg-white/80 border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {(availableClasses.length > 0 ? availableClasses : [activeClass]).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleSyncMilestones}
                disabled={syncing}
                className="px-3.5 py-2 rounded-xl bg-white/80 hover:bg-white border border-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>Sync Auto Milestones</span>
              </button>

              <button
                type="button"
                onClick={() => openAwardModalFor()}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Award Class Badge</span>
              </button>
            </>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl px-4 py-3 bg-emerald-50/90 border border-emerald-200 text-emerald-900 text-xs font-semibold">
          {statusMsg}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl px-4 py-3 bg-rose-50/90 border border-rose-200 text-rose-900 text-xs font-semibold">
          {errorMsg}
        </div>
      )}

      {/* =================================================================== */}
      {/* SECTION 1 (FIRST): CLASS-WISE LEADERBOARD, BADGE HOLDERS & HISTORY  */}
      {/* =================================================================== */}
      {scopeFocus !== 'school' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-600" />
                <span>{activeClass} — Class Leaderboard &amp; Badges</span>
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {isTeacher
                  ? `Exclusive Teacher controls for ${activeClass} · Only students in ${activeClass} see this class board`
                  : `Visible strictly to ${activeClass} classmates · Chosen & verified by your class teachers`}
              </p>
            </div>
          </div>

          {/* Class Badge Holders ("Kisike Pass Kaunsa Badge Hai Aur Kis Liye") */}
          <div className="glass-card rounded-2xl p-5 border border-white/55 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Current {activeClass} Badge Holders
                </h3>
                <p className="text-xs text-slate-600">
                  Shows who currently holds each badge and the exact achievement reason
                </p>
              </div>
              {isTeacher && (
                <button
                  type="button"
                  onClick={() => openAwardModalFor(undefined, 'class_topper')}
                  className="text-xs font-semibold text-indigo-700 hover:text-indigo-900 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Crown className="w-3.5 h-3.5" />
                  <span>Select / Change Topper</span>
                </button>
              )}
            </div>

            {classBadgeHolders.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                {isTeacher
                  ? `No badges awarded in ${activeClass} yet. Click "Sync Auto Milestones" to reward qualifying students (90%+ attendance, timely homework, test accuracy, and topper) or "Award Class Badge".`
                  : `No badges awarded in ${activeClass} yet. Maintain 90%+ attendance, submit homework on time, and score high in tests!`}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {classBadgeHolders.map((award) => (
                  <div
                    key={award.id}
                    className="rounded-xl p-4 bg-white/65 border border-slate-200/70 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <StudentAvatar name={award.student_name} photo={award.student_photo} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800">
                            <BadgeIconGlyph icon={award.badge_icon || award.badge_key} className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{award.badge_title}</span>
                          </div>
                          <div className="text-sm font-extrabold text-slate-900 truncate mt-0.5">
                            {award.student_name}
                          </div>
                        </div>
                      </div>
                      {award.metric_value && (
                        <span className="text-xs font-bold text-emerald-800 tabular-nums shrink-0">
                          {award.metric_value}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-700 leading-relaxed">
                      <span className="font-semibold text-slate-900">Why: </span>
                      {award.reason}
                    </p>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/60 text-[11px] text-slate-500">
                      <span className="truncate">
                        By {award.awarded_by_name} · {formatShortDate(award.awarded_at)}
                      </span>
                      {isTeacher && (
                        <button
                          type="button"
                          onClick={() => handleArchiveBadge(award.id)}
                          title="Move to Previous Holders History"
                          className="text-rose-600 hover:text-rose-800 font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Retire</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Class Badge Holder History ("Pahle Kon Tha") */}
          <div className="glass-card rounded-2xl p-5 border border-white/55 space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <History className="w-4 h-4 text-slate-700" />
                  <span>{activeClass} Badge History (Previous Holders)</span>
                </h3>
                <p className="text-xs text-slate-600">
                  Archive showing who previously held Topper and achievement badges before updates
                </p>
              </div>
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                {classBadgeHistory.length} past record(s)
              </span>
            </div>

            {classBadgeHistory.length === 0 ? (
              <div className="py-4 text-xs text-slate-500 text-center">
                No previous holder changes recorded in {activeClass} yet. Whenever Topper or a badge changes hands, the previous holder is preserved here.
              </div>
            ) : (
              <div className="divide-y divide-slate-200/70">
                {classBadgeHistory.map((hist) => (
                  <div
                    key={hist.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <StudentAvatar name={hist.student_name} photo={hist.student_photo} />
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">
                          {hist.badge_title} · Held by {hist.student_name}
                        </div>
                        <div className="text-slate-600 mt-0.5">
                          Why: {hist.reason}
                        </div>
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-500 sm:text-right shrink-0">
                      <div>
                        Held {formatShortDate(hist.awarded_at)}
                        {hist.replaced_at ? ` – ${formatShortDate(hist.replaced_at)}` : ''}
                      </div>
                      {hist.replaced_by_student_name && (
                        <div className="font-semibold text-slate-700">
                          Next: {hist.replaced_by_student_name}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Class Streaks & Leaderboard Table */}
          <div className="glass-card rounded-2xl border border-white/55 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200/70 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  {activeClass} Streaks &amp; Performance Standings
                </h3>
                <p className="text-xs text-slate-600">
                  Automatic criteria: 90%+ Attendance · 80%+ Timely Homework · 85%+ Test Accuracy · 5d+ Streak
                </p>
              </div>
              <span className="text-xs font-semibold text-slate-600 tabular-nums">
                {classLeaderboard.length} student(s)
              </span>
            </div>

            {classLeaderboard.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No active students found in {activeClass}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200/80 text-[11px] font-bold text-slate-500 bg-white/40">
                      <th className="py-3 px-4">Rank</th>
                      <th className="py-3 px-4">Student</th>
                      <th className="py-3 px-3 text-right">Streak</th>
                      <th className="py-3 px-3 text-right">Attendance</th>
                      <th className="py-3 px-3 text-right">Timely HW</th>
                      <th className="py-3 px-3 text-right">Test Acc</th>
                      <th className="py-3 px-3 text-right">Score</th>
                      <th className="py-3 px-4">Active Badges</th>
                      {isTeacher && <th className="py-3 px-4 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60">
                    {classLeaderboard.map((row) => {
                      const isMe = !isTeacher && row.student_id === currentStudentId;
                      return (
                        <tr
                          key={row.student_id}
                          className={isMe ? 'bg-emerald-500/10' : 'hover:bg-white/45 transition-colors'}
                        >
                          <td className="py-3 px-4 font-extrabold tabular-nums text-slate-900">
                            {row.rank === 1 ? (
                              <span className="inline-flex items-center gap-1 text-amber-700">
                                <Crown className="w-3.5 h-3.5" /> #{row.rank}
                              </span>
                            ) : (
                              `#${row.rank}`
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <StudentAvatar name={row.name} photo={row.profile_photo} />
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 truncate">
                                  {row.name}
                                  {isMe ? ' (You)' : ''}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  Sec {row.section}
                                  {row.batch_name ? ` · ${row.batch_name}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-bold tabular-nums text-amber-700 whitespace-nowrap">
                            {row.streak_days > 0 ? `${row.streak_days}d` : '0d'}
                          </td>
                          <td className="py-3 px-3 text-right font-semibold tabular-nums text-slate-800">
                            {row.attendance_pct}%
                          </td>
                          <td className="py-3 px-3 text-right font-semibold tabular-nums text-slate-800">
                            {row.timely_homework_pct}%
                          </td>
                          <td className="py-3 px-3 text-right font-semibold tabular-nums text-slate-800">
                            {row.test_accuracy_pct}%
                          </td>
                          <td className="py-3 px-3 text-right font-extrabold tabular-nums text-slate-950">
                            {row.points}
                          </td>
                          <td className="py-3 px-4">
                            {row.badges.length > 0 ? (
                              <div className="space-y-0.5">
                                {row.badges.map((b) => (
                                  <div
                                    key={b.id}
                                    title={b.reason}
                                    className="flex items-center gap-1 text-[11px] font-semibold text-indigo-900"
                                  >
                                    <BadgeIconGlyph icon={b.badge_icon || b.badge_key} className="w-3 h-3 shrink-0" />
                                    <span className="truncate max-w-[160px]">{b.badge_title}</span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                {isTeacher && row.eligible_milestones.length > 0
                                  ? `Eligible (${row.eligible_milestones.length})`
                                  : '—'}
                              </span>
                            )}
                          </td>
                          {isTeacher && (
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  openAwardModalFor(
                                    row.student_id,
                                    row.eligible_milestones[0] || 'class_topper'
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-50 border border-slate-200 text-[11px] font-semibold text-indigo-700 cursor-pointer"
                              >
                                Award Badge
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* =================================================================== */}
      {/* SECTION 2 (SECOND): SCHOOL-WIDE LEADERBOARD & HALL OF FAME          */}
      {/* =================================================================== */}
      {scopeFocus !== 'class' && (
        <section className="space-y-4 pt-2">
          <div className="px-1">
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <School className="w-5 h-5 text-emerald-700" />
              <span>Whole School Leaderboard &amp; Badge Winners</span>
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Open across all classes in {data?.academy_name || 'your school'} · Student name, class &amp; batch, and why they earned their badge
            </p>
          </div>

          {/* School-Wide Badge Winners (Student Name, Class/Batch, Reason) */}
          <div className="glass-card rounded-2xl p-5 border border-white/55 space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-rose-700" />
              <span>School Badge Wall ({schoolBadgeHolders.length})</span>
            </h3>

            {schoolBadgeHolders.length === 0 ? (
              <div className="py-4 text-xs text-slate-500 text-center">
                No school-wide badges awarded yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {schoolBadgeHolders.map((award) => (
                  <div
                    key={award.id}
                    className="rounded-xl p-3.5 bg-white/60 border border-slate-200/70 space-y-2"
                  >
                    <div className="flex items-center gap-3">
                      <StudentAvatar name={award.student_name} photo={award.student_photo} />
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-slate-900 truncate">
                          {award.student_name}
                        </div>
                        <div className="text-[11px] font-semibold text-slate-600 truncate">
                          {award.class_name}
                          {award.batch_name ? ` · ${award.batch_name}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                      <BadgeIconGlyph icon={award.badge_icon || award.badge_key} className="w-3.5 h-3.5 shrink-0" />
                      <span>{award.badge_title}</span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      <span className="font-semibold text-slate-900">Why: </span>
                      {award.reason}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* School-Wide Top Standings Table */}
          <div className="glass-card rounded-2xl border border-white/55 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200/70 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-700" />
                <span>All-School Top Performers</span>
              </h3>
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                Top {Math.min(25, schoolLeaderboard.length)} of {schoolLeaderboard.length}
              </span>
            </div>

            {schoolLeaderboard.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No active students across school yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200/80 text-[11px] font-bold text-slate-500 bg-white/40">
                      <th className="py-3 px-4">Rank</th>
                      <th className="py-3 px-4">Student</th>
                      <th className="py-3 px-3">Class &amp; Batch</th>
                      <th className="py-3 px-3 text-right">Streak</th>
                      <th className="py-3 px-3 text-right">Attendance</th>
                      <th className="py-3 px-3 text-right">Test Acc</th>
                      <th className="py-3 px-3 text-right">Score</th>
                      <th className="py-3 px-4">Badges Earned</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60">
                    {schoolLeaderboard.slice(0, 25).map((row) => {
                      const isMe = !isTeacher && row.student_id === currentStudentId;
                      return (
                        <tr
                          key={row.student_id}
                          className={isMe ? 'bg-emerald-500/10' : 'hover:bg-white/45 transition-colors'}
                        >
                          <td className="py-3 px-4 font-extrabold tabular-nums text-slate-900">
                            #{row.rank}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <StudentAvatar name={row.name} photo={row.profile_photo} />
                              <span className="font-bold text-slate-900">
                                {row.name}
                                {isMe ? ' (You)' : ''}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-700 font-medium whitespace-nowrap">
                            {row.class_name}
                            {row.batch_name ? ` · ${row.batch_name}` : ''}
                          </td>
                          <td className="py-3 px-3 text-right font-bold tabular-nums text-amber-700">
                            {row.streak_days}d
                          </td>
                          <td className="py-3 px-3 text-right font-semibold tabular-nums text-slate-800">
                            {row.attendance_pct}%
                          </td>
                          <td className="py-3 px-3 text-right font-semibold tabular-nums text-slate-800">
                            {row.test_accuracy_pct}%
                          </td>
                          <td className="py-3 px-3 text-right font-extrabold tabular-nums text-slate-950">
                            {row.points}
                          </td>
                          <td className="py-3 px-4">
                            {row.badges.length > 0 ? (
                              <span className="text-[11px] font-semibold text-indigo-900">
                                {row.badges.map((b) => b.badge_title).join(' · ')}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Teacher-Exclusive Class Badge Award Modal */}
      {isTeacher && showAwardModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card rounded-2xl w-full max-w-lg p-5 sm:p-6 border border-white/60 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200/70 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Award Class Badge — {activeClass}
                </h3>
                <p className="text-xs text-slate-600">
                  Teachers choose recipients class-wise and record why they earned it
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAwardModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAwardSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Student in {activeClass}</label>
                <select
                  value={awardStudentId}
                  onChange={(e) => setAwardStudentId(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 font-medium"
                >
                  {classLeaderboard.length === 0 && <option value="">No students in class</option>}
                  {classLeaderboard.map((s) => (
                    <option key={s.student_id} value={s.student_id}>
                      #{s.rank} {s.name} ({s.attendance_pct}% Att · {s.test_accuracy_pct}% Test)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Badge Type</label>
                  <select
                    value={awardBadgeKey}
                    onChange={(e) => handlePresetChange(e.target.value as BadgeCategory)}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 font-medium"
                  >
                    {DEFAULT_PRESETS.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Badge Display Title</label>
                  <input
                    type="text"
                    value={awardTitle}
                    onChange={(e) => setAwardTitle(e.target.value)}
                    required
                    placeholder="e.g. Class Topper"
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Reason (Shown publicly with Student Name)
                </label>
                <textarea
                  rows={2}
                  value={awardReason}
                  onChange={(e) => setAwardReason(e.target.value)}
                  required
                  placeholder="Why was this badge awarded?"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Metric Label (Optional)</label>
                  <input
                    type="text"
                    value={awardMetric}
                    onChange={(e) => setAwardMetric(e.target.value)}
                    placeholder="e.g. 96% or Rank #1"
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900"
                  />
                </div>

                <label className="flex items-start gap-2 pt-4 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={replacePrevious}
                    onChange={(e) => setReplacePrevious(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span>
                    Replace previous holder &amp; keep them in "Previous Holders" history
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/70">
                <button
                  type="button"
                  onClick={() => setShowAwardModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBadge || !awardStudentId}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingBadge ? 'Saving...' : 'Award Class Badge'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
