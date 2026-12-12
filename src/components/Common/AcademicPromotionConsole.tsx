import React, { useEffect, useMemo, useState } from 'react';
import {
  GraduationCap,
  Archive,
  ArrowRight,
  CheckCircle2,
  ShieldAlert,
  Search,
  ChevronDown,
  ChevronUp,
  Download,
  RefreshCw,
  Users,
  CalendarCheck,
  Award,
  FileSpreadsheet,
  Building2,
} from 'lucide-react';
import { api } from '../../services/api';
import {
  AcademicArchiveBatch,
  ArchivedStudentAcademicSnapshot,
  PromotionDecision,
} from '../../types';
import {
  computeNextAcademicYear,
  getNextClassLabel,
  isGraduationTarget,
  PromotionExecutionDecisionInput,
  PromotionPreviewStudentRow,
} from '../../utils/promotionEngine';
import { generateStudentReportCardPDF } from '../../utils/pdfExport';

interface SchoolOption {
  academy_id: string;
  academy_name: string;
  academy_code?: string;
}

interface AcademicPromotionConsoleProps {
  mode: 'teacher' | 'admin';
  schools?: SchoolOption[];
  initialAcademyId?: string;
}

interface StudentDraftDecision {
  decision: PromotionDecision;
  to_class: string;
  new_section: string;
  new_roll_number: string;
}

