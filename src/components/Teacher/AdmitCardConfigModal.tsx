import React, { useEffect, useState } from 'react';
import { IdCard, Plus, Trash2, Download, Save, X, CheckCircle2 } from 'lucide-react';
import { api } from '../../services/api';
import { ALL_CLASSES } from '../../constants/academic';
import { AdmitCardConfig, AdmitCardScheduleRow, StudentProfile, TeacherProfile } from '../../types';
import { generateAdmitCardPDF, generateStudentIdCardsPDF } from '../../utils/cardPdfExport';

interface AdmitCardConfigModalProps {
  students: StudentProfile[];
  teacher: TeacherProfile | null;
  onClose: () => void;
}

export const AdmitCardConfigModal: React.FC<AdmitCardConfigModalProps> = ({
  students,
  teacher,
  onClose,
}) => {
  const [configs, setConfigs] = useState<AdmitCardConfig[]>([]);
  const [examName, setExamName] = useState('Annual Examination 2026');
  const [className, setClassName] = useState('All Classes');
  const [centerName, setCenterName] = useState(teacher?.academy_name || teacher?.institution || '');
  const [reportingTime, setReportingTime] = useState('09:00 AM');
  const [instructions, setInstructions] = useState(
    'Carry this printed Admit Card along with your School ID Card. Arrive 30 minutes prior to reporting time.'
  );
  const [schedule, setSchedule] = useState<AdmitCardScheduleRow[]>([
    { subject: 'Mathematics', date: '2026-12-15', time: '09:30 AM - 12:30 PM' },
    { subject: 'Science', date: '2026-12-17', time: '09:30 AM - 12:30 PM' },
  ]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const schoolBrand = {
    academy_name: teacher?.academy_name || teacher?.institution || 'Academiq School',
    academy_code: teacher?.academy_code,
    academy_logo: teacher?.academy_logo,
    principal_name: teacher?.school_profile?.principal_name,
    contact_phone: teacher?.school_profile?.contact_phone || teacher?.phone,
    address: [teacher?.school_profile?.address, teacher?.school_profile?.city_state]
      .filter(Boolean)
      .join(', '),
    branding_accent_color: teacher?.school_profile?.branding_accent_color,
    principal_signature_png: teacher?.school_profile?.principal_signature_png,
    official_stamp_png: teacher?.school_profile?.official_stamp_png,
    watermark_text: teacher?.school_profile?.watermark_text,
  };

  useEffect(() => {
    api.teacher
      .getAdmitCardConfigs()
      .then((list) => {
        if (Array.isArray(list)) {
          setConfigs(list);
          if (list[0]) {
            setExamName(list[0].exam_name);
            setClassName(list[0].class_name);
            setCenterName(list[0].center_name || schoolBrand.academy_name);
            setReportingTime(list[0].reporting_time || '09:00 AM');
            if (list[0].instructions) setInstructions(list[0].instructions);
            if (list[0].schedule?.length) setSchedule(list[0].schedule);
          }
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const saved = await api.teacher.saveAdmitCardConfig({
        exam_name: examName,
        class_name: className,
        center_name: centerName,
        reporting_time: reportingTime,
        instructions,
        schedule,
      });
      setConfigs((prev) => [saved, ...prev.filter((c) => c.id !== saved.id)]);
      setStatusMsg('Admit card exam schedule published to target students.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save admit card schedule.');
    } finally {
      setSaving(false);
    }
  };

  const targetStudents = students.filter(
    (s) =>
      s.is_active &&
      (className === 'All Classes' ||
        (s.class_name || '').trim().toLowerCase() === className.trim().toLowerCase())
  );

  const handlePrintSelectedAdmitCard = async () => {
    const target =
      targetStudents.find((s) => s.id === selectedStudentId) || targetStudents[0];
    if (!target) {
      setErrorMsg('No active students found matching the selected class.');
      return;
    }
    await generateAdmitCardPDF({
      student: target,
      school: schoolBrand,
      exam_name: examName,
      center_name: centerName,
      reporting_time: reportingTime,
      instructions,
      schedule,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-md p-4 overflow-y-auto">
      <div className="w-full max-w-3xl glass-modal rounded-2xl overflow-hidden my-6 animate-in fade-in zoom-in-95">
        <div className="p-5 bg-gradient-to-r from-indigo-800 to-indigo-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <IdCard className="w-5 h-5 text-emerald-300" />
            <div>
              <h3 className="text-base font-bold">Student ID Cards & Exam Admit Cards</h3>
              <p className="text-xs text-indigo-200 mt-0.5">
                Print batch Student ID cards or configure Exam Date Sheets for student Admit Cards.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-indigo-200 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Quick Batch ID Card Export */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-bold text-slate-900">Batch Printable Student ID Cards PDF</h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Exports verified ID cards (8 cards per A4 page) for {targetStudents.length} active student(s).
              </p>
            </div>
            <button
              type="button"
              disabled={targetStudents.length === 0}
              onClick={() => generateStudentIdCardsPDF(targetStudents, schoolBrand)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50 shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Print All ID Cards PDF
            </button>
          </div>

          {statusMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700">
              {errorMsg}
            </div>
          )}

          {/* Exam Admit Card Config Form */}
          <form onSubmit={handleSaveConfig} className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Exam Admit Card & Date Sheet Setup
            </h4>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Exam Name *</label>
                <input
                  type="text"
                  required
                  value={examName}
                  onChange={(e) => setExamName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Target Class</label>
                <select
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
                >
                  <option value="All Classes">All Classes</option>
                  {ALL_CLASSES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Exam Center</label>
                <input
                  type="text"
                  value={centerName}
                  onChange={(e) => setCenterName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Reporting Time</label>
                <input
                  type="text"
                  value={reportingTime}
                  onChange={(e) => setReportingTime(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">Subject Date Sheet</label>
                <button
                  type="button"
                  onClick={() => setSchedule((prev) => [...prev, { subject: '', date: '', time: '09:30 AM' }])}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-bold"
                >
                  <Plus className="w-3 h-3" /> Add Paper
                </button>
              </div>
              {schedule.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    placeholder="Subject"
                    value={row.subject}
                    onChange={(e) =>
                      setSchedule((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, subject: e.target.value } : r))
                      )
                    }
                    className="col-span-5 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <input
                    type="date"
                    value={row.date}
                    onChange={(e) =>
                      setSchedule((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, date: e.target.value } : r))
                      )
                    }
                    className="col-span-3 px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="Time"
                    value={row.time}
                    onChange={(e) =>
                      setSchedule((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, time: e.target.value } : r))
                      )
                    }
                    className="col-span-3 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => setSchedule((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Hall Instructions</label>
              <textarea
                rows={2}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
              <div className="flex items-center gap-2">
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="px-2.5 py-2 text-xs border border-slate-300 rounded-xl bg-white max-w-[190px]"
                >
                  <option value="">First matching student...</option>
                  {targetStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (#{s.roll_number})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handlePrintSelectedAdmitCard}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  <Download className="w-3.5 h-3.5" />
                  Print Admit Card PDF
                </button>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-800 text-white text-xs font-bold hover:bg-indigo-900 transition-colors disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Publishing...' : `Publish Admit Cards (${configs.length} saved)`}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
