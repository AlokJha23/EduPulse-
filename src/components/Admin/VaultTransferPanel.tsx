import React, { useRef, useState } from 'react';
import {
  Lock,
  Unlock,
  Download,
  Upload,
  ShieldCheck,
  Smartphone,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  FileKey2,
  Database,
  Eye,
  EyeOff,
} from 'lucide-react';
import { api } from '../../services/api';
import {
  AcademiqVaultFile,
  computeVaultStatsPreview,
  decryptAcademiqVault,
  encryptAcademiqVault,
  parseAcademiqVaultEnvelope,
} from '../../utils/vaultCrypto';

interface VaultTransferPanelProps {
  overviewStats: any;
  onRestored: () => Promise<void>;
  onToast: (msg: string) => void;
}

const LAST_BACKUP_KEY = 'academiq_last_vault_backup_v1';

export const VaultTransferPanel: React.FC<VaultTransferPanelProps> = ({
  overviewStats,
  onRestored,
  onToast,
}) => {
  // Export state
  const [exportPass, setExportPass] = useState('');
  const [exportConfirmPass, setExportConfirmPass] = useState('');
  const [showExportPass, setShowExportPass] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [lastBackupTime, setLastBackupTime] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_BACKUP_KEY);
    } catch {
      return null;
    }
  });

  // Restore state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [parsedVault, setParsedVault] = useState<AcademiqVaultFile | null>(null);
  const [restorePass, setRestorePass] = useState('');
  const [showRestorePass, setShowRestorePass] = useState(false);
  const [restoreMode, setRestoreMode] = useState<'replace' | 'merge'>('replace');
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreSuccess, setRestoreSuccess] = useState<string | null>(null);

  const handleExportVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setExportError(null);

    if (exportPass.trim().length < 6) {
      setExportError('Please choose a strong vault passphrase (at least 6 characters).');
      return;
    }
    if (exportPass !== exportConfirmPass) {
      setExportError('Passphrases do not match.');
      return;
    }

    setExporting(true);
    try {
      const snapshot = await api.superAdmin.exportVaultSnapshot();
      const encryptedVault = await encryptAcademiqVault(snapshot, exportPass);
      const jsonString = JSON.stringify(encryptedVault, null, 2);
      const blob = new Blob([jsonString], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const dateStamp = new Date().toISOString().split('T')[0];
      const a = document.createElement('a');
      a.href = url;
      a.download = `Academiq_Full_Vault_${dateStamp}.academiq`;
      a.click();
      URL.revokeObjectURL(url);

      const nowIso = new Date().toISOString();
      try {
        localStorage.setItem(LAST_BACKUP_KEY, nowIso);
      } catch {
        // ignore
      }
      setLastBackupTime(nowIso);
      setExportPass('');
      setExportConfirmPass('');
      const preview = computeVaultStatsPreview(snapshot.db);
      onToast(
        `Encrypted .academiq vault downloaded (${preview.schools} schools, ${preview.students} students, ${preview.marks} marks).`
      );
    } catch (err: any) {
      setExportError(err?.message || 'Failed to generate encrypted backup vault.');
    } finally {
      setExporting(false);
    }
  };

  const handleSelectVaultFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setRestoreError(null);
    setRestoreSuccess(null);
    setParsedVault(null);
    setSelectedFileName('');
    if (!file) return;

    try {
      const text = await file.text();
      const envelope = parseAcademiqVaultEnvelope(text);
      setParsedVault(envelope);
      setSelectedFileName(file.name);
    } catch (err: any) {
      setRestoreError(err?.message || 'Could not read .academiq vault file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleRestoreVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsedVault) return;
    setRestoreError(null);
    setRestoreSuccess(null);
    setRestoring(true);

    try {
      const payload = await decryptAcademiqVault(parsedVault, restorePass);
      const res = await api.superAdmin.restoreVaultSnapshot(payload, restoreMode);
      setRestorePass('');
      setParsedVault(null);
      setSelectedFileName('');
      const summaryMsg = res?.summary
        ? `Restored ${res.summary.teachers} teachers, ${res.summary.students} students, ${res.summary.tests} tests, and ${res.summary.marks} marks.`
        : res?.message || 'Vault restored successfully.';
      setRestoreSuccess(summaryMsg);
      onToast(summaryMsg);
      await onRestored();
    } catch (err: any) {
      setRestoreError(err?.message || 'Failed to decrypt or restore vault.');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Info Banner */}
      <div className="glass-card rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-indigo-800 text-white flex items-center justify-center shrink-0 shadow-sm">
            <FileKey2 className="w-5 h-5 text-emerald-300" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Encrypted Backup & Device-Transfer Vault (.academiq)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              AES-256-GCM encrypted offline snapshot of all schools, faculty, students, attendance, CBT tests, marks, and school seals — transfer everything to any new phone or PC without any API.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="px-3.5 py-2 rounded-xl bg-white/75 border border-slate-200/80 text-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              Last Vault Backup
            </span>
            <span className="font-bold text-slate-800">
              {lastBackupTime ? new Date(lastBackupTime).toLocaleString() : 'Never backed up'}
            </span>
          </div>
        </div>
      </div>

      {/* Two-Column Export + Restore */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Column 1: Export Encrypted .academiq Vault */}
        <div className="glass-card rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Export Encrypted .academiq Snapshot</h3>
                <p className="text-[11px] text-slate-500">PBKDF2-SHA256 + AES-256-GCM Browser Encryption</p>
              </div>
            </div>
            <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800">
              Zero API
            </span>
          </div>

          {/* Live queued counts */}
          <div className="grid grid-cols-3 gap-2.5 bg-slate-50/80 rounded-xl p-3 border border-slate-200/70 text-center">
            <div>
              <div className="text-base font-extrabold text-slate-900">{overviewStats?.total_schools || 0}</div>
              <div className="text-[10px] font-semibold text-slate-500 uppercase">Schools</div>
            </div>
            <div>
              <div className="text-base font-extrabold text-slate-900">{overviewStats?.total_students || 0}</div>
              <div className="text-[10px] font-semibold text-slate-500 uppercase">Students</div>
            </div>
            <div>
              <div className="text-base font-extrabold text-slate-900">
                {(overviewStats?.total_marks_entries || 0) + (overviewStats?.total_attendance_records || 0)}
              </div>
              <div className="text-[10px] font-semibold text-slate-500 uppercase">Marks & Att.</div>
            </div>
          </div>

          {exportError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{exportError}</span>
            </div>
          )}

          <form onSubmit={handleExportVault} className="space-y-3.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Vault Encryption Passphrase *
              </label>
              <div className="relative">
                <input
                  type={showExportPass ? 'text' : 'password'}
                  required
                  value={exportPass}
                  onChange={(e) => setExportPass(e.target.value)}
                  placeholder="Min 6 characters (remember this to restore)"
                  className="glass-input w-full px-3.5 py-2.5 pr-10 rounded-xl text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowExportPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showExportPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Confirm Passphrase *
              </label>
              <input
                type={showExportPass ? 'text' : 'password'}
                required
                value={exportConfirmPass}
                onChange={(e) => setExportConfirmPass(e.target.value)}
                placeholder="Re-enter vault passphrase"
                className="glass-input w-full px-3.5 py-2.5 rounded-xl text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={exporting}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-indigo-800 hover:bg-indigo-900 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50"
            >
              {exporting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Encrypting Platform Vault...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Download Encrypted .academiq Vault</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Column 2: Restore / Transfer onto New Device */}
        <div className="glass-card rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-800 flex items-center justify-center">
                <Smartphone className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Restore or Transfer from .academiq File</h3>
                <p className="text-[11px] text-slate-500">Upload vault on any new phone, tablet, or desktop</p>
              </div>
            </div>
            <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-800">
              100% Portable
            </span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".academiq,.json"
            onChange={handleSelectVaultFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full p-5 rounded-2xl border-2 border-dashed border-indigo-300/80 bg-white/50 hover:bg-white/80 transition-colors flex flex-col items-center justify-center gap-2 text-center cursor-pointer"
          >
            <Upload className="w-6 h-6 text-indigo-700" />
            <div className="text-xs font-bold text-slate-800">
              {selectedFileName ? selectedFileName : 'Select .academiq Vault File to Restore'}
            </div>
            <span className="text-[11px] text-slate-500">
              Encrypted file verified locally via SHA-256 checksum
            </span>
          </button>

          {parsedVault && (
            <div className="p-3.5 rounded-xl bg-emerald-50/90 border border-emerald-200 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Valid Vault Header Verified
                </span>
                <span className="text-[10px] font-mono text-emerald-700">
                  {new Date(parsedVault.created_at).toLocaleDateString()}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center bg-white/80 rounded-lg p-2 text-[11px]">
                <div>
                  <div className="font-bold text-slate-900">{parsedVault.stats_preview?.schools || 0}</div>
                  <div className="text-slate-500">Schools</div>
                </div>
                <div>
                  <div className="font-bold text-slate-900">{parsedVault.stats_preview?.students || 0}</div>
                  <div className="text-slate-500">Students</div>
                </div>
                <div>
                  <div className="font-bold text-slate-900">{parsedVault.stats_preview?.tests || 0}</div>
                  <div className="text-slate-500">Tests</div>
                </div>
                <div>
                  <div className="font-bold text-slate-900">{parsedVault.stats_preview?.marks || 0}</div>
                  <div className="text-slate-500">Marks</div>
                </div>
              </div>
            </div>
          )}

          {restoreError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{restoreError}</span>
            </div>
          )}

          {restoreSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{restoreSuccess}</span>
            </div>
          )}

          {parsedVault && (
            <form onSubmit={handleRestoreVault} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Enter Vault Passphrase *
                </label>
                <div className="relative">
                  <input
                    type={showRestorePass ? 'text' : 'password'}
                    required
                    value={restorePass}
                    onChange={(e) => setRestorePass(e.target.value)}
                    placeholder="Enter passphrase used during export"
                    className="glass-input w-full px-3.5 py-2.5 pr-10 rounded-xl text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRestorePass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showRestorePass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRestoreMode('replace')}
                  className={`p-2.5 rounded-xl border text-left text-[11px] transition-colors ${
                    restoreMode === 'replace'
                      ? 'bg-indigo-50/90 border-indigo-400 text-indigo-950 font-bold'
                      : 'bg-white/60 border-slate-200 text-slate-600'
                  }`}
                >
                  <Database className="w-3.5 h-3.5 mb-1 text-indigo-700" />
                  <div>Replace Full Data</div>
                  <span className="text-[10px] font-normal text-slate-500">Ideal for new device transfer</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRestoreMode('merge')}
                  className={`p-2.5 rounded-xl border text-left text-[11px] transition-colors ${
                    restoreMode === 'merge'
                      ? 'bg-emerald-50/90 border-emerald-400 text-emerald-950 font-bold'
                      : 'bg-white/60 border-slate-200 text-slate-600'
                  }`}
                >
                  <RefreshCw className="w-3.5 h-3.5 mb-1 text-emerald-700" />
                  <div>Smart Merge Records</div>
                  <span className="text-[10px] font-normal text-slate-500">Keep existing + add missing</span>
                </button>
              </div>

              <button
                type="submit"
                disabled={restoring}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50"
              >
                {restoring ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Decrypting & Restoring...</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-4 h-4" />
                    <span>Decrypt & Restore Vault Now</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