export const AcademicPromotionConsole: React.FC<AcademicPromotionConsoleProps> = ({
  mode,
  schools = [],
  initialAcademyId,
}) => {
  const [activeTab, setActiveTab] = useState<'promote' | 'archives'>('promote');
  const [selectedAcademyId, setSelectedAcademyId] = useState<string>(
    initialAcademyId || schools[0]?.academy_id || ''
  );

  const [loading, setLoading] = useState(true);
  const [executing, setExecuting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Preview state
  const [academyName, setAcademyName] = useState('');
  const [canPromote, setCanPromote] = useState(true);
  const [eligibleClasses, setEligibleClasses] = useState<
    Array<{
      class_name: string;
      suggested_next_class: string;
      student_count: number;
      marks_count: number;
      attendance_count: number;
      test_results_count: number;
    }>
  >([]);
  const [students, setStudents] = useState<PromotionPreviewStudentRow[]>([]);
  const [archives, setArchives] = useState<AcademicArchiveBatch[]>([]);
  const [schoolBrand, setSchoolBrand] = useState<any | null>(null);

  // Form controls
  const [fromClass, setFromClass] = useState<string>('ALL');
  const [customToClass, setCustomToClass] = useState<string>('');
  const [closingYear, setClosingYear] = useState<string>('2025-2026');
  const [nextYear, setNextYear] = useState<string>('2026-2027');
  const [archiveAndReset, setArchiveAndReset] = useState<boolean>(true);
  const [deactivateGraduated, setDeactivateGraduated] = useState<boolean>(true);
  const [studentSearch, setStudentSearch] = useState('');
  const [draftDecisions, setDraftDecisions] = useState<Record<string, StudentDraftDecision>>({});

  // Archive inspector state
  const [archiveSearch, setArchiveSearch] = useState('');
  const [expandedBatchId, setExpandedBatchId] = useState<string | null>(null);
  const [inspectingSnapshot, setInspectingSnapshot] = useState<{
    batch: AcademicArchiveBatch;
    student: ArchivedStudentAcademicSnapshot;
  } | null>(null);
  const [snapshotTab, setSnapshotTab] = useState<'marks' | 'attendance' | 'tests' | 'badges'>('marks');

  useEffect(() => {
    if (mode === 'admin' && initialAcademyId) {
      setSelectedAcademyId(initialAcademyId);
    } else if (mode === 'admin' && !selectedAcademyId && schools.length > 0) {
      setSelectedAcademyId(schools[0].academy_id);
    }
  }, [mode, initialAcademyId, schools, selectedAcademyId]);

  const showStatus = (type: 'success' | 'error', text: string) => {
    setStatusMsg({ type, text });
    window.setTimeout(() => {
      setStatusMsg((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const loadData = async () => {
    if (mode === 'admin' && !selectedAcademyId) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      if (mode === 'teacher') {
        const [preview, spRes, archRes] = await Promise.all([
          api.teacher.getPromotionPreview(),
          api.teacher.getSchoolProfile().catch(() => null),
          api.teacher.getPromotionArchives().catch(() => ({ archives: [] })),
        ]);
        setAcademyName(preview.academy_name || 'Academy');
        setCanPromote(preview.can_promote !== false);
        setEligibleClasses(preview.eligible_classes || []);
        setStudents(preview.students || []);
        setArchives(archRes?.archives || preview.archives || []);
        if (spRes?.school_profile) setSchoolBrand(spRes.school_profile);
      } else {
        const [preview, archRes] = await Promise.all([
          api.superAdmin.getPromotionPreview(selectedAcademyId),
          api.superAdmin.getPromotionArchives(selectedAcademyId).catch(() => ({ archives: [] })),
        ]);
        setAcademyName(preview.academy_name || 'Selected School');
        setCanPromote(true);
        setEligibleClasses(preview.eligible_classes || []);
        setStudents(preview.students || []);
        setArchives(archRes?.archives || preview.archives || []);
      }
    } catch (err: any) {
      showStatus('error', err?.message || 'Unable to load promotion workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [mode, selectedAcademyId]);

  // Reset class overrides cleanly when changing source class
  useEffect(() => {
    if (fromClass === 'ALL') {
      setCustomToClass('');
    } else {
      const matched = eligibleClasses.find((c) => c.class_name === fromClass);
      setCustomToClass(matched?.suggested_next_class || getNextClassLabel(fromClass));
    }
    setConfirming(false);
  }, [fromClass, eligibleClasses]);

  // Populate draftDecisions when students load
  useEffect(() => {
    const map: Record<string, StudentDraftDecision> = {};
    for (const s of students) {
      map[s.student_doc_id] = {
        decision: s.default_decision,
        to_class: s.suggested_next_class,
        new_section: s.section,
        new_roll_number: s.roll_number,
      };
    }
    setDraftDecisions(map);
  }, [students]);

  const classScopedStudents = useMemo(() => {
    if (fromClass === 'ALL') return students;
    return students.filter((s) => s.class_name === fromClass);
  }, [students, fromClass]);

  const visibleStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return classScopedStudents;
    return classScopedStudents.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.student_id.toLowerCase().includes(q) ||
        s.roll_number.toLowerCase().includes(q) ||
        s.class_name.toLowerCase().includes(q)
    );
  }, [classScopedStudents, studentSearch]);

  const summaryCounts = useMemo(() => {
    let promote = 0;
    let retain = 0;
    let graduate = 0;
    let marksCount = 0;
    let attendanceCount = 0;

    for (const s of classScopedStudents) {
      const draft = draftDecisions[s.student_doc_id];
      const dec = draft?.decision || s.default_decision;
      if (dec === 'promote') promote += 1;
      else if (dec === 'graduate') graduate += 1;
      else retain += 1;

      marksCount += s.marks_count;
      attendanceCount += s.attendance_days;
    }

    return {
      total: classScopedStudents.length,
      promote,
      retain,
      graduate,
      marksCount,
      attendanceCount,
    };
  }, [classScopedStudents, draftDecisions]);

  const updateStudentDraft = (
    studentDocId: string,
    patch: Partial<StudentDraftDecision>
  ) => {
    setDraftDecisions((prev) => {
      const existing = prev[studentDocId] || {
        decision: 'promote',
        to_class: 'Class 2',
        new_section: 'A',
        new_roll_number: '1',
      };
      return {
        ...prev,
        [studentDocId]: { ...existing, ...patch },
      };
    });
  };

  const handleBulkDecision = (dec: PromotionDecision) => {
    setDraftDecisions((prev) => {
      const next = { ...prev };
      for (const s of classScopedStudents) {
        const cur = next[s.student_doc_id] || {
          decision: s.default_decision,
          to_class: s.suggested_next_class,
          new_section: s.section,
          new_roll_number: s.roll_number,
        };
        const resolvedToClass =
          dec === 'graduate'
            ? 'Graduated (Alumni)'
            : fromClass !== 'ALL' && customToClass.trim()
            ? customToClass.trim()
            : s.suggested_next_class;
        next[s.student_doc_id] = {
          ...cur,
          decision: dec,
          to_class: resolvedToClass,
        };
      }
      return next;
    });
  };

  const handleExecutePromotion = async () => {
    if (!canPromote) return;
    if (classScopedStudents.length === 0) {
      showStatus('error', 'No eligible active students found in the selected scope.');
      return;
    }

    setExecuting(true);
    try {
      const decisionsPayload: PromotionExecutionDecisionInput[] = classScopedStudents.map((s) => {
        const d = draftDecisions[s.student_doc_id];
        const targetClass =
          fromClass !== 'ALL' && customToClass.trim() && d?.decision !== 'graduate'
            ? customToClass.trim()
            : d?.to_class || s.suggested_next_class;
        return {
          student_doc_id: s.student_doc_id,
          decision: d?.decision || s.default_decision,
          to_class: targetClass,
          new_section: d?.new_section || s.section,
          new_roll_number: d?.new_roll_number || s.roll_number,
        };
      });

      const payload = {
        from_class: fromClass,
        to_class: fromClass !== 'ALL' ? customToClass.trim() || undefined : undefined,
        closing_academic_year: closingYear.trim() || '2025-2026',
        next_academic_year: nextYear.trim() || computeNextAcademicYear(closingYear),
        archive_and_reset_active: archiveAndReset,
        deactivate_graduated: deactivateGraduated,
        decisions: decisionsPayload,
      };

      const res =
        mode === 'teacher'
          ? await api.teacher.executePromotion(payload)
          : await api.superAdmin.executePromotion(selectedAcademyId, payload);

      setConfirming(false);
      showStatus(
        'success',
        res?.message || 'Academic promotion completed and previous records archived safely.'
      );
      await loadData();
      setActiveTab('archives');
      if (res?.batch?.id) {
        setExpandedBatchId(res.batch.id);
      }
    } catch (err: any) {
      showStatus('error', err?.message || 'Failed to complete academic promotion.');
    } finally {
      setExecuting(false);
    }
  };

  const filteredArchives = useMemo(() => {
    const q = archiveSearch.trim().toLowerCase();
    if (!q) return archives;
    return archives.filter((batch) => {
      if (
        batch.closing_academic_year.toLowerCase().includes(q) ||
        batch.next_academic_year.toLowerCase().includes(q) ||
        batch.from_class.toLowerCase().includes(q) ||
        batch.to_class.toLowerCase().includes(q) ||
        batch.academy_name.toLowerCase().includes(q)
      ) {
        return true;
      }
      return (batch.student_snapshots || []).some(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.student_id.toLowerCase().includes(q) ||
          s.roll_number.toLowerCase().includes(q)
      );
    });
  }, [archives, archiveSearch]);

  const handleDownloadArchivedPdf = (
    batch: AcademicArchiveBatch,
    snap: ArchivedStudentAcademicSnapshot
  ) => {
    generateStudentReportCardPDF({
      studentName: snap.name,
      studentId: snap.student_id,
      rollNumber: snap.roll_number,
      className: `${snap.previous_class} (${batch.closing_academic_year} Archive)`,
      section: snap.previous_section,
      parentName: 'Parent / Guardian',
      attendancePercentage: snap.attendance_percentage,
      overallPercentage: snap.overall_marks_percentage,
      marks: (snap.archived_marks || []).map((m) => ({
        subject: m.subject,
        exam: m.exam_name,
        obtained: m.marks_obtained ?? m.obtained_marks ?? 0,
        max: m.max_marks,
        grade: m.grade,
      })),
      teacherName: batch.promoted_by_name || 'Head Educator',
      institution: batch.academy_name || schoolBrand?.academy_name || academyName || 'Academiq Academy',
      institutionLogo: schoolBrand?.academy_logo,
      accentColor: schoolBrand?.branding_accent_color,
      principalName: schoolBrand?.principal_name,
      principalSignaturePng: schoolBrand?.principal_signature_png,
      officialStampPng: schoolBrand?.official_stamp_png,
      watermarkText: `${batch.closing_academic_year} ARCHIVE`,
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            <GraduationCap className="w-6 h-6 text-indigo-700" />
            <span>Academic Year Promotion &amp; Archives Engine</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Promote entire classes in one click while safely archiving marks, attendance, CBT scores, and badges per session.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'admin' && schools.length > 0 && (
            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-1.5">
              <Building2 className="w-4 h-4 text-indigo-700 shrink-0" />
              <select
                value={selectedAcademyId}
                onChange={(e) => setSelectedAcademyId(e.target.value)}
                className="text-xs font-semibold text-slate-800 bg-transparent focus:outline-none"
                aria-label="Select School for Promotion"
              >
                {schools.map((sc) => (
                  <option key={sc.academy_id} value={sc.academy_id}>
                    {sc.academy_name} {sc.academy_code ? `(${sc.academy_code})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="inline-flex p-1 rounded-xl bg-white/80 border border-slate-200">
            <button
              id="tab-promotion-workspace"
              type="button"
              onClick={() => setActiveTab('promote')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'promote' ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span>Promote Classes</span>
            </button>
            <button
              id="tab-promotion-archives"
              type="button"
              onClick={() => setActiveTab('archives')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'archives' ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Archive Vault ({archives.length})</span>
            </button>
          </div>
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
            className="text-xs font-bold opacity-75 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="glass-card rounded-2xl p-10 text-center text-xs font-medium text-slate-500">
          Loading class rosters &amp; historical archive records...
        </div>
      ) : activeTab === 'promote' ? (
        <div className="space-y-5">
          {!canPromote && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs font-medium flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                You are signed in as Co-Teacher / Subject Faculty. Only the Head Teacher or Academy Admin can run year-end class promotions. You can still review student readiness and inspect archived academic records.
              </span>
            </div>
          )}

          {/* Configuration Panel */}
          <div className="glass-card rounded-2xl p-5 border border-white/60 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {academyName ? `${academyName} · Promotion Batch Setup` : 'Promotion Batch Setup'}
                </h2>
                <p className="text-xs text-slate-500">
                  Select a single class (e.g., Class 9 → Class 10) or promote all eligible classes at once.
                </p>
              </div>
              <button
                type="button"
                onClick={loadData}
                className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 self-start cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Roster</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Source Class
                </label>
                <select
                  id="select-promotion-from-class"
                  value={fromClass}
                  onChange={(e) => setFromClass(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-900"
                >
                  <option value="ALL">
                    All Eligible Classes ({students.length} students)
                  </option>
                  {eligibleClasses.map((cls) => (
                    <option key={cls.class_name} value={cls.class_name}>
                      {cls.class_name} → {cls.suggested_next_class} ({cls.student_count})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Destination Class
                </label>
                {fromClass === 'ALL' ? (
                  <div className="w-full px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs font-medium text-slate-600">
                    Auto Next Class per Student
                  </div>
                ) : (
                  <input
                    id="input-promotion-to-class"
                    type="text"
                    value={customToClass}
                    onChange={(e) => setCustomToClass(e.target.value)}
                    placeholder="e.g., Class 10"
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-900"
                  />
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Closing Session (Archive As)
                </label>
                <input
                  id="input-closing-academic-year"
                  type="text"
                  value={closingYear}
                  onChange={(e) => {
                    const val = e.target.value;
                    setClosingYear(val);
                    setNextYear(computeNextAcademicYear(val));
                  }}
                  placeholder="2025-2026"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-900 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  New Academic Year
                </label>
                <input
                  id="input-next-academic-year"
                  type="text"
                  value={nextYear}
                  onChange={(e) => setNextYear(e.target.value)}
                  placeholder="2026-2027"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-900 font-mono"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4 pt-1 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  id="chk-archive-and-reset"
                  type="checkbox"
                  checked={archiveAndReset}
                  onChange={(e) => setArchiveAndReset(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-700"
                />
                <span>
                  Archive &amp; clear current marks, attendance &amp; CBT results so the new session starts fresh
                </span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deactivateGraduated}
                  onChange={(e) => setDeactivateGraduated(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-700"
                />
                <span>Mark Class 12 Alumni inactive after graduation</span>
              </label>
            </div>
          </div>

          {/* Pre-Promotion Impact KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="glass-card rounded-2xl p-4 border border-white/60">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
                Students in Batch
              </span>
              <span className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1 block">
                {summaryCounts.total}
              </span>
              <span className="text-[11px] text-slate-500">
                {summaryCounts.promote} promote · {summaryCounts.retain} retain · {summaryCounts.graduate} graduate
              </span>
            </div>

            <div className="glass-card rounded-2xl p-4 border border-white/60">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
                Marks Safely Archived
              </span>
              <span className="text-2xl font-extrabold text-indigo-800 tabular-nums mt-1 block">
                {summaryCounts.marksCount}
              </span>
              <span className="text-[11px] text-slate-500">Saved under {closingYear}</span>
            </div>

            <div className="glass-card rounded-2xl p-4 border border-white/60">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
                Attendance Logs Archived
              </span>
              <span className="text-2xl font-extrabold text-emerald-800 tabular-nums mt-1 block">
                {summaryCounts.attendanceCount}
              </span>
              <span className="text-[11px] text-slate-500">Preserved for student history</span>
            </div>

            <div className="glass-card rounded-2xl p-4 border border-white/60 flex flex-col justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
                Active Session Reset
              </span>
              <span className="text-sm font-bold text-slate-900 mt-1">
                {archiveAndReset ? 'Clean Slate New Session' : 'Keep Active Records Copy'}
              </span>
              <span className="text-[11px] text-slate-500">Archives always preserved</span>
            </div>
          </div>

          {/* Student Readiness & Override Table */}
          <div className="bg-white/95 rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Filter students by name, ID, roll..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-500">Bulk Action:</span>
                <button
                  type="button"
                  onClick={() => handleBulkDecision('promote')}
                  className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-[11px] font-semibold cursor-pointer"
                >
                  Promote All
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkDecision('retain')}
                  className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-100 text-[11px] font-semibold cursor-pointer"
                >
                  Retain All
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Current Class</th>
                    <th className="py-3 px-4">Marks / CBT</th>
                    <th className="py-3 px-4">Attendance</th>
                    <th className="py-3 px-4">Decision</th>
                    <th className="py-3 px-4">Target Class &amp; Section</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleStudents.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        No eligible active students found in this selection.
                      </td>
                    </tr>
                  ) : (
                    visibleStudents.map((stu) => {
                      const draft = draftDecisions[stu.student_doc_id] || {
                        decision: stu.default_decision,
                        to_class: stu.suggested_next_class,
                        new_section: stu.section,
                        new_roll_number: stu.roll_number,
                      };
                      const displayTargetClass =
                        draft.decision === 'retain'
                          ? stu.class_name
                          : draft.decision === 'graduate'
                          ? 'Graduated (Alumni)'
                          : fromClass !== 'ALL' && customToClass.trim()
                          ? customToClass.trim()
                          : draft.to_class;

                      return (
                        <tr key={stu.student_doc_id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">{stu.name}</div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {stu.student_id} · Roll #{stu.roll_number}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-700">
                            {stu.class_name} · Sec {stu.section}
                          </td>
                          <td className="py-3 px-4 tabular-nums">
                            <span className="font-bold text-slate-900">
                              {stu.marks_count > 0 ? `${stu.overall_marks_percentage}% (${stu.overall_letter_grade})` : '—'}
                            </span>
                            <span className="block text-[11px] text-slate-500">
                              {stu.marks_count} marks · CBT {stu.cbt_count > 0 ? `${stu.cbt_avg_percentage}%` : '—'}
                            </span>
                          </td>
                          <td className="py-3 px-4 tabular-nums">
                            <span className="font-bold text-emerald-800">
                              {stu.attendance_days > 0 ? `${stu.attendance_percentage}%` : '—'}
                            </span>
                            <span className="block text-[11px] text-slate-500">
                              {stu.attendance_days} days logged
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <select
                              value={draft.decision}
                              disabled={!canPromote}
                              onChange={(e) => {
                                const nextDec = e.target.value as PromotionDecision;
                                updateStudentDraft(stu.student_doc_id, {
                                  decision: nextDec,
                                  to_class:
                                    nextDec === 'graduate'
                                      ? 'Graduated (Alumni)'
                                      : isGraduationTarget(stu.suggested_next_class)
                                      ? getNextClassLabel(stu.class_name)
                                      : stu.suggested_next_class,
                                });
                              }}
                              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                                draft.decision === 'promote'
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                  : draft.decision === 'graduate'
                                  ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                                  : 'bg-amber-50 border-amber-200 text-amber-900'
                              }`}
                            >
                              <option value="promote">Promote</option>
                              <option value="retain">Retain (Same Class)</option>
                              <option value="graduate">Graduate (Alumni)</option>
                            </select>
                          </td>
                          <td className="py-3 px-4">
                            {draft.decision === 'promote' ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  disabled={!canPromote || fromClass !== 'ALL'}
                                  value={displayTargetClass}
                                  onChange={(e) =>
                                    updateStudentDraft(stu.student_doc_id, { to_class: e.target.value })
                                  }
                                  className="w-24 px-2 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-800 disabled:bg-slate-100"
                                />
                                <input
                                  type="text"
                                  disabled={!canPromote}
                                  value={draft.new_section}
                                  onChange={(e) =>
                                    updateStudentDraft(stu.student_doc_id, { new_section: e.target.value })
                                  }
                                  className="w-12 px-2 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-800 text-center"
                                  title="Section"
                                />
                              </div>
                            ) : (
                              <span className="text-xs font-semibold text-slate-600">
                                {displayTargetClass}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Execution Footer */}
            {canPromote && classScopedStudents.length > 0 && (
              <div className="p-4 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                {!confirming ? (
                  <>
                    <div className="text-xs text-slate-600">
                      Ready to promote <strong>{summaryCounts.promote}</strong>, graduate{' '}
                      <strong>{summaryCounts.graduate}</strong>, and retain{' '}
                      <strong>{summaryCounts.retain}</strong> student(s) into{' '}
                      <strong className="font-mono">{nextYear}</strong>.
                    </div>
                    <button
                      id="btn-review-execute-promotion"
                      type="button"
                      onClick={() => setConfirming(true)}
                      className="px-5 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold flex items-center gap-2 shadow-xs cursor-pointer shrink-0"
                    >
                      <GraduationCap className="w-4 h-4" />
                      <span>Promote Class &amp; Archive {closingYear}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-indigo-50 border border-indigo-200">
                    <div className="text-xs text-indigo-950 font-medium">
                      Confirm 1-click promotion? <strong>{summaryCounts.marksCount} marks</strong> and{' '}
                      <strong>{summaryCounts.attendanceCount} attendance records</strong> will be safely stored in{' '}
                      <span className="font-mono font-bold">{closingYear}</span> archives.
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={executing}
                        onClick={() => setConfirming(false)}
                        className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        id="btn-confirm-execute-promotion"
                        type="button"
                        disabled={executing}
                        onClick={handleExecutePromotion}
                        className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{executing ? 'Archiving & Promoting...' : 'Confirm & Promote Now'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Tab 2: Archived Academic Years Vault */
        <div className="space-y-4">
          <div className="glass-card rounded-2xl p-4 border border-white/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={archiveSearch}
                onChange={(e) => setArchiveSearch(e.target.value)}
                placeholder="Search archived year (2025-2026), class, or student name..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-900"
              />
            </div>
            <span className="text-xs font-semibold text-slate-600 tabular-nums">
              {filteredArchives.length} archive batch(es)
            </span>
          </div>

          {filteredArchives.length === 0 ? (
            <div className="glass-card rounded-2xl p-10 text-center space-y-2 border border-white/60">
              <Archive className="w-8 h-8 text-slate-400 mx-auto" />
              <h3 className="text-sm font-bold text-slate-800">No Academic Year Archives Yet</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                When you run a class promotion at the end of an academic year, every student&apos;s marks, attendance, CBT results, and badges are stored here permanently.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredArchives.map((batch) => {
                const isExpanded = expandedBatchId === batch.id;
                return (
                  <div
                    key={batch.id}
                    className="bg-white/95 rounded-2xl border border-slate-200 shadow-2xs overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedBatchId(isExpanded ? null : batch.id)}
                      className="w-full p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-slate-900">
                            {batch.from_class} → {batch.to_class}
                          </span>
                          <span className="text-xs font-mono font-bold text-indigo-800 bg-indigo-50 px-2 py-0.5 rounded-md">
                            {batch.closing_academic_year} → {batch.next_academic_year}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                          {batch.academy_name} · Promoted by {batch.promoted_by_name} ·{' '}
                          {new Date(batch.promoted_at).toLocaleDateString()} ·{' '}
                          {batch.promoted_count} promoted, {batch.retained_count} retained,{' '}
                          {batch.graduated_count} graduated
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 text-xs font-semibold text-indigo-700">
                        <span>{batch.total_processed} records</span>
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-slate-200 p-4 space-y-4 bg-slate-50/40">
                        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
                              <tr>
                                <th className="py-2.5 px-3.5">Student</th>
                                <th className="py-2.5 px-3.5">Transition</th>
                                <th className="py-2.5 px-3.5">Marks</th>
                                <th className="py-2.5 px-3.5">Attendance</th>
                                <th className="py-2.5 px-3.5">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {batch.student_snapshots.map((snap) => (
                                <tr key={snap.student_doc_id} className="hover:bg-slate-50">
                                  <td className="py-2.5 px-3.5">
                                    <div className="font-bold text-slate-900">{snap.name}</div>
                                    <div className="text-[11px] text-slate-500 font-mono">
                                      {snap.student_id} · Roll #{snap.roll_number}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3.5 text-slate-700">
                                    <span className="font-semibold">{snap.previous_class}</span> →{' '}
                                    <span className="font-bold text-emerald-800">{snap.new_class}</span>
                                    <span className="block text-[11px] text-slate-500 capitalize">
                                      {snap.decision}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3.5 tabular-nums">
                                    <span className="font-bold text-slate-900">
                                      {snap.archived_marks.length > 0
                                        ? `${snap.overall_marks_percentage}% (${snap.overall_letter_grade})`
                                        : '—'}
                                    </span>
                                    <span className="block text-[11px] text-slate-500">
                                      {snap.archived_marks.length} exams · {snap.archived_test_results.length} CBT
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3.5 tabular-nums">
                                    <span className="font-bold text-emerald-800">
                                      {snap.total_attendance_days > 0
                                        ? `${snap.attendance_percentage}%`
                                        : '—'}
                                    </span>
                                    <span className="block text-[11px] text-slate-500">
                                      P:{snap.present_days} · A:{snap.absent_days} · L:{snap.late_days}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setInspectingSnapshot({ batch, student: snap });
                                          setSnapshotTab('marks');
                                        }}
                                        className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 hover:bg-indigo-100 text-[11px] font-semibold cursor-pointer"
                                      >
                                        Inspect Records
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDownloadArchivedPdf(batch, snap)}
                                        className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Download className="w-3 h-3" />
                                        <span>PDF Card</span>
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* Snapshot Detail Drawer */}
                        {inspectingSnapshot && inspectingSnapshot.batch.id === batch.id && (
                          <div className="rounded-2xl bg-white border border-indigo-200 p-4 space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200">
                              <div>
                                <h3 className="text-sm font-bold text-slate-900">
                                  {inspectingSnapshot.student.name} — {batch.closing_academic_year} Archived Dossier
                                </h3>
                                <p className="text-xs text-slate-500">
                                  {inspectingSnapshot.student.previous_class} (Sec{' '}
                                  {inspectingSnapshot.student.previous_section}) · Overall{' '}
                                  {inspectingSnapshot.student.overall_marks_percentage}% · Attendance{' '}
                                  {inspectingSnapshot.student.attendance_percentage}%
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setInspectingSnapshot(null)}
                                className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer self-start"
                              >
                                Close Inspector
                              </button>
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                              {(
                                [
                                  { id: 'marks', label: `Marks (${inspectingSnapshot.student.archived_marks.length})`, icon: FileSpreadsheet },
                                  { id: 'attendance', label: `Attendance (${inspectingSnapshot.student.archived_attendance.length})`, icon: CalendarCheck },
                                  { id: 'tests', label: `CBT Tests (${inspectingSnapshot.student.archived_test_results.length})`, icon: Users },
                                  { id: 'badges', label: `Badges (${inspectingSnapshot.student.archived_badges.length})`, icon: Award },
                                ] as const
                              ).map((t) => {
                                const Icon = t.icon;
                                return (
                                  <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => setSnapshotTab(t.id)}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                                      snapshotTab === t.id
                                        ? 'bg-indigo-700 text-white'
                                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                    }`}
                                  >
                                    <Icon className="w-3.5 h-3.5" />
                                    <span>{t.label}</span>
                                  </button>
                                );
                              })}
                            </div>

                            {snapshotTab === 'marks' && (
                              <div className="overflow-x-auto">
                                {inspectingSnapshot.student.archived_marks.length === 0 ? (
                                  <p className="text-xs text-slate-500 py-4">No exam marks were recorded in this session.</p>
                                ) : (
                                  <table className="w-full text-left text-xs">
                                    <thead className="bg-slate-50 text-slate-500 font-bold">
                                      <tr>
                                        <th className="py-2 px-3">Exam</th>
                                        <th className="py-2 px-3">Subject</th>
                                        <th className="py-2 px-3">Score</th>
                                        <th className="py-2 px-3">Grade</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {inspectingSnapshot.student.archived_marks.map((m) => (
                                        <tr key={m.id}>
                                          <td className="py-2 px-3 font-semibold">{m.exam_name}</td>
                                          <td className="py-2 px-3">{m.subject}</td>
                                          <td className="py-2 px-3 font-mono tabular-nums">
                                            {m.marks_obtained ?? m.obtained_marks ?? 0} / {m.max_marks} ({m.percentage}%)
                                          </td>
                                          <td className="py-2 px-3 font-bold">{m.grade}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                )}
                              </div>
                            )}

                            {snapshotTab === 'attendance' && (
                              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                                {inspectingSnapshot.student.archived_attendance.length === 0 ? (
                                  <p className="text-xs text-slate-500 py-4">No attendance logs in this archive.</p>
                                ) : (
                                  <table className="w-full text-left text-xs">
                                    <thead className="bg-slate-50 text-slate-500 font-bold">
                                      <tr>
                                        <th className="py-2 px-3">Date</th>
                                        <th className="py-2 px-3">Status</th>
                                        <th className="py-2 px-3">Remarks</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {inspectingSnapshot.student.archived_attendance.map((a) => (
                                        <tr key={a.id}>
                                          <td className="py-2 px-3 font-mono">{a.date}</td>
                                          <td className="py-2 px-3 capitalize font-semibold">{a.status}</td>
                                          <td className="py-2 px-3 text-slate-500">{a.remarks || '—'}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                )}
                              </div>
                            )}

                            {snapshotTab === 'tests' && (
                              <div className="space-y-2">
                                {inspectingSnapshot.student.archived_test_results.length === 0 ? (
                                  <p className="text-xs text-slate-500 py-2">No CBT test results archived.</p>
                                ) : (
                                  inspectingSnapshot.student.archived_test_results.map((r) => (
                                    <div
                                      key={r.id}
                                      className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs"
                                    >
                                      <span className="font-semibold text-slate-800">
                                        {r.test_title || r.test_id}
                                      </span>
                                      <span className="font-mono font-bold text-indigo-800 tabular-nums">
                                        {r.marks_obtained ?? r.score_obtained ?? 0} / {r.max_marks ?? r.total_marks ?? 100} ({r.percentage}%)
                                      </span>
                                    </div>
                                  ))
                                )}
                              </div>
                            )}

                            {snapshotTab === 'badges' && (
                              <div className="space-y-2">
                                {inspectingSnapshot.student.archived_badges.length === 0 ? (
                                  <p className="text-xs text-slate-500 py-2">No active badges archived for this session.</p>
                                ) : (
                                  inspectingSnapshot.student.archived_badges.map((b) => (
                                    <div
                                      key={b.id}
                                      className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200 flex items-center justify-between text-xs"
                                    >
                                      <span className="font-semibold text-slate-900">
                                        {b.badge_title} — {b.reason}
                                      </span>
                                      <span className="text-[11px] text-slate-600">{b.scope}</span>
                                    </div>
                                  ))
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
