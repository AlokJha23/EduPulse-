import React, { useEffect, useRef, useState } from 'react';
import {
  Palette,
  Stamp,
  PenTool,
  Upload,
  Trash2,
  Save,
  Sparkles,
  Check,
  RotateCcw,
} from 'lucide-react';
import { api } from '../../services/api';
import { readImageFileAsDataUrl } from '../../utils/imageUpload';
import {
  BRANDING_ACCENT_PRESETS,
  generateOfficialRoundStampDataUrl,
} from '../../utils/schoolBranding';

interface SchoolBrandingStudioProps {
  school: {
    academy_id: string;
    academy_name: string;
    academy_code?: string;
    academy_logo?: string;
    school_profile?: any;
  };
  onSaved: (updatedProfile: any) => void;
  onToast: (msg: string) => void;
}

export const SchoolBrandingStudio: React.FC<SchoolBrandingStudioProps> = ({
  school,
  onSaved,
  onToast,
}) => {
  const sp = school.school_profile || {};
  const [principalName, setPrincipalName] = useState(sp.principal_name || '');
  const [accentColor, setAccentColor] = useState(sp.branding_accent_color || '#59213e');
  const [watermarkText, setWatermarkText] = useState(
    sp.watermark_text || school.academy_code || ''
  );
  const [stampLabel, setStampLabel] = useState(sp.stamp_label || 'OFFICIAL SEAL');
  const [stampPng, setStampPng] = useState(sp.official_stamp_png || '');
  const [signaturePng, setSignaturePng] = useState(sp.principal_signature_png || '');
  const [penColor, setPenColor] = useState<'#1e293b' | '#1d4ed8'>('#1e293b');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Drawing Canvas refs
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);
  const hasDrawnRef = useRef(false);

  useEffect(() => {
    const nextSp = school.school_profile || {};
    setPrincipalName(nextSp.principal_name || '');
    setAccentColor(nextSp.branding_accent_color || '#59213e');
    setWatermarkText(nextSp.watermark_text || school.academy_code || '');
    setStampLabel(nextSp.stamp_label || 'OFFICIAL SEAL');
    setStampPng(nextSp.official_stamp_png || '');
    setSignaturePng(nextSp.principal_signature_png || '');
  }, [school.academy_id]);

  const getPointerPos = (
    e: React.PointerEvent<HTMLCanvasElement>,
    canvas: HTMLCanvasElement
  ) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getPointerPos(e, canvas);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    isDrawingRef.current = true;
    hasDrawnRef.current = true;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPointerPos(e, canvas);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = sigCanvasRef.current;
    if (canvas && hasDrawnRef.current) {
      setSignaturePng(canvas.toDataURL('image/png'));
    }
  };

  const handleClearCanvas = () => {
    const canvas = sigCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    hasDrawnRef.current = false;
    setSignaturePng('');
  };

  const handleUploadSignature = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await readImageFileAsDataUrl(file, 360);
      setSignaturePng(dataUrl);
    } catch (err: any) {
      setError(err?.message || 'Failed to read signature image.');
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadStamp = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await readImageFileAsDataUrl(file, 320);
      setStampPng(dataUrl);
    } catch (err: any) {
      setError(err?.message || 'Failed to read stamp image.');
    } finally {
      e.target.value = '';
    }
  };

  const handleGenerateRoundStamp = () => {
    const generated = generateOfficialRoundStampDataUrl({
      schoolName: school.academy_name,
      stampLabel: stampLabel || 'OFFICIAL SEAL',
      schoolCode: school.academy_code || 'VERIFIED',
      accentColor,
    });
    if (generated) {
      setStampPng(generated);
      onToast('Official round school seal generated cleanly.');
    }
  };

  const handleSaveBranding = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await api.superAdmin.updateSchoolBranding(school.academy_id, {
        principal_name: principalName.trim(),
        branding_accent_color: accentColor,
        principal_signature_png: signaturePng,
        official_stamp_png: stampPng,
        watermark_text: watermarkText.trim(),
        stamp_label: stampLabel.trim() || 'OFFICIAL SEAL',
      });
      onSaved(res?.school_profile);
      onToast(
        res?.message ||
          `Branding, seal & signature saved for ${school.academy_name}. All future PDFs will auto-apply it.`
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to save custom school branding.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-indigo-50/75 border border-indigo-200/70 rounded-xl p-4">
        <div>
          <h3 className="text-sm font-bold text-indigo-950 flex items-center gap-2">
            <Palette className="w-4 h-4 text-indigo-700" />
            <span>Custom Branding, Round Seal & Principal Signature Studio</span>
          </h3>
          <p className="text-[11px] text-indigo-800/80 mt-0.5">
            Automatically prints onto Student ID Cards, Exam Admit Cards, Marks Report Cards, and Parent Weekly PDFs for {school.academy_name}.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSaveBranding}
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-800 hover:bg-indigo-900 text-white text-xs font-bold shadow-xs transition-colors disabled:opacity-50 shrink-0"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving Studio...' : 'Save School Branding'}</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left: Accent Theme, Watermark & Round Stamp */}
        <div className="space-y-4">
          {/* Accent Color & Watermark */}
          <div className="p-4 rounded-xl bg-white/80 border border-slate-200/80 space-y-3">
            <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-indigo-700" />
              <span>1. Accent Theme & Document Watermark</span>
            </h4>

            <div className="flex flex-wrap items-center gap-2">
              {BRANDING_ACCENT_PRESETS.map((preset) => {
                const selected = accentColor.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setAccentColor(preset.hex)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-all ${
                      selected
                        ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-white/40 shrink-0"
                      style={{ backgroundColor: preset.hex }}
                    />
                    <span>{preset.label}</span>
                  </button>
                );
              })}

              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="w-5 h-5 rounded border-0 p-0 bg-transparent cursor-pointer"
                />
                <span>Custom ({accentColor})</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Principal / Authority Name
                </label>
                <input
                  type="text"
                  value={principalName}
                  onChange={(e) => setPrincipalName(e.target.value)}
                  placeholder="e.g. Dr. R.K. Sharma"
                  className="glass-input w-full px-3 py-2 rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  PDF Background Watermark
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={watermarkText}
                  onChange={(e) => setWatermarkText(e.target.value)}
                  placeholder="e.g. VERIFIED OFFICIAL"
                  className="glass-input w-full px-3 py-2 rounded-xl text-xs"
                />
              </div>
            </div>
          </div>

          {/* Official Round Stamp Studio */}
          <div className="p-4 rounded-xl bg-white/80 border border-slate-200/80 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Stamp className="w-3.5 h-3.5 text-emerald-700" />
                <span>2. Official Round School Seal / Stamp</span>
              </h4>
              {stampPng && (
                <button
                  type="button"
                  onClick={() => setStampPng('')}
                  className="text-[11px] text-rose-600 hover:underline flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  Remove
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="w-24 h-24 rounded-2xl border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0 overflow-hidden p-1.5">
                {stampPng ? (
                  <img src={stampPng} alt="Official Stamp" className="w-full h-full object-contain" />
                ) : (
                  <span className="text-[10px] text-slate-400 text-center">No Stamp Set</span>
                )}
              </div>

              <div className="flex-1 space-y-2.5 w-full">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                    Seal Bottom Text (for Auto-Generator)
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={stampLabel}
                    onChange={(e) => setStampLabel(e.target.value)}
                    placeholder="OFFICIAL SEAL"
                    className="glass-input w-full px-3 py-1.5 rounded-lg text-xs"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleGenerateRoundStamp}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                  >
                    <Sparkles className="w-3 h-3" />
                    Auto-Generate Round Seal
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold cursor-pointer">
                    <Upload className="w-3 h-3" />
                    Upload Stamp PNG
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleUploadStamp} className="hidden" />
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Principal Signature Pad + Live PDF Header/Footer Preview */}
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-white/80 border border-slate-200/80 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <PenTool className="w-3.5 h-3.5 text-indigo-700" />
                <span>3. Principal Signature Pad (Draw or Upload PNG)</span>
              </h4>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPenColor('#1e293b')}
                  className={`w-5 h-5 rounded-full bg-slate-800 border-2 ${penColor === '#1e293b' ? 'border-amber-400 scale-110' : 'border-white'}`}
                  title="Ink Black"
                />
                <button
                  type="button"
                  onClick={() => setPenColor('#1d4ed8')}
                  className={`w-5 h-5 rounded-full bg-blue-700 border-2 ${penColor === '#1d4ed8' ? 'border-amber-400 scale-110' : 'border-white'}`}
                  title="Royal Ink Blue"
                />
              </div>
            </div>

            <div className="rounded-xl border border-dashed border-slate-300 bg-white overflow-hidden relative">
              <canvas
                ref={sigCanvasRef}
                width={420}
                height={120}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="w-full h-28 touch-none cursor-crosshair block"
              />
              {!signaturePng && (
                <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-slate-400">
                  Sign here with mouse, trackpad, or finger
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClearCanvas}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="w-3 h-3" />
                  Clear Sign
                </button>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3 h-3" />
                  Upload Signature PNG
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleUploadSignature} className="hidden" />
                </label>
              </div>

              {signaturePng && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                  <Check className="w-3.5 h-3.5" />
                  Signature Ready
                </span>
              )}
            </div>
          </div>

          {/* Live Mini Document Preview */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
            <div
              className="px-4 py-2.5 text-white flex items-center justify-between"
              style={{ backgroundColor: accentColor }}
            >
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wide">
                  {school.academy_name}
                </div>
                <div className="text-[10px] opacity-85">
                  LIVE PDF CARD & MARKSHEET PREVIEW
                </div>
              </div>
              <span className="text-[10px] font-mono bg-white/15 px-2 py-0.5 rounded">
                {school.academy_code || 'ACAD'}
              </span>
            </div>

            <div className="p-4 relative min-h-[110px] flex flex-col justify-between">
              {watermarkText && (
                <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-10">
                  <span className="text-lg font-black uppercase tracking-widest -rotate-12 text-slate-700">
                    {watermarkText}
                  </span>
                </div>
              )}

              <div className="text-[11px] text-slate-500">
                Sample Student: <strong className="text-slate-800">Aarav Sharma • Class 10-A</strong>
              </div>

              <div className="flex items-end justify-end gap-3 pt-4">
                {stampPng && (
                  <img
                    src={stampPng}
                    alt="Seal Preview"
                    className="w-12 h-12 object-contain opacity-90"
                  />
                )}
                <div className="text-center min-w-[120px]">
                  {signaturePng ? (
                    <img
                      src={signaturePng}
                      alt="Signature Preview"
                      className="h-8 mx-auto object-contain"
                    />
                  ) : (
                    <div className="h-8" />
                  )}
                  <div className="border-t border-slate-300 pt-0.5 text-[10px] font-bold text-slate-700">
                    {principalName || 'Principal / Authority'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
