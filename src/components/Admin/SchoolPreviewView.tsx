import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  Building2,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  FileCheck2,
  GraduationCap,
  HelpCircle,
  Layers,
  Lock,
  Megaphone,
  MessageCircleQuestion,
  Search,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react';
import { SCHOOL_FEATURES_CATALOG, SchoolFeatureKey } from '../../utils/featureFlags';

type PreviewTab = 'overview' | 'people' | 'attendance' | 'academics' | 'notices';

interface SchoolPreviewViewProps {
  data: any;
  loading?: boolean;
  onExit: () => void;
}

function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString([], {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export const SchoolPreviewView: React.FC<SchoolPreviewViewProps> = ({
  data,
  loading,
  onExit,
}) => {
  const [tab, setTab] = useState<PreviewTab>('overview');
  const [peopleSearch, setPeopleSearch] = useState('');

  const school = data?.school || {};
  const kpis = data?.kpis || {};
  const enabledFeatures: SchoolFeatureKey[] = Array.isArray(school.enabled_features)
    ? school.enabled_features
    : [];

  const filteredStudents = useMemo(() => {
    const q = peopleSearch.trim().toLowerCase();
    const list = Array.isArray(data?.students) ? data.students : [];
    if (!q) return list;
    return list.filter(
      (s: any) =>
        (s.name || '').toLowerCase().includes(q) ||
        (s.student_id || '').toLowerCase().includes(q) ||
        (s.class_name || '').toLowerCase().includes(q) ||
        (s.roll_number || '').toLowerCase().includes(q)
    );
  }, [data?.students, peopleSearch]);

  const filteredTeachers = useMemo(() => {
    const q = peopleSearch.trim().toLowerCase();
    const list = Array.isArray(data?.teachers) ? data.teachers : [];
    if (!q) return list;
    return list.filter(
      (t: any) =>
        (t.name || '').toLowerCase().includes(q) ||
        (t.teacher_id || '').toLowerCase().includes(q) ||
        (t.email || '').toLowerCase().includes(q) ||
        (t.subject || '').toLowerCase().includes(q)
    );
  }, [data?.teachers, peopleSearch]);

  if (loading || !data) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
        <Eye className="w-8 h-8 text-indigo-600 mx-auto animate-pulse" />
        <p className="text-sm font-semibold text-slate-700">
          Loading Read-Only School Preview...
        </p>
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Admin Console
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      {/* Strict Read-Only Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-white px-5 py-3.5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-extrabold uppercase tracking-wider">
                Preview School View (Read-Only Support Mode)
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/20">
                No Edits Allowed
              </span>
            </div>
            <p className="text-xs text-amber-50 mt-0.5">
              Viewing live workspace snapshot for <strong>{school.academy_name}</strong> without altering any records or signing out of Admin.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-xs shrink-0 self-start sm:self-auto"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Exit Preview
        </button>
      </div>

      {/* School Workspace Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src={school.academy_logo || '/logo.png'}
              alt={school.academy_name}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-2xl object-contain bg-slate-50 border border-slate-200 p-1 shrink-0"
            />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-extrabold text-slate-900">
                  {school.academy_name}
                </h2>
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {school.academy_code || 'N/A'}
                </span>
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                    school.is_active
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {school.is_active ? 'School Active' : 'School Deactivated'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Head: <strong>{school.owner_name}</strong> ({school.owner_email})
                {school.school_profile?.city_state ? ` • ${school.school_profile.city_state}` : ''}
                {school.school_profile?.board ? ` • ${school.school_profile.board}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SCHOOL_FEATURES_CATALOG.map((feat) => {
              const active = enabledFeatures.includes(feat.key);
              return (
                <span
                  key={feat.key}
                  className={`text-[10px] font-semibold px-2.5 py-1 rounded-lg border ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                      : 'bg-slate-50 text-slate-400 border-slate-200 line-through'
                  }`}
                >
                  {feat.shortLabel}
                </span>
              );
            })}
          </div>
        </div>

        {/* School Dashboard KPI Snapshot */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 pt-3 border-t border-slate-100">
          {[
            {
              label: 'Faculty',
              value: `${kpis.active_teachers ?? 0}/${kpis.total_teachers ?? 0}`,
              icon: UserCheck,
              color: 'text-indigo-600',
            },
            {
              label: 'Students',
              value: `${kpis.active_students ?? 0}/${kpis.total_students ?? 0}`,
              icon: GraduationCap,
              color: 'text-emerald-600',
            },
            {
              label: 'Classes',
              value: kpis.total_classes ?? 0,
              icon: Layers,
              color: 'text-violet-600',
            },
            {
              label: 'Attendance Avg',
              value: `${kpis.overall_attendance_pct ?? 0}%`,
              icon: CalendarCheck,
              color: 'text-sky-600',
            },
            {
              label: 'CBT Tests / Avg',
              value: `${kpis.published_tests ?? 0}/${kpis.total_tests ?? 0} (${kpis.avg_test_percentage ?? 0}%)`,
              icon: HelpCircle,
              color: 'text-amber-600',
            },
            {
              label: 'Open Doubts',
              value: kpis.open_doubts ?? 0,
              icon: MessageCircleQuestion,
              color: 'text-rose-600',
            },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>{stat.label}</span>
                  <Icon className={`w-3.5 h-3.5 ${stat.color}`} />
                </div>
                <div className="text-sm font-extrabold text-slate-900 mt-1">{stat.value}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Preview Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'overview', label: 'Overview & Classes', icon: Building2 },
          {
            id: 'people',
            label: `Faculty & Students (${(data.teachers?.length || 0) + (data.students?.length || 0)})`,
            icon: Users,
          },
          { id: 'attendance', label: 'Attendance & Marks', icon: CalendarCheck },
          {
            id: 'academics',
            label: `Notes, Assignments & Tests (${
              (data.materials?.length || 0) +
              (data.assignments?.length || 0) +
              (data.tests?.length || 0)
            })`,
            icon: BookOpen,
          },
          {
            id: 'notices',
            label: `Doubts, Notices & Leaves (${
              (data.doubts?.length || 0) +
              (data.announcements?.length || 0) +
              (data.leave_requests?.length || 0)
            })`,
            icon: Megaphone,
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as PreviewTab)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#22194D] text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB: OVERVIEW & CLASSES */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-600" />
              <span>Classrooms & Student Distribution ({data.classes?.length || 0})</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto">
              {(data.classes || []).length === 0 ? (
                <p className="text-xs text-slate-400 col-span-2 py-4">
                  No classes created by this school yet.
                </p>
              ) : (
                (data.classes || []).map((c: any) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {c.name} {c.section ? `- ${c.section}` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {c.subject || 'General'} {c.batch ? `• ${c.batch}` : ''}
                      </div>
                    </div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-indigo-700 shrink-0">
                      {c.enrolled_count ?? 0} students
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-emerald-600" />
              <span>Support Diagnostics Summary</span>
            </h3>

            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <span className="text-slate-600">Today&apos;s Attendance Marked</span>
                <span className="font-bold text-slate-900">
                  {kpis.attendance_today?.present || 0} P / {kpis.attendance_today?.absent || 0} A /{' '}
                  {kpis.attendance_today?.late || 0} L
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <span className="text-slate-600">Study Notes / Assignments</span>
                <span className="font-bold text-slate-900">
                  {kpis.total_materials || 0} notes • {kpis.total_assignments || 0} tasks
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <span className="text-slate-600">Assignment / CBT Submissions</span>
                <span className="font-bold text-slate-900">
                  {kpis.total_assignment_submissions || 0} / {kpis.total_test_submissions || 0}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <span className="text-slate-600">Pending Leave / PTM Slots</span>
                <span className="font-bold text-slate-900">
                  {kpis.leave_requests_pending || 0} leaves • {kpis.ptm_slots_count || 0} PTM
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <span className="text-slate-600">Question Bank Items</span>
                <span className="font-bold text-slate-900">{kpis.question_bank_count || 0}</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <span className="text-slate-600">Deactivated Students</span>
                <span
                  className={`font-bold ${
                    (kpis.inactive_students || 0) > 0 ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {kpis.inactive_students || 0}
                </span>
              </div>
            </div>

            {!school.is_active && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  This school is currently deactivated. Teachers and students cannot sign in until activated.
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: FACULTY & STUDENTS */}
      {tab === 'people' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={peopleSearch}
                onChange={(e) => setPeopleSearch(e.target.value)}
                placeholder="Search faculty or student by name, ID, roll no, class..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 text-xs font-bold text-slate-700">
                Faculty / Teachers ({filteredTeachers.length})
              </div>
              <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
                {filteredTeachers.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-400">No matching teachers.</p>
                ) : (
                  filteredTeachers.map((t: any) => (
                    <div key={t.id} className="p-3.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-slate-900">{t.name}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                            {t.teacher_id}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                            {t.role_in_academy}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {t.email} • {t.subject}
                        </p>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          t.is_active
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {t.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 text-xs font-bold text-slate-700">
                Enrolled Students ({filteredStudents.length})
              </div>
              <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
                {filteredStudents.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-400">No matching students.</p>
                ) : (
                  filteredStudents.map((s: any) => (
                    <div key={s.id} className="p-3.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-slate-900">{s.name}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                            {s.student_id} (Roll #{s.roll_number || '—'})
                          </span>
                          {s.must_change_password && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                              Temp Password Pending
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {s.class_name} {s.section ? `- ${s.section}` : ''} • {s.email}
                        </p>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          s.is_active
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {s.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: ATTENDANCE & MARKS */}
      {tab === 'attendance' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 text-xs font-bold text-slate-700 flex items-center justify-between">
              <span>Recent Attendance Records ({data.recent_attendance?.length || 0})</span>
              <span className="text-indigo-700">Overall: {kpis.overall_attendance_pct ?? 0}%</span>
            </div>
            <div className="divide-y divide-slate-100 max-h-[440px] overflow-y-auto">
              {(data.recent_attendance || []).length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">No attendance marked yet.</p>
              ) : (
                (data.recent_attendance || []).map((at: any) => (
                  <div key={at.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">
                        {at.student_name}{' '}
                        <span className="text-[10px] font-mono text-slate-500">({at.student_code})</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {at.class_name} • {at.date}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        at.status === 'present'
                          ? 'bg-emerald-100 text-emerald-700'
                          : at.status === 'late'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {at.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 text-xs font-bold text-slate-700 flex items-center gap-2">
              <Award className="w-3.5 h-3.5 text-amber-600" />
              <span>Recent Exam / Gradebook Marks ({data.recent_marks?.length || 0})</span>
            </div>
            <div className="divide-y divide-slate-100 max-h-[440px] overflow-y-auto">
              {(data.recent_marks || []).length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">No marks uploaded yet.</p>
              ) : (
                (data.recent_marks || []).map((mk: any) => (
                  <div key={mk.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">
                        {mk.student_name} • {mk.subject}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {mk.exam_name} • {mk.class_name} • {formatShortDate(mk.date)}
                      </div>
                    </div>
                    <span className="font-bold text-indigo-700">
                      {mk.marks_obtained} / {mk.max_marks}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: NOTES, ASSIGNMENTS & TESTS */}
      {tab === 'academics' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-indigo-600" />
              Study Notes ({data.materials?.length || 0})
            </h4>
            <div className="space-y-2 max-h-[400px] overflow-y-auto">
              {(data.materials || []).length === 0 ? (
                <p className="text-xs text-slate-400 py-4">No materials uploaded.</p>
              ) : (
                (data.materials || []).map((m: any) => (
                  <div key={m.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                    <div className="font-semibold text-slate-900">{m.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {m.subject} • {m.class_name} • {m.material_type}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <FileCheck2 className="w-3.5 h-3.5 text-emerald-600" />
              Assignments ({data.assignments?.length || 0})
            </h4>
            <div className="space-y-2 max-h-[400px] overflow-y-auto">
              {(data.assignments || []).length === 0 ? (
                <p className="text-xs text-slate-400 py-4">No assignments created.</p>
              ) : (
                (data.assignments || []).map((a: any) => (
                  <div key={a.id} className="p-2.5 rounded-xl bg-emerald-50/40 border border-emerald-100 text-xs">
                    <div className="font-semibold text-slate-900">{a.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {a.subject} • {a.class_name} • Due {a.due_date || 'N/A'}
                    </div>
                    <div className="text-[10px] font-semibold text-emerald-700 mt-1">
                      Submissions: {a.submission_count} (Graded: {a.graded_count})
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5 text-violet-600" />
              CBT Tests ({data.tests?.length || 0})
            </h4>
            <div className="space-y-2 max-h-[400px] overflow-y-auto">
              {(data.tests || []).length === 0 ? (
                <p className="text-xs text-slate-400 py-4">No CBT tests created.</p>
              ) : (
                (data.tests || []).map((t: any) => (
                  <div key={t.id} className="p-2.5 rounded-xl bg-indigo-50/40 border border-indigo-100 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 truncate">{t.title}</span>
                      <span
                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase shrink-0 ${
                          t.is_published
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {t.is_published ? 'Published' : 'Draft'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {t.subject} • {t.class_name} • {t.question_count} Qs
                    </div>
                    <div className="text-[10px] font-semibold text-indigo-700 mt-1">
                      Attempts: {t.submission_count}
                      {t.avg_score_pct !== null ? ` • Avg Score: ${t.avg_score_pct}%` : ''}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: DOUBTS, NOTICES & LEAVES */}
      {tab === 'notices' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Student Doubts ({data.doubts?.length || 0})
            </h4>
            <div className="space-y-2 max-h-[380px] overflow-y-auto">
              {(data.doubts || []).length === 0 ? (
                <p className="text-xs text-slate-400 py-4">No student doubts raised yet.</p>
              ) : (
                (data.doubts || []).map((d: any) => (
                  <div key={d.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {d.student_name} ({d.subject})
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                          d.status === 'resolved'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {d.status}
                      </span>
                    </div>
                    <p className="font-semibold text-slate-800">{d.title}</p>
                    <p className="text-slate-600">{d.description}</p>
                    {d.latest_reply && (
                      <p className="text-[11px] text-emerald-700 bg-emerald-50 px-2 py-1 rounded">
                        Reply: {d.latest_reply}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Announcements ({data.announcements?.length || 0})
              </h4>
              <div className="space-y-2 max-h-[200px] overflow-y-auto">
                {(data.announcements || []).length === 0 ? (
                  <p className="text-xs text-slate-400">No announcements posted yet.</p>
                ) : (
                  (data.announcements || []).map((ann: any) => (
                    <div key={ann.id} className="p-2.5 rounded-xl bg-amber-50/50 border border-amber-100 text-xs">
                      <div className="font-bold text-slate-900">{ann.title}</div>
                      <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">{ann.message || ann.content}</p>
                      <span className="text-[10px] text-slate-400 mt-1 inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {formatShortDate(ann.created_at)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {(data.leave_requests?.length || 0) > 0 && (
              <div className="pt-2 border-t border-slate-100">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Recent Leave Requests ({data.leave_requests.length})
                </h4>
                <div className="space-y-1.5 max-h-[140px] overflow-y-auto">
                  {data.leave_requests.map((lv: any) => (
                    <div key={lv.id} className="p-2 rounded-lg bg-slate-50 text-xs flex items-center justify-between gap-2">
                      <span className="truncate">
                        <strong>{lv.student_name || 'Student'}</strong> ({lv.from_date} to {lv.to_date})
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700 shrink-0 uppercase">
                        {lv.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(data.ptm_schedules?.length || 0) > 0 && (
              <div className="pt-2 border-t border-slate-100">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  PTM Schedule Slots ({data.ptm_schedules.length})
                </h4>
                <div className="space-y-1.5 max-h-[140px] overflow-y-auto">
                  {data.ptm_schedules.map((p: any) => (
                    <div key={p.id} className="p-2 rounded-lg bg-slate-50 text-xs flex items-center justify-between gap-2">
                      <span className="truncate">
                        {p.title || 'Parent-Teacher Meeting'} • {p.meeting_date || p.date} {p.time_slot || ''}
                      </span>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
