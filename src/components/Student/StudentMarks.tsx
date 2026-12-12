import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { AcademicMarkEntry, StudentArchiveRecord } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { generateStudentReportCardPDF } from '../../utils/pdfExport';
import { Award, Download, Archive } from 'lucide-react';

export const StudentMarks: React.FC = () => {
  const { student } = useAuth();
  const [marks, setMarks] = useState<AcademicMarkEntry[]>([]);
  const [archives, setArchives] = useState<StudentArchiveRecord[]>([]);
  const [selectedArchiveId, setSelectedArchiveId] = useState<string>('current');
  const [schoolBrand, setSchoolBrand] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadMarks() {
      try {
        setLoading(true);
        const [data, spRes, archRes]: [any, any, any] = await Promise.all([
          api.student.getMarks(),
          api.student.getSchoolProfile().catch(() => null),
          api.student.getMyArchives().catch(() => ({ archives: [] })),
        ]);
        if (spRes?.school_profile) {
          setSchoolBrand(spRes.school_profile);
        }
        if (Array.isArray(archRes?.archives)) {
          setArchives(archRes.archives);
        }
        if (Array.isArray(data)) {
          setMarks(data);
        } else if (data && Array.isArray(data.academic_marks)) {
          setMarks(data.academic_marks);
        } else if (data && Array.isArray(data.marks)) {
          setMarks(data.marks);
        } else {
          setMarks([]);
        }
      } catch (err) {
        console.error(err);
        setMarks([]);
      } finally {
        setLoading(false);
      }
    }
    loadMarks();
  }, []);

  const selectedBatch =
    selectedArchiveId === 'current'
      ? null
      : archives.find((a) => a.archive_batch_id === selectedArchiveId) || null;
  const selectedSnapshot = selectedBatch?.snapshot || null;

  const displayedMarks: AcademicMarkEntry[] = selectedSnapshot
    ? selectedSnapshot.archived_marks || []
    : Array.isArray(marks)
    ? marks
    : [];

  const totalObtained = displayedMarks.reduce(
    (acc, m) => acc + (m.marks_obtained ?? m.obtained_marks ?? 0),
    0
  );
  const totalMax = displayedMarks.reduce((acc, m) => acc + (m.max_marks || 0), 0);
  const overallPercentage =
    selectedSnapshot && displayedMarks.length > 0
      ? selectedSnapshot.overall_marks_percentage
      : totalMax > 0
      ? Math.round((totalObtained / totalMax) * 100)
      : 0;

  const letterGrade =
    displayedMarks.length === 0
      ? '—'
      : overallPercentage >= 90
      ? 'A+'
      : overallPercentage >= 80
      ? 'A'
      : overallPercentage >= 70
      ? 'B'
      : overallPercentage >= 60
      ? 'C'
      : overallPercentage >= 40
      ? 'D'
      : 'F';

  const handleDownloadPDF = () => {
    if (!student) return;
    generateStudentReportCardPDF({
      studentName: student.name,
      studentId: student.student_id,
      rollNumber: selectedSnapshot?.roll_number || student.roll_number,
      className: selectedSnapshot
        ? `${selectedSnapshot.previous_class} (${selectedBatch?.closing_academic_year} Archive)`
        : student.class_name,
      section: selectedSnapshot?.previous_section || student.section,
      parentName: student.parent_name,
      attendancePercentage: selectedSnapshot?.attendance_percentage || 0,
      overallPercentage: overallPercentage,
      marks: displayedMarks.map((m) => ({
        subject: m.subject,
        exam: m.exam_name,
        obtained: m.marks_obtained ?? m.obtained_marks ?? 0,
        max: m.max_marks,
        grade: m.grade,
      })),
      teacherName: selectedBatch?.promoted_by_name || 'Faculty Educator',
      institution: schoolBrand?.academy_name || student.academy_name || 'Academiq Academy',
      institutionLogo: schoolBrand?.academy_logo || student.academy_logo,
      accentColor: schoolBrand?.branding_accent_color,
      principalName: schoolBrand?.principal_name,
      principalSignaturePng: schoolBrand?.principal_signature_png,
      officialStampPng: schoolBrand?.official_stamp_png,
      watermarkText: selectedBatch
        ? `${selectedBatch.closing_academic_year} ARCHIVE`
        : schoolBrand?.watermark_text,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Award className="w-5 h-5 text-emerald-600" />
            <span>My Academic Marks &amp; Report Card</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Review term examination marks, previous session archives, and download official report cards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {archives.length > 0 && (
            <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5">
              <Archive className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
              <select
                id="select-student-marks-session"
                value={selectedArchiveId}
                onChange={(e) => setSelectedArchiveId(e.target.value)}
                className="text-xs font-semibold text-slate-800 bg-transparent focus:outline-none"
                aria-label="Academic session selector"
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

          <button
            id="download-student-report-card-pdf-btn"
            type="button"
            disabled={displayedMarks.length === 0}
            onClick={handleDownloadPDF}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center gap-2 shadow-xs transition-colors cursor-pointer shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Download Official PDF Card</span>
          </button>
        </div>
      </div>

      {selectedBatch && selectedSnapshot && (
        <div className="p-3.5 rounded-2xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2">
          <span>
            Viewing Archived Record: <strong>{selectedBatch.closing_academic_year}</strong> ·{' '}
            <strong>{selectedSnapshot.previous_class}</strong> →{' '}
            <strong>{selectedSnapshot.new_class}</strong> ({selectedSnapshot.decision})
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

      {/* Overview Card */}
      <div className="glass-hero-teacher p-6 rounded-3xl text-white flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-bold text-indigo-200 uppercase tracking-wider block">
            {selectedBatch
              ? `${selectedBatch.closing_academic_year} Archived Standing`
              : 'Overall Academic Standing'}
          </span>
          <div className="text-3xl font-black font-mono tabular-nums mt-1 flex items-baseline gap-2">
            <span>{displayedMarks.length > 0 ? `${overallPercentage}%` : 'N/A'}</span>
            {displayedMarks.length > 0 && (
              <span className="text-sm font-semibold text-indigo-200">
                ({totalObtained} / {totalMax} Marks)
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <span className="text-xs text-indigo-200 font-medium block">Letter Grade</span>
            <span className="text-2xl font-black text-amber-400">{letterGrade}</span>
          </div>
        </div>
      </div>

      {/* Marks Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
                <th className="py-3 px-4">Examination</th>
                <th className="py-3 px-4">Subject</th>
                <th className="py-3 px-4">Marks Obtained</th>
                <th className="py-3 px-4">Percentage</th>
                <th className="py-3 px-4">Grade</th>
                <th className="py-3 px-4">Teacher Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Loading academic records...
                  </td>
                </tr>
              ) : displayedMarks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No academic marks published in this session yet.
                  </td>
                </tr>
              ) : (
                displayedMarks.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="py-3.5 px-4 font-semibold text-slate-900">{m.exam_name}</td>
                    <td className="py-3.5 px-4 font-medium text-slate-700">{m.subject}</td>
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                      {m.marks_obtained ?? m.obtained_marks ?? 0} / {m.max_marks}
                    </td>
                    <td className="py-3.5 px-4 font-bold text-indigo-700">{m.percentage}%</td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                        {m.grade}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-500">{m.remarks || '—'}</td>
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
