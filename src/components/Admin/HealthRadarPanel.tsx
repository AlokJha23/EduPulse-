import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  BellRing,
  Building2,
  CalendarX2,
  CheckCircle2,
  Eye,
  HeartPulse,
  Search,
  TrendingDown,
  Trophy,
} from 'lucide-react';
import {
  PlatformHealthRadarReport,
  SchoolHealthRadarEntry,
} from '../../utils/healthRadarEngine';

interface HealthRadarPanelProps {
  report: PlatformHealthRadarReport | null;
  loading: boolean;
  onInspectSchool: (academyId: string) => void;
  onSendReminder: (school: SchoolHealthRadarEntry) => void;
}

export const HealthRadarPanel: React.FC<HealthRadarPanelProps> = ({
  report,
  loading,
  onInspectSchool,
  onSendReminder,
}) => {
  const [filter, setFilter] = useState<'all' | 'alerts' | 'healthy'>('all');
  const [search, setSearch] = useState('');

  const filteredSchools = useMemo(() => {
    const list = report?.schools || [];
    const q = search.trim().toLowerCase();
    return list.filter((s) => {
      if (filter === 'alerts' && !s.attendance_freshness.is_inactive_7d && s.health_status === 'healthy') {
        return false;
      }
      if (filter === 'healthy' && s.health_status !== 'healthy') {
        return false;
      }
      if (!q) return true;
      return (
        s.academy_name.toLowerCase().includes(q) ||
        s.academy_code.toLowerCase().includes(q) ||
        s.owner_name.toLowerCase().includes(q)
      );
    });
  }, [report, filter, search]);

  if (loading && !report) {
    return (
      <div className="glass-card rounded-2xl p-10 text-center text-xs text-slate-500">
        Scanning school attendance freshness, CBT test participation & student score trends...
      </div>
    );
  }

  const summary = report?.summary;
  const inactiveAlerts = report?.inactive_attendance_alerts || [];
  const decliningAlerts = report?.declining_marks_alerts || [];

  return (
    <div className="space-y-6">
      {/* Top 4 Radar KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Platform Avg Health Score</span>
            <HeartPulse className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">
            {summary?.avg_health_score ?? 0}
            <span className="text-xs font-semibold text-slate-400"> / 100</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            <span className="text-emerald-700 font-semibold">{summary?.healthy_schools ?? 0} healthy</span>
            {' • '}
            <span className="text-amber-700 font-semibold">{summary?.watch_schools ?? 0} watch</span>
            {' • '}
            <span className="text-rose-700 font-semibold">{summary?.critical_schools ?? 0} critical</span>
          </p>
        </div>

        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>7-Day Attendance Inactive</span>
            <CalendarX2 className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-extrabold text-rose-700 mt-2">
            {summary?.inactive_7d_count ?? 0}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Schools with no attendance in last 7 days
          </p>
        </div>

        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Declining Marks Watchlist</span>
            <TrendingDown className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-amber-700 mt-2">
            {summary?.declining_students_count ?? 0}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Students showing consecutive mark drops
          </p>
        </div>

        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Top Test Participation</span>
            <Trophy className="w-4 h-4 text-indigo-700" />
          </div>
          <div className="text-sm font-extrabold text-slate-900 mt-2 truncate">
            {summary?.top_participation_school?.academy_name || 'No Tests Yet'}
          </div>
          <p className="text-[11px] text-emerald-700 font-semibold mt-1">
            {summary?.top_participation_school
              ? `${summary.top_participation_school.participation_pct}% participation • Score ${summary.top_participation_school.health_score}`
              : 'Waiting for first CBT attempt'}
          </p>
        </div>
      </div>

      {/* Inactive Attendance Radar + Declining Student Marks Side-by-Side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Card A: 7-Day Inactive Attendance Alert Radar */}
        <div className="glass-card rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-200/70 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <span>7-Day Attendance Inactive Radar</span>
            </h3>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
              {inactiveAlerts.length} Flagged
            </span>
          </div>

          <div className="divide-y divide-slate-200/60 max-h-[310px] overflow-y-auto">
            {inactiveAlerts.length === 0 ? (
              <div className="p-8 text-center text-xs text-emerald-700 flex flex-col items-center gap-1.5">
                <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                <span className="font-semibold">All registered schools marked attendance within 7 days!</span>
              </div>
            ) : (
              inactiveAlerts.map((sch) => (
                <div key={sch.academy_id} className="p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900 truncate">{sch.academy_name}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                        {sch.attendance_freshness.days_since_last === null
                          ? 'Never Marked'
                          : `${sch.attendance_freshness.days_since_last}d inactive`}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      Head: {sch.owner_name} • Last Att:{' '}
                      {sch.attendance_freshness.last_marked_date || 'None'} • {sch.academics.active_students} students
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSendReminder(sch)}
                      title="Pre-fill warning broadcast to this school"
                      className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <BellRing className="w-3 h-3" />
                      Remind
                    </button>
                    <button
                      type="button"
                      onClick={() => onInspectSchool(sch.academy_id)}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-800 hover:bg-indigo-900 text-white text-[11px] font-semibold"
                    >
                      Inspect
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Card B: Declining Student Marks Watchlist */}
        <div className="glass-card rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-200/70 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-amber-600" />
              <span>Declining Student Marks Watchlist</span>
            </h3>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
              {decliningAlerts.length} Students
            </span>
          </div>

          <div className="divide-y divide-slate-200/60 max-h-[310px] overflow-y-auto">
            {decliningAlerts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No consecutive declining score streaks detected across schools yet.
              </div>
            ) : (
              decliningAlerts.map((st) => (
                <div key={`${st.student_id}-${st.source_label}`} className="p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900">{st.student_name}</span>
                      <span className="text-[10px] font-mono text-slate-500">
                        {st.class_name} {st.section ? `- ${st.section}` : ''}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                        -{st.drop_points}% drop
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {st.academy_name} • {st.source_label}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-[11px] font-mono font-bold text-slate-800">
                      {st.trend_scores.map((sc) => `${sc}%`).join(' → ')}
                    </div>
                    <span className="text-[10px] text-rose-600 font-semibold">
                      Latest: {st.latest_pct}%
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Single Unified School Health Leaderboard */}
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-indigo-700" />
              <span>Unified School Health Leaderboard</span>
            </h3>
            <p className="text-[11px] text-slate-500">
              Ranked by Attendance Freshness (30%), Test Participation (30%), Academics (25%) & Engagement (15%).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search school..."
                className="glass-input pl-8 pr-3 py-1.5 rounded-xl text-xs w-44"
              />
            </div>
            {[
              { id: 'all', label: 'All' },
              { id: 'alerts', label: 'Needs Attention' },
              { id: 'healthy', label: 'Healthy Leaders' },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id as any)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                  filter === pill.id
                    ? 'bg-indigo-800 text-white'
                    : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/80'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50/70 border-b border-slate-200/70 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Rank & School</th>
                <th className="py-3 px-4">Health Score</th>
                <th className="py-3 px-4">Attendance Freshness</th>
                <th className="py-3 px-4">Test Participation</th>
                <th className="py-3 px-4">Risk & Alerts</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60">
              {filteredSchools.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No schools match this filter.
                  </td>
                </tr>
              ) : (
                filteredSchools.map((sch, idx) => {
                  const statusStyle =
                    sch.health_status === 'healthy'
                      ? 'bg-emerald-100 text-emerald-800'
                      : sch.health_status === 'watch'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-rose-100 text-rose-800';
                  const barColor =
                    sch.health_status === 'healthy'
                      ? 'bg-emerald-600'
                      : sch.health_status === 'watch'
                      ? 'bg-amber-500'
                      : 'bg-rose-600';

                  return (
                    <tr key={sch.academy_id} className="hover:bg-white/60">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-700 font-extrabold text-[11px] flex items-center justify-center shrink-0">
                            #{idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 flex items-center gap-1.5">
                              <Building2 className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                              <span className="truncate">{sch.academy_name}</span>
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {sch.academy_code || 'N/A'} • {sch.academics.active_students} Students
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${statusStyle}`}>
                            {sch.health_score}/100
                          </span>
                          <div className="w-16 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${sch.health_score}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        {sch.attendance_freshness.is_inactive_7d ? (
                          <span className="text-[11px] font-bold text-rose-700">
                            {sch.attendance_freshness.days_since_last === null
                              ? 'No Attendance Yet'
                              : `${sch.attendance_freshness.days_since_last}d Inactive`}
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-emerald-700">
                            Active ({sch.attendance_freshness.days_since_last}d ago • {sch.attendance_freshness.overall_pct}%)
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-800">
                          {sch.test_participation.participation_pct}%
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {sch.test_participation.total_results} attempts • Avg {sch.test_participation.avg_score_pct}%
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        {sch.alerts.length === 0 ? (
                          <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                            <Activity className="w-3.5 h-3.5" />
                            Healthy
                          </span>
                        ) : (
                          <div className="space-y-0.5">
                            {sch.alerts.slice(0, 2).map((a) => (
                              <div key={a} className="text-[10px] text-rose-700 font-medium">
                                • {a}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onInspectSchool(sch.academy_id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-800 hover:bg-indigo-900 text-white text-[11px] font-semibold"
                        >
                          <Eye className="w-3 h-3" />
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
