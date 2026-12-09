import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../../services/api';
import { ALL_CLASSES } from '../../constants/academic';
import { sanitizeHref } from '../../utils/urlValidation';
import {
  CalendarClock,
  CheckCircle2,
  XCircle,
  Clock,
  Video,
  MapPin,
  Plus,
  Trash2,
  Send,
  Users,
  AlertCircle,
  X,
  Loader2,
} from 'lucide-react';

interface LeaveAndPtmPanelProps {
  mode: 'teacher' | 'student';
}

export const LeaveAndPtmPanel: React.FC<LeaveAndPtmPanelProps> = ({ mode }) => {
  const [activeTab, setActiveTab] = useState<'leaves' | 'ptm'>('leaves');
  const [leaves, setLeaves] = useState<any[]>([]);
  const [ptms, setPtms] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Student Leave Form
  const todayStr = new Date().toISOString().split('T')[0];
  const [fromDate, setFromDate] = useState(todayStr);
  const [toDate, setToDate] = useState(todayStr);
  const [leaveType, setLeaveType] = useState<'sick' | 'family' | 'academic' | 'other'>('sick');
  const [reason, setReason] = useState('');
  const [submittingLeave, setSubmittingLeave] = useState(false);

  // Teacher Leave Review Remarks
  const [remarksMap, setRemarksMap] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [leaveFilter, setLeaveFilter] = useState<'all' | 'pending' | 'reviewed'>('all');

  // Teacher PTM Form
  const [ptmTitle, setPtmTitle] = useState('');
  const [ptmDate, setPtmDate] = useState(todayStr);
  const [ptmTimeSlot, setPtmTimeSlot] = useState('10:00 AM - 01:00 PM');
  const [ptmMode, setPtmMode] = useState<'online' | 'offline'>('offline');
  const [ptmLink, setPtmLink] = useState('');
  const [ptmLocation, setPtmLocation] = useState('Main Campus Hall / Classroom');
  const [ptmClassName, setPtmClassName] = useState('All Classes');
  const [ptmStudentId, setPtmStudentId] = useState('');
  const [ptmNotes, setPtmNotes] = useState('');
  const [creatingPtm, setCreatingPtm] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      if (mode === 'teacher') {
        const [lv, pm, st] = await Promise.all([
          api.teacher.getLeaves(),
          api.teacher.getPtmSchedules(),
          api.teacher.getStudents().catch(() => []),
        ]);
        setLeaves(Array.isArray(lv) ? lv : []);
        setPtms(Array.isArray(pm) ? pm : []);
        setStudents(Array.isArray(st) ? st : []);
      } else {
        const [lv, pm] = await Promise.all([
          api.student.getLeaves(),
          api.student.getPtmSchedules(),
        ]);
        setLeaves(Array.isArray(lv) ? lv : []);
        setPtms(Array.isArray(pm) ? pm : []);
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Failed to load Leave & PTM records.' });
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setBanner({ type: 'error', text: 'Please provide a reason for your leave application.' });
      return;
    }
    setSubmittingLeave(true);
    setBanner(null);
    try {
      const created = await api.student.submitLeave({
        from_date: fromDate,
        to_date: toDate,
        leave_type: leaveType,
        reason: reason.trim(),
      });
      setLeaves((prev) => [created, ...prev]);
      setReason('');
      setBanner({ type: 'success', text: 'Leave application submitted to your faculty.' });
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Unable to submit leave request.' });
    } finally {
      setSubmittingLeave(false);
    }
  };

  const handleReviewLeave = async (id: string, status: 'approved' | 'rejected') => {
    setReviewingId(id);
    setBanner(null);
    try {
      const res = await api.teacher.reviewLeave(id, {
        status,
        teacher_remarks: remarksMap[id] || '',
      });
      setLeaves((prev) => prev.map((l) => (l.id === id ? res.leave : l)));
      setBanner({ type: 'success', text: `Leave request marked as ${status}.` });
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Failed to update leave status.' });
    } finally {
      setReviewingId(null);
    }
  };

  const handleCreatePtm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ptmTitle.trim() || !ptmDate || !ptmTimeSlot.trim()) {
      setBanner({ type: 'error', text: 'PTM title, date, and time slot are required.' });
      return;
    }
    setCreatingPtm(true);
    setBanner(null);
    try {
      const created = await api.teacher.createPtmSchedule({
        title: ptmTitle.trim(),
        meeting_date: ptmDate,
        time_slot: ptmTimeSlot.trim(),
        mode: ptmMode,
        meeting_link: ptmMode === 'online' ? ptmLink.trim() : undefined,
        location: ptmMode === 'offline' ? ptmLocation.trim() : undefined,
        class_name: ptmStudentId ? undefined : ptmClassName,
        target_student_id: ptmStudentId || undefined,
        notes: ptmNotes.trim() || undefined,
      });
      setPtms((prev) => [created, ...prev]);
      setPtmTitle('');
      setPtmLink('');
      setPtmNotes('');
      setPtmStudentId('');
      setBanner({ type: 'success', text: 'Parent-Teacher Meeting scheduled and students notified.' });
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Failed to schedule PTM.' });
    } finally {
      setCreatingPtm(false);
    }
  };

  const handleDeletePtm = async (id: string) => {
    try {
      await api.teacher.deletePtmSchedule(id);
      setPtms((prev) => prev.filter((p) => p.id !== id));
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Delete failed.' });
    }
  };

  const filteredLeaves = leaves.filter((l) => {
    if (leaveFilter === 'pending') return l.status === 'pending';
    if (leaveFilter === 'reviewed') return l.status !== 'pending';
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-indigo-600" />
            <span>Student Leave & PTM Management</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {mode === 'teacher'
              ? 'Approve or reject student leave requests and schedule Parent-Teacher Meetings.'
              : 'Apply for academic/medical leave and view upcoming Parent-Teacher Meetings.'}
          </p>
        </div>

        <div className="flex bg-white border border-slate-200 p-1 rounded-xl text-xs font-semibold shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('leaves')}
            className={`px-3.5 py-2 rounded-lg transition-colors cursor-pointer ${
              activeTab === 'leaves' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Leave Requests ({leaves.filter((l) => l.status === 'pending').length} pending)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ptm')}
            className={`px-3.5 py-2 rounded-lg transition-colors cursor-pointer ${
              activeTab === 'ptm' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            PTM Schedule ({ptms.length})
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
          <span>Loading records...</span>
        </div>
      ) : activeTab === 'leaves' ? (
        <div className="space-y-6">
          {/* Student Apply Leave Form */}
          {mode === 'student' && (
            <form
              onSubmit={handleSubmitLeave}
              className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4"
            >
              <h3 className="text-sm font-bold text-slate-900">Apply for Leave</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">From Date *</label>
                  <input
                    type="date"
                    required
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">To Date *</label>
                  <input
                    type="date"
                    required
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Leave Category</label>
                  <select
                    value={leaveType}
                    onChange={(e) => setLeaveType(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  >
                    <option value="sick">Medical / Sick Leave</option>
                    <option value="family">Family Function / Urgent</option>
                    <option value="academic">Academic / Exam / Olympiad</option>
                    <option value="other">Other Reason</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Reason for Leave *</label>
                <textarea
                  required
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Briefly explain why you need leave..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submittingLeave}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center gap-2 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submittingLeave ? 'Submitting...' : 'Submit Leave Application'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Teacher Filter */}
          {mode === 'teacher' && (
            <div className="flex items-center gap-2">
              {(['all', 'pending', 'reviewed'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setLeaveFilter(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    leaveFilter === f
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          )}

          {/* Leave Applications List */}
          {filteredLeaves.length === 0 ? (
            <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
              No leave applications found.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredLeaves.map((leave) => (
                <div
                  key={leave.id}
                  className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-bold text-slate-900">{leave.student_name}</h4>
                        <span className="text-xs text-slate-500">
                          {leave.class_name} Sec {leave.section} • Roll #{leave.roll_number || 'N/A'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span>
                          {leave.from_date} to {leave.to_date} • Category:{' '}
                          <span className="uppercase font-semibold">{leave.leave_type}</span>
                        </span>
                      </p>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase ${
                        leave.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : leave.status === 'rejected'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {leave.status}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-100">
                    {leave.reason}
                  </p>

                  {leave.teacher_remarks && (
                    <p className="text-xs text-indigo-900 bg-indigo-50 px-3 py-2 rounded-xl border border-indigo-100">
                      <strong>Faculty Remarks:</strong> {leave.teacher_remarks}
                      {leave.reviewed_by ? ` (${leave.reviewed_by})` : ''}
                    </p>
                  )}

                  {mode === 'teacher' && leave.status === 'pending' && (
                    <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <input
                        type="text"
                        value={remarksMap[leave.id] || ''}
                        onChange={(e) =>
                          setRemarksMap((prev) => ({ ...prev, [leave.id]: e.target.value }))
                        }
                        placeholder="Optional approval/rejection remarks..."
                        className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-xl"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={reviewingId === leave.id}
                          onClick={() => handleReviewLeave(leave.id, 'approved')}
                          className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={reviewingId === leave.id}
                          onClick={() => handleReviewLeave(leave.id, 'rejected')}
                          className="px-3.5 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Teacher Create PTM Form */}
          {mode === 'teacher' && (
            <form
              onSubmit={handleCreatePtm}
              className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4"
            >
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-600" />
                <span>Schedule New Parent-Teacher Meeting (PTM)</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">PTM Title *</label>
                  <input
                    type="text"
                    required
                    value={ptmTitle}
                    onChange={(e) => setPtmTitle(e.target.value)}
                    placeholder="e.g. Half-Yearly Academic Review PTM"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Meeting Date *</label>
                  <input
                    type="date"
                    required
                    value={ptmDate}
                    onChange={(e) => setPtmDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Time Slot *</label>
                  <input
                    type="text"
                    required
                    value={ptmTimeSlot}
                    onChange={(e) => setPtmTimeSlot(e.target.value)}
                    placeholder="e.g. 10:00 AM - 01:00 PM"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Meeting Mode</label>
                  <select
                    value={ptmMode}
                    onChange={(e) => setPtmMode(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  >
                    <option value="offline">In-Person / Campus</option>
                    <option value="online">Online Video Meeting</option>
                  </select>
                </div>

                {ptmMode === 'online' ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Video Meeting Link</label>
                    <input
                      type="url"
                      value={ptmLink}
                      onChange={(e) => setPtmLink(e.target.value)}
                      placeholder="https://meet.google.com/..."
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Room / Venue</label>
                    <input
                      type="text"
                      value={ptmLocation}
                      onChange={(e) => setPtmLocation(e.target.value)}
                      placeholder="Room 104 / Main Hall"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Target Audience</label>
                  <select
                    value={ptmStudentId ? `student:${ptmStudentId}` : ptmClassName}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v.startsWith('student:')) {
                        setPtmStudentId(v.replace('student:', ''));
                      } else {
                        setPtmStudentId('');
                        setPtmClassName(v);
                      }
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  >
                    <option value="All Classes">All Classes</option>
                    {ALL_CLASSES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                    {students.length > 0 && (
                      <optgroup label="Individual Student 1-on-1 PTM">
                        {students.map((s) => (
                          <option key={s.id} value={`student:${s.id}`}>
                            {s.name} ({s.class_name} #{s.roll_number})
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Agenda / Notes for Parents</label>
                <input
                  type="text"
                  value={ptmNotes}
                  onChange={(e) => setPtmNotes(e.target.value)}
                  placeholder="Optional agenda points, report card distribution note..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={creatingPtm}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{creatingPtm ? 'Scheduling...' : 'Publish PTM Schedule'}</span>
                </button>
              </div>
            </form>
          )}

          {/* PTM Cards */}
          {ptms.length === 0 ? (
            <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
              No Parent-Teacher Meetings scheduled yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {ptms.map((ptm) => (
                <div
                  key={ptm.id}
                  className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                          {ptm.mode === 'online' ? 'Online Video PTM' : 'In-Person Campus PTM'}
                        </span>
                        <h4 className="text-base font-bold text-slate-900 mt-0.5">{ptm.title}</h4>
                      </div>
                      {mode === 'teacher' && (
                        <button
                          type="button"
                          onClick={() => handleDeletePtm(ptm.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="text-xs text-slate-600 space-y-1">
                      <div className="flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span>
                          <strong>{ptm.meeting_date}</strong> • {ptm.time_slot}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {ptm.mode === 'online' ? (
                          <Video className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <MapPin className="w-3.5 h-3.5 text-indigo-600" />
                        )}
                        {ptm.mode === 'online' && sanitizeHref(ptm.meeting_link) ? (
                          <a
                            href={sanitizeHref(ptm.meeting_link)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-indigo-600 font-semibold hover:underline truncate"
                          >
                            Join Meeting Link
                          </a>
                        ) : (
                          <span>{ptm.location || 'Main School Campus'}</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Audience:{' '}
                        <strong>
                          {ptm.target_student_name
                            ? `1-on-1 (${ptm.target_student_name})`
                            : ptm.class_name || 'All Classes'}
                        </strong>{' '}
                        • Host: {ptm.teacher_name}
                      </div>
                    </div>

                    {ptm.notes && (
                      <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                        {ptm.notes}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
