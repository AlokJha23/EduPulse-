import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { StudentArchiveRecord } from '../../types';
import { CalendarCheck, Archive } from 'lucide-react';

export const StudentAttendance: React.FC = () => {
  const { student } = useAuth();
  const [attendanceData, setAttendanceData] = useState<any | null>(null);
  const [archives, setArchives] = useState<StudentArchiveRecord[]>([]);
  const [selectedArchiveId, setSelectedArchiveId] = useState<string>('current');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const [data, archRes] = await Promise.all([
          api.student.getAttendance(),
          api.student.getMyArchives().catch(() => ({ archives: [] })),
        ]);
        setAttendanceData(data);
        if (Array.isArray(archRes?.archives)) {
          setArchives(archRes.archives);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-400 text-xs">
        Loading attendance history...
      </div>
    );
  }

  const selectedBatch =
    selectedArchiveId === 'current'
      ? null
      : archives.find((a) => a.archive_batch_id === selectedArchiveId) || null;
  const selectedSnapshot = selectedBatch?.snapshot || null;

  const stats = selectedSnapshot
    ? {
        total_days: selectedSnapshot.total_attendance_days,
        present: selectedSnapshot.present_days,
        absent: selectedSnapshot.absent_days,
        late: selectedSnapshot.late_days,
        leave: selectedSnapshot.leave_days,
        percentage: selectedSnapshot.attendance_percentage,
      }
    : attendanceData?.summary || {
        total_days: 0,
        present: 0,
        absent: 0,
        late: 0,
        leave: 0,
        percentage: 0,
      };
  const records = selectedSnapshot
    ? selectedSnapshot.archived_attendance || []
    : attendanceData?.records || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 text-emerald-600" />
            <span>My Attendance Record</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Review your roll call records, past promoted sessions, and teacher remarks.
          </p>
        </div>

        {archives.length > 0 && (
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5 self-start sm:self-auto">
            <Archive className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
            <select
              id="select-student-attendance-session"
              value={selectedArchiveId}
              onChange={(e) => setSelectedArchiveId(e.target.value)}
              className="text-xs font-semibold text-slate-800 bg-transparent focus:outline-none"
              aria-label="Attendance session selector"
            >
              <option value="current">
                Current Session ({student?.class_name || 'Active'})
              </option>
              {archives.map((arc) => {
                const snap = arc.snapshot;
                return (
                  <option key={arc.archive_batch_id} value={arc.archive_batch_id}>
                    {arc.closing_academic_year} · {snap?.previous_class || 'Previous Class'} (Archived)
                  </option>
                );
              })}
            </select>
          </div>
        )}
      </div>

      {selectedBatch && selectedSnapshot && (
        <div className="p-3.5 rounded-2xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2">
          <span>
            Viewing Archived Attendance: <strong>{selectedBatch.closing_academic_year}</strong> ·{' '}
            <strong>{selectedSnapshot.previous_class}</strong> ({selectedSnapshot.total_attendance_days} days logged)
          </span>
          <button
            type="button"
            onClick={() => setSelectedArchiveId('current')}
            className="text-xs font-bold text-indigo-800 underline cursor-pointer"
          >
            Back to Current Session
          </button>
        </div>
      )}

      {/* Attendance Stats Overview */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs text-center col-span-2 sm:col-span-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Overall Rate
          </span>
          <span className="text-2xl font-black text-emerald-600 font-mono mt-1 block">
            {stats.percentage ?? 0}%
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs text-center">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block">
            Present
          </span>
          <span className="text-2xl font-black text-emerald-600 font-mono mt-1 block">
            {stats.present ?? stats.presentDays ?? 0}
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs text-center">
          <span className="text-[10px] font-bold uppercase tracking-wider text-red-600 block">
            Absent
          </span>
          <span className="text-2xl font-black text-red-600 font-mono mt-1 block">
            {stats.absent ?? stats.absentDays ?? 0}
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs text-center">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 block">
            Late
          </span>
          <span className="text-2xl font-black text-amber-600 font-mono mt-1 block">
            {stats.late ?? stats.lateDays ?? 0}
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs text-center">
          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 block">
            Leave
          </span>
          <span className="text-2xl font-black text-blue-600 font-mono mt-1 block">
            {stats.leave ?? stats.leaveDays ?? 0}
          </span>
        </div>
      </div>

      {/* Daily Attendance History */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Attendance Log History</h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Class &amp; Section</th>
                <th className="py-3 px-4">Teacher Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-400">
                    No attendance records found in this session yet.
                  </td>
                </tr>
              ) : (
                records.map((r: any) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                      {new Date(r.date).toLocaleDateString(undefined, {
                        weekday: 'short',
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold uppercase inline-flex items-center gap-1 ${
                          r.status === 'present'
                            ? 'bg-emerald-100 text-emerald-800'
                            : r.status === 'absent'
                            ? 'bg-red-100 text-red-800'
                            : r.status === 'late'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {r.class_name} - {r.section}
                    </td>
                    <td className="py-3 px-4 text-slate-500">{r.remarks || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
