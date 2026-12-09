import React, { useEffect, useState } from 'react';
import { ShieldCheck, SlidersHorizontal, X } from 'lucide-react';

const CONSENT_STORAGE_KEY = 'academiq_cookie_consent_v1';

interface ConsentState {
  essential: true;
  preferences: boolean;
  updatedAt: string;
}

export function openCookiePreferencesModal(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('academiq:open-cookie-consent'));
  }
}

export const CookieConsentBanner: React.FC<{ hasBottomNav?: boolean }> = ({ hasBottomNav = false }) => {
  const [visible, setVisible] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [allowPreferences, setAllowPreferences] = useState(true);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(CONSENT_STORAGE_KEY);
      if (!saved) {
        setVisible(true);
      } else {
        const parsed = JSON.parse(saved) as Partial<ConsentState>;
        if (typeof parsed.preferences === 'boolean') {
          setAllowPreferences(parsed.preferences);
        }
      }
    } catch {
      setVisible(true);
    }

    const handleOpen = () => {
      setShowCustomize(true);
      setVisible(true);
    };
    window.addEventListener('academiq:open-cookie-consent', handleOpen);
    return () => window.removeEventListener('academiq:open-cookie-consent', handleOpen);
  }, []);

  const saveConsent = (preferencesAccepted: boolean) => {
    const record: ConsentState = {
      essential: true,
      preferences: preferencesAccepted,
      updatedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record));
    } catch {
      // Ignore storage restrictions
    }
    setAllowPreferences(preferencesAccepted);
    setVisible(false);
    setShowCustomize(false);
  };

  if (!visible) return null;

  return (
    <aside
      role="dialog"
      aria-label="Cookie and local storage preferences"
      className={`fixed left-3 right-3 sm:left-6 sm:right-auto sm:max-w-md z-40 glass-modal rounded-2xl p-3.5 sm:p-4 border border-slate-200/90 text-slate-900 shadow-xl ${
        hasBottomNav ? 'bottom-16 lg:bottom-5' : 'bottom-4'
      }`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0 mt-0.5">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs font-bold text-slate-900">Storage &amp; Cookie Notice</h2>
            <p className="text-[11px] text-slate-700 leading-snug mt-0.5">
              Academiq uses essential browser storage (IndexedDB &amp; session tokens) to keep your school data working offline—with zero ad trackers.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => saveConsent(false)}
          aria-label="Dismiss storage notice with essential only"
          className="p-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {showCustomize && (
        <div className="mt-3 pt-2.5 border-t border-slate-200/80 space-y-2 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-slate-900 block">Essential Offline Storage</span>
              <span className="text-slate-600">Sign-in session, classes, notes &amp; encrypted backup</span>
            </div>
            <span className="text-[10px] font-bold text-emerald-800">Always Active</span>
          </div>

          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <div>
              <span className="font-semibold text-slate-900 block">Interface Preferences</span>
              <span className="text-slate-600">Remember chat sound, bookmarks &amp; view filters</span>
            </div>
            <input
              type="checkbox"
              checked={allowPreferences}
              onChange={(e) => setAllowPreferences(e.target.checked)}
              className="h-4 w-4 rounded border-slate-400 text-indigo-700 focus:ring-indigo-600"
            />
          </label>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setShowCustomize((v) => !v)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
        >
          <SlidersHorizontal className="w-3 h-3" />
          <span>{showCustomize ? 'Hide Options' : 'Customize'}</span>
        </button>
        <button
          id="cookie-essential-only-btn"
          type="button"
          onClick={() => saveConsent(false)}
          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white/90 hover:bg-slate-100 text-[11px] font-semibold text-slate-800 transition-colors cursor-pointer"
        >
          Essential Only
        </button>
        <button
          id="cookie-accept-all-btn"
          type="button"
          onClick={() => saveConsent(showCustomize ? allowPreferences : true)}
          className="px-3.5 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-[11px] font-bold text-white shadow-xs transition-colors cursor-pointer"
        >
          {showCustomize ? 'Save Preferences' : 'Accept All'}
        </button>
      </div>
    </aside>
  );
};
