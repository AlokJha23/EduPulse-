import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { StudyMaterial, Announcement } from '../../types';
import {
  BookOpen,
  FileCheck2,
  HelpCircle,
  CalendarCheck,
  Award,
  Megaphone,
  ArrowRight,
  Sparkles,
  CheckCircle,
  Clock,
  Bookmark,
  Eye,
  Building2,
  ShieldCheck,
  MessagesSquare,
  Camera,
  Trophy,
  Users,
  Timer,
} from 'lucide-react';
import { NotesViewerModal } from '../Common/NotesViewerModal';
import { isSuperAdminUser } from '../../utils/rbac';
import { usePreferences } from '../../context/PreferencesContext';

interface StudentDashboardProps {
  onNavigate: (view: string, detailId?: string) => void;
}

export const StudentDashboard: React.FC<StudentDashboardProps> = ({ onNavigate }) => {
  const { user, student } = useAuth();
  const { t, language } = usePreferences();
  const isSuperAdmin = isSuperAdminUser(user, null, student);
  const [dashData, setDashData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewingMaterial, setViewingMaterial] = useState<StudyMaterial | null>(null);

  const loadData = async (silent = false) => {
    const token = localStorage.getItem('edupulse_token');
    if (!token || token === 'null' || token === 'undefined') {
      if (!silent) setLoading(false);
      return;
    }
    try {
      if (!silent) setLoading(true);
      const data = await api.student.getDashboard();
      setDashData(data);
    } catch (err: any) {
      if (err?.status === 401 || err?.isTransient) return;
      if (silent) {
        console.warn('Background student dashboard refresh skipped:', err?.message || err);
        return;
      }
      console.warn('Failed to load student dashboard:', err?.message || err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const handleFocus = () => {
      if (document.visibilityState === 'visible') loadData(true);
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadData(true);
    }, 15000);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
      window.clearInterval(interval);
    };
  }, []);

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-500 text-sm">
        Loading student learning portal...
      </div>
    );
  }

  const attendancePercent = dashData?.attendance_percentage ?? dashData?.attendance?.percentage ?? 0;
  const pendingAssignmentsList = dashData?.pending_assignments || dashData?.pendingAssignments || [];
  const pendingTasksCount = pendingAssignmentsList.length;
  const upcomingTestsList = dashData?.upcoming_tests || dashData?.upcomingTests || [];
  const upcomingTestsCount = upcomingTestsList.length;
  const materialsList = dashData?.recent_materials || dashData?.recentMaterials || [];
  const materialsCount = materialsList.length;
  const announcementsList = dashData?.recent_announcements || dashData?.announcements || [];

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Welcome Banner */}
      <div className="glass-hero-student rounded-3xl p-6 sm:p-8 text-white relative overflow-hidden">
        <div className="relative z-10 max-w-2xl flex items-start gap-4">
          <img
            src={student?.academy_logo || '/logo.png'}
            alt={student?.academy_name || 'School Logo'}
            referrerPolicy="no-referrer"
            className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-contain bg-white/95 p-1 shadow-lg ring-2 ring-white/30 shrink-0"
          />
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/20 text-emerald-100 text-xs font-medium mb-2.5">
              <Building2 className="w-3.5 h-3.5 text-emerald-200 shrink-0" />
              <span className="font-semibold truncate">{student?.academy_name || 'Academiq Campus'}</span>
              {student?.academy_code && (
                <span className="bg-amber-400 text-emerald-950 font-mono font-bold px-1.5 py-0.5 rounded text-[10px] ml-1 shrink-0">
                  {student.academy_code}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              {t('dash.welcomeBack')}, {student?.name || 'Student'}!
            </h1>
            <p className="text-emerald-100/90 text-xs sm:text-sm mt-1.5 leading-relaxed">
              {student?.academy_name ? `${student.academy_name} • ` : ''}
              {student?.class_name} • Section {student?.section} (Roll #{student?.roll_number}) • Student ID:{' '}
              <span className="font-mono font-bold text-amber-200">{student?.student_id}</span>
            </p>
          </div>
        </div>

        {/* Attendance frosted card on right */}
        <div className="hidden sm:flex absolute right-6 top-1/2 -translate-y-1/2 bg-white/15 backdrop-blur-xl border border-white/25 rounded-2xl p-4 items-center gap-4 shadow-lg">
          <div className="text-right">
            <span className="block text-2xl font-black text-emerald-300 tabular-nums">{attendancePercent}%</span>
            <span className="text-[11px] text-emerald-100">{t('dash.attendanceToday')}</span>
          </div>
          <div className="w-10 h-10 rounded-full bg-emerald-400/20 border border-emerald-300/60 flex items-center justify-center">
            <CalendarCheck className="w-5 h-5 text-emerald-200" />
          </div>
        </div>
      </div>

      {/* Exclusive Owner Admin Quick Launch (Strictly visible ONLY to super admin email) */}
      {isSuperAdmin && (
        <div
          id="student-dashboard-admin-banner"
          className="glass-hero-admin text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0 backdrop-blur-sm">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-white">
                  Admin Control Center
                </h2>
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/30 text-[10px] font-bold text-emerald-200 uppercase">
                  Owner Only
                </span>
              </div>
              <p className="text-xs text-emerald-100/85 mt-0.5">
                Inspect registered schools, teachers, students, active/deactive controls, and chatbot conversations.
              </p>
            </div>
          </div>

          <button
            id="btn-student-dashboard-open-admin-console"
            type="button"
            onClick={() => onNavigate('platform-admin')}
            className="px-4 py-2.5 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Open Admin Control Center</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Compact Spaces Row: Community, Gallery, Badges & Class Members */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate('community')}
          className="glass-card glass-card-hover rounded-2xl p-4 flex items-center justify-between gap-3 text-left border border-white/55 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/12 text-emerald-800 flex items-center justify-center shrink-0">
              <MessagesSquare className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-slate-900 truncate">
                {student?.class_name ? `${student.class_name} · ${t('menu.community')}` : t('menu.community')}
              </h2>
              <p className="text-xs text-slate-600 truncate">
                {language === 'hi' ? 'क्लास नोट्स, फोटो और पीडीएफ' : 'Peer notes, photos & PDFs'}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('gallery')}
          className="glass-card glass-card-hover rounded-2xl p-4 flex items-center justify-between gap-3 text-left border border-white/55 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-rose-500/12 text-rose-800 flex items-center justify-center shrink-0">
              <Camera className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-slate-900 truncate">{t('menu.gallery')}</h2>
              <p className="text-xs text-slate-600 truncate">
                {student?.class_name || 'Class'} &amp; {language === 'hi' ? 'स्कूल एल्बम' : 'school albums'}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('leaderboard')}
          className="glass-card glass-card-hover rounded-2xl p-4 flex items-center justify-between gap-3 text-left border border-white/55 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/12 text-amber-800 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-slate-900 truncate">{t('menu.leaderboard')}</h2>
              <p className="text-xs text-slate-600 truncate">
                {language === 'hi' ? 'क्लास टॉपर और स्कूल बोर्ड' : 'Class toppers & school board'}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('classmates')}
          className="glass-card glass-card-hover rounded-2xl p-4 flex items-center justify-between gap-3 text-left border border-white/55 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/12 text-indigo-800 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-slate-900 truncate">{t('menu.classmates')}</h2>
              <p className="text-xs text-slate-600 truncate">
                {language === 'hi'
                  ? `आपकी ${student?.class_name || 'कक्षा'} के सभी सदस्य`
                  : `All ${student?.class_name || 'class'} classmates`}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" />
        </button>
      </div>

      {/* Personal Study Planner & Pomodoro Timer Quick Launch */}
      <button
        id="student-dashboard-study-planner-card"
        type="button"
        onClick={() => onNavigate('study-planner')}
        className="w-full glass-card glass-card-hover rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left border border-emerald-200/80 cursor-pointer"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
            <Timer className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold text-slate-900">
              {language === 'hi'
                ? 'पर्सनल स्टडी प्लानर और 25-मिनट फोकस टाइमर'
                : 'Personal Study Planner & 25-Min Focus Timer'}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {language === 'hi'
                ? 'परीक्षा की तारीख के हिसाब से दैनिक चेकलिस्ट बनाएं और पोमोडोरो टाइमर के साथ रोज़ पढ़ाई की स्ट्रीक बढ़ाएं।'
                : 'Track exam countdowns, auto-plan your daily checklist, and protect your study streak with Pomodoro blocks.'}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 shrink-0">
          <span>{t('dash.openPlanner')}</span>
          <ArrowRight className="w-4 h-4" />
        </span>
      </button>

      {/* 4 Primary Quick Action / Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Study Notes */}
        <div
          onClick={() => onNavigate('notes')}
          className="glass-card glass-card-hover p-5 rounded-2xl cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-600 mb-2">
            <span className="text-xs font-semibold">Study Notes</span>
            <BookOpen className="w-4 h-4 text-blue-500 group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
            {materialsCount} Available
          </div>
          <div className="text-[11px] text-emerald-700 font-medium mt-1 flex items-center gap-1">
            <span>Explore library</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </div>

        {/* Pending Homework */}
        <div
          onClick={() => onNavigate('assignments')}
          className="glass-card glass-card-hover p-5 rounded-2xl cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-600 mb-2">
            <span className="text-xs font-semibold">Pending Tasks</span>
            <FileCheck2 className="w-4 h-4 text-amber-500 group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-2xl font-extrabold text-amber-600 tabular-nums">
            {pendingTasksCount} To Submit
          </div>
          <div className="text-[11px] text-amber-700 font-medium mt-1 flex items-center gap-1">
            <span>Submit homework</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </div>

        {/* Online Tests */}
        <div
          onClick={() => onNavigate('tests')}
          className="glass-card glass-card-hover p-5 rounded-2xl cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-600 mb-2">
            <span className="text-xs font-semibold">Online Tests</span>
            <HelpCircle className="w-4 h-4 text-purple-500 group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-2xl font-extrabold text-purple-600 tabular-nums">
            {upcomingTestsCount} Tests
          </div>
          <div className="text-[11px] text-purple-700 font-medium mt-1 flex items-center gap-1">
            <span>Take assessment</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </div>

        {/* Attendance Summary */}
        <div
          onClick={() => onNavigate('attendance')}
          className="glass-card glass-card-hover p-5 rounded-2xl cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-600 mb-2">
            <span className="text-xs font-semibold">Attendance</span>
            <CalendarCheck className="w-4 h-4 text-emerald-500 group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-600 tabular-nums">
            {attendancePercent}%
          </div>
          <div className="text-[11px] text-emerald-700 font-medium mt-1 flex items-center gap-1">
            <span>View attendance log</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </div>
      </div>

      {/* Two Column Layout: Homework & Announcements */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left: Pending Homework & Recent Notes */}
        <div className="lg:col-span-7 space-y-6">
          {/* Pending Tasks */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Assigned Homework & Tasks</h3>
                <p className="text-xs text-slate-500">Tasks assigned by your teacher</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('assignments')}
                className="text-xs font-semibold text-emerald-600 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
              >
                <span>View all</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {pendingAssignmentsList.length > 0 ? (
              <div className="space-y-2.5">
                {pendingAssignmentsList.map((a: any) => (
                  <div
                    key={a.id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3 hover:border-emerald-300 transition-colors"
                  >
                    <div>
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 uppercase">
                          {a.subject}
                        </span>
                        <span className="text-[11px] text-slate-500">Due: {new Date(a.due_date).toLocaleDateString()}</span>
                      </div>
                      <h4 className="text-xs font-bold text-slate-900">{a.title}</h4>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigate('assignments', a.id)}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Submit
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 text-center text-xs text-slate-400">
                🎉 All caught up! No pending homework tasks.
              </div>
            )}
          </div>

          {/* Recent Notes Library Preview */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Recent Study Notes & Guides</h3>
                <p className="text-xs text-slate-500">Access reading materials and formulas</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('notes')}
                className="text-xs font-semibold text-emerald-600 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
              >
                <span>Browse Notes</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              {materialsList.length > 0 ? (
                materialsList.slice(0, 2).map((m: StudyMaterial) => (
                  <div
                    key={m.id}
                    onClick={() => setViewingMaterial(m)}
                    className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-blue-300 hover:bg-blue-50/30 transition-all cursor-pointer flex flex-col justify-between"
                  >
                    <div>
                      <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded uppercase">
                        {m.subject}
                      </span>
                      <h4 className="text-xs font-bold text-slate-900 mt-1 line-clamp-1">{m.title}</h4>
                      <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{m.description}</p>
                    </div>
                    <div className="mt-3 text-[11px] text-blue-600 font-semibold flex items-center gap-1">
                      <Eye className="w-3.5 h-3.5" />
                      <span>Read notes</span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="col-span-full py-4 text-center text-xs text-slate-400">
                  No notes available yet.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Announcements & Notice Board */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-rose-500" />
                <span>Notice Board</span>
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('announcements')}
                className="text-xs font-semibold text-emerald-600 hover:text-emerald-800 cursor-pointer"
              >
                All Notices
              </button>
            </div>

            {announcementsList.length > 0 ? (
              <div className="space-y-3">
                {announcementsList.map((ann: Announcement) => (
                  <div
                    key={ann.id}
                    className={`p-3.5 rounded-xl border text-xs ${
                      ann.priority === 'urgent'
                        ? 'border-red-200 bg-red-50/30'
                        : ann.priority === 'important'
                        ? 'border-amber-200 bg-amber-50/30'
                        : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-slate-900">{ann.title}</span>
                      <span
                        className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase ${
                          ann.priority === 'urgent'
                            ? 'bg-red-100 text-red-800'
                            : ann.priority === 'important'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {ann.priority}
                      </span>
                    </div>
                    <p className="text-slate-600 text-[11px] leading-relaxed line-clamp-3">
                      {ann.message}
                    </p>
                    <span className="text-[10px] text-slate-400 block mt-2">
                      {new Date(ann.created_at).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center py-4">No active notices.</p>
            )}
          </div>
        </div>
      </div>

      {/* Reader modal */}
      {viewingMaterial && (
        <NotesViewerModal
          material={viewingMaterial}
          onClose={() => setViewingMaterial(null)}
          isStudent
        />
      )}
    </div>
  );
};
