import React, { useState } from 'react';
import { Upload, FileSpreadsheet, Download, CheckCircle2, AlertCircle, X } from 'lucide-react';
import { api } from '../../services/api';
import { parseStudentCsv, downloadSafeCsv } from '../../utils/csvParser';

interface BulkCsvImportModalProps {
  onClose: () => void;
  onImported: () => void;
}

export const BulkCsvImportModal: React.FC<BulkCsvImportModalProps> = ({ onClose, onImported }) => {
  const [parsedRows, setParsedRows] = useState<Record<string, string>[]>([]);
  const [rawText, setRawText] = useState('');
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    created: Array<{ student: any; credentials: any }>;
    skipped: Array<{ row: number; name?: string; reason: string }>;
    message: string;
  } | null>(null);

  const handleDownloadSampleCsv = () => {
    downloadSafeCsv(
      'academiq_student_import_template',
      ['name', 'roll_number', 'class_name', 'section', 'batch_name', 'parent_name', 'parent_phone', 'email', 'phone'],
      [
        {
          name: 'Aarav Sharma',
          roll_number: '101',
          class_name: 'Class 10',
          section: 'A',
          batch_name: 'Morning Batch',
          parent_name: 'Rajesh Sharma',
          parent_phone: '9876543210',
          email: '',
          phone: '9876500001',
        },
        {
          name: 'Ananya Verma',
          roll_number: '102',
          class_name: 'Class 10',
          section: 'A',
          batch_name: 'Morning Batch',
          parent_name: 'Sunita Verma',
          parent_phone: '9876543211',
          email: '',
          phone: '9876500002',
        },
      ]
    );
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setResult(null);
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setRawText(content);
      const parsed = parseStudentCsv(content);
      if (parsed.rows.length === 0) {
        setError('Could not detect any student rows. Ensure the first line has headers like name, roll_number, class_name.');
      }
      setParsedRows(parsed.rows);
    };
    reader.readAsText(file);
  };

  const handleParseText = (txt: string) => {
    setRawText(txt);
    setError('');
    setResult(null);
    if (!txt.trim()) {
      setParsedRows([]);
      return;
    }
    const parsed = parseStudentCsv(txt);
    setParsedRows(parsed.rows);
  };

  const handleImport = async () => {
    if (parsedRows.length === 0) return;
    setImporting(true);
    setError('');
    try {
      const res = await api.teacher.bulkImportStudents(parsedRows);
      setResult(res);
      onImported();
    } catch (err: any) {
      setError(err?.message || 'Bulk CSV import failed.');
    } finally {
      setImporting(false);
    }
  };

  const handleExportCredentials = () => {
    if (!result?.created?.length) return;
    downloadSafeCsv(
      'imported_student_credentials',
      ['name', 'student_id', 'temporary_password', 'roll_number', 'class_name', 'section', 'email'],
      result.created.map((c) => c.credentials)
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-md p-4 overflow-y-auto">
      <div className="w-full max-w-3xl glass-modal rounded-2xl overflow-hidden my-6 animate-in fade-in zoom-in-95">
        <div className="p-5 bg-gradient-to-r from-indigo-800 to-indigo-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-emerald-300" />
            <div>
              <h3 className="text-base font-bold">Bulk CSV Student Import</h3>
              <p className="text-xs text-indigo-200 mt-0.5">
                Import up to 200 students at once with auto-generated Student IDs & temporary passwords.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-indigo-200 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {result ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div>
                    <p className="text-sm font-bold">{result.message}</p>
                    <p className="text-xs text-emerald-700">
                      {result.created.length} accounts created • {result.skipped.length} rows skipped
                    </p>
                  </div>
                </div>
                {result.created.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportCredentials}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Credentials CSV
                  </button>
                )}
              </div>

              {result.created.length > 0 && (
                <div className="border border-slate-200 rounded-xl overflow-x-auto max-h-60">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2 px-3">Student</th>
                        <th className="py-2 px-3">Class / Roll</th>
                        <th className="py-2 px-3">Student ID</th>
                        <th className="py-2 px-3">Temp Password</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {result.created.map((item, idx) => (
                        <tr key={idx}>
                          <td className="py-2 px-3 font-semibold text-slate-900">{item.credentials.name}</td>
                          <td className="py-2 px-3 text-slate-600">
                            {item.credentials.class_name}-{item.credentials.section} (#{item.credentials.roll_number})
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-indigo-700">{item.credentials.student_id}</td>
                          <td className="py-2 px-3 font-mono font-bold text-emerald-700">
                            {item.credentials.temporary_password}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {result.skipped.length > 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-1 text-xs text-amber-900">
                  <p className="font-bold">Skipped Rows:</p>
                  {result.skipped.map((sk, idx) => (
                    <p key={idx} className="text-[11px]">
                      Row {sk.row} {sk.name ? `(${sk.name})` : ''}: {sk.reason}
                    </p>
                  ))}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-xs text-slate-600">
                  Required columns: <strong>name</strong>, <strong>roll_number</strong>, <strong>class_name</strong>. Optional: section, batch_name, parent_name, parent_phone, email, phone.
                </div>
                <button
                  type="button"
                  onClick={handleDownloadSampleCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Sample CSV Template
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-slate-300 rounded-2xl bg-slate-50/70 hover:bg-indigo-50/40 hover:border-indigo-400 transition-colors cursor-pointer text-center">
                  <Upload className="w-6 h-6 text-indigo-600 mb-2" />
                  <span className="text-xs font-bold text-slate-800">Upload .CSV File</span>
                  <span className="text-[11px] text-slate-500 mt-0.5">Select exported Excel/Google Sheet CSV</span>
                  <input type="file" accept=".csv,text/csv" onChange={handleFileChange} className="hidden" />
                </label>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Or Paste CSV Rows</label>
                  <textarea
                    rows={4}
                    value={rawText}
                    onChange={(e) => handleParseText(e.target.value)}
                    placeholder="name,roll_number,class_name,section,parent_name,parent_phone&#10;Rohan Das,105,Class 10,A,Suresh Das,9876543210"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {parsedRows.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-800">
                    Preview ({parsedRows.length} rows detected — showing first 8)
                  </p>
                  <div className="border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2 px-3">Name</th>
                          <th className="py-2 px-3">Roll</th>
                          <th className="py-2 px-3">Class</th>
                          <th className="py-2 px-3">Section</th>
                          <th className="py-2 px-3">Parent</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedRows.slice(0, 8).map((r, i) => (
                          <tr key={i}>
                            <td className="py-1.5 px-3 font-semibold">{r.name || '—'}</td>
                            <td className="py-1.5 px-3 font-mono">{r.roll_number || '—'}</td>
                            <td className="py-1.5 px-3">{r.class_name || '—'}</td>
                            <td className="py-1.5 px-3">{r.section || 'A'}</td>
                            <td className="py-1.5 px-3 text-slate-500">{r.parent_name || 'Guardian'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={parsedRows.length === 0 || importing}
                  onClick={handleImport}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold"
                >
                  {importing ? 'Importing...' : `Import ${parsedRows.length} Student(s)`}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
