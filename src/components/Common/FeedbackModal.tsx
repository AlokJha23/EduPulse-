import React, { useEffect, useState } from 'react';
import {
  MessageSquarePlus,
  Bug,
  Sparkles,
  Palette,
  MessageCircle,
  Star,
  Send,
  X,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { UserFeedbackItem } from '../../types';
import { api } from '../../services/api';
import { usePreferences } from '../../context/PreferencesContext';

interface FeedbackModalProps {
  open: boolean;
  currentView?: string;
  onClose: () => void;
}

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  open,
  currentView,
  onClose,
}) => {
  const { language, t } = usePreferences();
  const [category, setCategory] = useState<'bug' | 'feature' | 'ui_theme' | 'general'>('general');
  const [rating, setRating] = useState<number>(5);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [myFeedback, setMyFeedback] = useState<UserFeedbackItem[]>([]);

  const loadMyFeedback = async () => {
    try {
      const res = await api.getMyFeedback();
      setMyFeedback(res.feedback || []);
    } catch {
      // ignore background error
    }
  };

  useEffect(() => {
    if (open) {
      setError(null);
      setSuccessMsg(null);
      void loadMyFeedback();
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!subject.trim() || !message.trim()) {
      setError(
        language === 'hi'
          ? 'कृपया विषय और विवरण दोनों लिखें।'
          : 'Please enter both a subject and details.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.submitFeedback({
        category,
        rating,
        subject: subject.trim(),
        message: message.trim(),
        current_view: currentView,
      });
      setSuccessMsg(
        language === 'hi'
          ? 'धन्यवाद! आपका फीडबैक सफलतापूर्वक भेज दिया गया है।'
          : res.message || 'Thank you! Feedback submitted.'
      );
      setSubject('');
      setMessage('');
      await loadMyFeedback();
    } catch (err: any) {
      setError(err?.message || 'Unable to submit feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  const categories = [
    { id: 'bug' as const, label: t('fb.bug'), icon: Bug },
    { id: 'feature' as const, label: t('fb.feature'), icon: Sparkles },
    { id: 'ui_theme' as const, label: t('fb.uiTheme'), icon: Palette },
    { id: 'general' as const, label: t('fb.general'), icon: MessageCircle },
  ];

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-slate-950/65 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col glass-modal rounded-3xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-700 to-emerald-950 px-5 py-4 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
              <MessageSquarePlus className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold">{t('fb.title')}</h2>
              <p className="text-[11px] text-emerald-100">{t('fb.subtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            aria-label="Close feedback form"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form & History */}
        <div className="p-5 overflow-y-auto space-y-4">
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t('fb.category')}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {categories.map((cat) => {
                  const Icon = cat.icon;
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('fb.rating')}
              </label>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className="p-1 rounded-lg hover:bg-amber-50 cursor-pointer"
                    aria-label={`${star} star rating`}
                  >
                    <Star
                      className={`w-5 h-5 transition-colors ${
                        star <= rating
                          ? 'fill-amber-400 text-amber-500'
                          : 'text-slate-300'
                      }`}
                    />
                  </button>
                ))}
                <span className="text-xs font-semibold text-slate-600 ml-2">{rating}/5</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('fb.subject')}
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={
                  language === 'hi'
                    ? 'जैसे: डार्क मोड में नया विकल्प या कोई समस्या'
                    : 'e.g. Suggestion for attendance view or minor bug'
                }
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('fb.message')}
              </label>
              <textarea
                rows={4}
                required
                maxLength={1500}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={
                  language === 'hi'
                    ? 'कृपया बताएं कि क्या हुआ या आप कौन-सा सुधार चाहते हैं...'
                    : 'Describe the issue, screen name, or improvement idea...'
                }
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? '...' : t('fb.submit')}</span>
            </button>
          </form>

          {myFeedback.length > 0 && (
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {language === 'hi' ? 'आपके पिछले फीडबैक' : 'Your Recent Submissions'}
              </p>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {myFeedback.slice(0, 5).map((fb) => (
                  <div
                    key={fb.id}
                    className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 truncate">{fb.subject}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                          fb.status === 'resolved'
                            ? 'bg-emerald-100 text-emerald-700'
                            : fb.status === 'reviewed'
                            ? 'bg-indigo-100 text-indigo-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {fb.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 line-clamp-2">{fb.message}</p>
                    {fb.admin_note && (
                      <p className="text-[11px] text-indigo-700 bg-indigo-50 px-2 py-1 rounded-lg">
                        Admin Note: {fb.admin_note}
                      </p>
                    )}
                    <p className="text-[10px] text-slate-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>{new Date(fb.created_at).toLocaleDateString()}</span>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
