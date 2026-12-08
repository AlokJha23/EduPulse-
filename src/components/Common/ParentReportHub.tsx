import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../../services/api';
import { ALL_CLASSES } from '../../constants/academic';
import { generateParentWeeklySummaryPDF } from '../../utils/cardPdfExport';
import {
  FileSpreadsheet,
  Download,
  Mail,
  CheckCircle2,
  Copy,
  Check,
  X,
  Loader2,
  Award,
  CalendarCheck,
  BookOpenCheck,
  AlertCircle,
} from 'lucide-react';

interface ParentReportHubProps {
  mode: 'teacher' | 'student';
}

export const ParentReportHub: React.FC<ParentReportHubProps> = ({ mode }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Teacher state
  const [classFilter, setClassFilter] = useState('All Classes');
  const [reports, setReports] = useState<any[]>([]);
  const [schoolInfo, setSchoolInfo] = useState<any>({});

  // Email Dispatch Modal (Teacher)
  const [emailModalStudent, setEmailModalStudent] = useState<any | null>(null);
  const [parentEmail, setParentEmail] = useState('');
  const [customNote, setCustomNote] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailResult, setEmailResult] = useState<{
    status: 'sent' | 'preview_only';
    reason?: string;
    recipient?: string;
    subject: string;
    summary_text: string;
  } | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Student read-only summary state
  const [studentSummary, setStudentSummary] = useState<any | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      if (mode === 'teacher') {
        const res = await api.teacher.getParentReports(
          classFilter !== 'All Classes' ? classFilter : undefined
        );
        setReports(Array.isArray(res?.reports) ? res.reports : []);
        setSchoolInfo(res?.school || {});
      } else {
        const res = await api.student.getParentSummary();
        setStudentSummary(res || null);
      }
    } catch (err: any) {
      setError(err.message || 'Unable to load Parent Weekly Summary.');
    } finally {
      setLoading(false);
    }
  }, [mode, classFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleDownloadTeacherReport = async (rep: any) => {
    await generateParentWeeklySummaryPDF({
      student_name: rep.student_name,
      student_id: rep.student_id,
      roll_number: rep.roll_number,
      class_name: rep.class_name,
      section: rep.section,
      parent_name: rep.parent_name,
      school_name: schoolInfo.academy_name || 'Academiq Campus',
      school_logo: schoolInfo.academy_logo,
      principal_name: schoolInfo.principal_name,
      branding_accent_color: schoolInfo.branding_accent_color,
      principal_signature_png: schoolInfo.principal_signature_png,
      official_stamp_png: schoolInfo.official_stamp_png,
      watermark_text: schoolInfo.watermark_text,
      attendance_percentage: rep.attendance_percentage,
      weekly_present: rep.weekly_present,
      weekly_total: rep.weekly_total,
      assignments_completed: rep.assignments_completed,
      assignments_total: rep.assignments_total,
      avg_marks_percentage: rep.avg_marks_percentage,
      cbt_avg_percentage: rep.cbt_avg_percentage,
      latest_rank: rep.latest_rank,
      recent_marks: rep.recent_marks || [],
      recent_tests: rep.recent_tests || [],
    });
  };

  const handleOpenEmailModal = (rep: any) => {
    setEmailModalStudent(rep);
    setParentEmail(rep.student_email || '');
    setCustomNote('');
    setEmailResult(null);
    setCopiedSummary(false);
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailModalStudent) return;
    setSendingEmail(true);
    setEmailResult(null);
    try {
      const res = await api.teacher.sendParentWeeklyEmail(emailModalStudent.student_doc_id, {
        parent_email: parentEmail.trim(),
        custom_note: customNote.trim() || undefined,
      });
      setEmailResult(res);
    } catch (err: any) {
      alert(err.message || 'Unable to send weekly summary email.');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleCopySummary = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
        <span>Generating weekly parent progress summaries...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-700 font-medium">
        {error}
      </div>
    );
  }

  if (mode === 'student') {
    if (!studentSummary) {
      return (
        <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
          Parent weekly summary is not available yet.
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {studentSummary.school_logo && (
              <img
                src={studentSummary.school_logo}
                alt={studentSummary.school_name}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-xl object-contain border border-slate-200 p-1 bg-white"
              />
            )}
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                Read-Only Parent View • Weekly Progress Report
              </span>
              <h1 className="text-lg font-bold text-slate-900">
                {studentSummary.student_name} ({studentSummary.class_name} Sec {studentSummary.section})
              </h1>
              <p className="text-xs text-slate-500">
                {studentSummary.school_name} • Guardian: {studentSummary.parent_name} • Roll #{studentSummary.roll_number}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => generateParentWeeklySummaryPDF(studentSummary)}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-xs cursor-pointer shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Download Parent Report PDF</span>
          </button>
        </div>

        {/* 4 Summary Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200">
            <span className="text-[11px] font-bold uppercase text-slate-500 flex items-center gap-1.5">
              <CalendarCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Attendance</span>
            </span>
            <div className="text-2xl font-black text-slate-900 mt-1">
              {studentSummary.attendance_percentage}%
            </div>
            <span className="text-xs text-slate-500">
              Last 7 days: {studentSummary.weekly_present}/{studentSummary.weekly_total} present
            </span>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200">
            <span className="text-[11px] font-bold uppercase text-slate-500 flex items-center gap-1.5">
              <BookOpenCheck className="w-3.5 h-3.5 text-indigo-600" />
              <span>Homework</span>
            </span>
            <div className="text-2xl font-black text-slate-900 mt-1">
              {studentSummary.assignments_completed} / {studentSummary.assignments_total}
            </div>
            <span className="text-xs text-slate-500">Assignments submitted</span>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200">
            <span className="text-[11px] font-bold uppercase text-slate-500 flex items-center gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600" />
              <span>Exam Marks Avg</span>
            </span>
            <div className="text-2xl font-black text-slate-900 mt-1">
              {studentSummary.avg_marks_percentage}%
            </div>
            <span className="text-xs text-slate-500">Across recorded exams</span>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200">
            <span className="text-[11px] font-bold uppercase text-slate-500 flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-amber-600" />
              <span>CBT Avg & Rank</span>
            </span>
            <div className="text-2xl font-black text-slate-900 mt-1">
              {studentSummary.cbt_avg_percentage}%
              {studentSummary.latest_rank ? (
                <span className="text-sm font-bold text-indigo-600 ml-1.5">
                  (Rank #{studentSummary.latest_rank})
                </span>
              ) : null}
            </div>
            <span className="text-xs text-slate-500">Latest mock test standing</span>
          </div>
        </div>

        {/* Detailed Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Recent Academic Marks</h3>
            {!studentSummary.recent_marks?.length ? (
              <p className="text-xs text-slate-400 py-4">No exam marks recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {studentSummary.recent_marks.map((m: any, idx: number) => (
                  <div key={idx} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-slate-900 block">{m.subject}</span>
                      <span className="text-slate-500">{m.exam_name}</span>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-indigo-700 block">
                        {m.obtained} / {m.max}
                      </span>
                      <span className="text-emerald-600 font-semibold">
                        {m.percentage}% • Grade {m.grade}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Recent CBT Mock Test Performance</h3>
            {!studentSummary.recent_tests?.length ? (
              <p className="text-xs text-slate-400 py-4">No CBT mock tests attempted yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {studentSummary.recent_tests.map((t: any, idx: number) => (
                  <div key={idx} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-slate-900 block">{t.title}</span>
                      <span className="text-slate-500">
                        {t.rank ? `Class Rank #${t.rank}` : 'Evaluated'}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-indigo-700 block">
                        {t.score} / {t.max}
                      </span>
                      <span className="text-emerald-600 font-semibold">{t.percentage}%</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // TEACHER MODE
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
            <span>Parent Weekly Reports & Email Dispatch</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Generate weekly academic, attendance, and CBT rank summaries for parents or dispatch via email.
          </p>
        </div>

        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700"
        >
          <option value="All Classes">All Classes</option>
          {ALL_CLASSES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {reports.length === 0 ? (
        <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
          No active students found for this class filter.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Student & Parent</th>
                  <th className="px-4 py-3 font-semibold">Attendance</th>
                  <th className="px-4 py-3 font-semibold">Homework</th>
                  <th className="px-4 py-3 font-semibold">Marks Avg</th>
                  <th className="px-4 py-3 font-semibold">CBT / Rank</th>
                  <th className="px-4 py-3 font-semibold text-right">Parent Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.map((rep) => (
                  <tr key={rep.student_doc_id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{rep.student_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {rep.class_name} Sec {rep.section} • Roll #{rep.roll_number} • Parent:{' '}
                        {rep.parent_name}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-bold text-slate-900">{rep.attendance_percentage}%</span>
                      <span className="block text-[11px] text-slate-500">
                        7d: {rep.weekly_present}/{rep.weekly_total}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-700">
                      {rep.assignments_completed}/{rep.assignments_total}
                    </td>
                    <td className="px-4 py-3 font-semibold text-indigo-700">
                      {rep.avg_marks_percentage}%
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-bold text-emerald-700">{rep.cbt_avg_percentage}%</span>
                      {rep.latest_rank ? (
                        <span className="block text-[11px] text-slate-500">Rank #{rep.latest_rank}</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleDownloadTeacherReport(rep)}
                          className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEmailModal(rep)}
                          className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          <span>Send / Share</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Email / Preview Dispatch Modal */}
      {emailModalStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Send Weekly Progress Summary — {emailModalStudent.student_name}
                </h3>
                <p className="text-xs text-slate-500">
                  Parent: {emailModalStudent.parent_name} ({emailModalStudent.parent_phone || 'No phone'})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEmailModalStudent(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSendEmail} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Parent / Guardian Email
                </label>
                <input
                  type="email"
                  value={parentEmail}
                  onChange={(e) => setParentEmail(e.target.value)}
                  placeholder="parent@example.com"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Teacher Note (Optional)
                </label>
                <textarea
                  rows={2}
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder="Add appreciation or focus remark for parent..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>

              {emailResult && (
                <div
                  className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                    emailResult.status === 'sent'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <div className="flex items-start gap-2 font-semibold">
                    {emailResult.status === 'sent' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    )}
                    <span>
                      {emailResult.status === 'sent'
                        ? `Weekly progress email delivered to ${emailResult.recipient}.`
                        : emailResult.reason}
                    </span>
                  </div>

                  <pre className="whitespace-pre-wrap text-[11px] bg-white p-3 rounded-lg border border-slate-200 text-slate-800 font-sans">
                    {emailResult.summary_text}
                  </pre>

                  <button
                    type="button"
                    onClick={() => handleCopySummary(emailResult.summary_text)}
                    className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedSummary ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedSummary ? 'Copied to Clipboard' : 'Copy Summary Text'}</span>
                  </button>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEmailModalStudent(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={sendingEmail}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  {sendingEmail ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                  <span>{sendingEmail ? 'Processing...' : 'Send / Generate Summary'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
