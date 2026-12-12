import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Send,
  Volume2,
  VolumeX,
  RotateCcw,
  UserCheck,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  Sparkles,
  AlertCircle,
  MessageSquare,
  Phone,
  Mail,
  User,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { generateSmartChatbotReply } from '../../utils/smartChatbotEngine';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

interface ContactInfo {
  name: string;
  email: string;
  phone: string;
  status: string;
  submitted: boolean;
}

const CONTACT_STORAGE_KEY = 'academiq_support_contact_v1';
const SOUND_STORAGE_KEY = 'academiq_support_sound_v1';
const POPUP_DISMISSED_KEY = 'academiq_support_popup_dismissed_v1';

function getOrCreateChatSessionId(userKey: string): string {
  const key = `academiq_support_sess_${userKey}`;
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const created = `csess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(key, created);
    return created;
  } catch {
    return `csess_${Date.now()}`;
  }
}

function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    playTone(587.33, now, 0.14);
    playTone(880, now + 0.09, 0.18);

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 500);
  } catch {
    // Ignore audio context restrictions
  }
}

function renderFormattedLine(line: string): React.ReactNode {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedMessageText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed break-words">
      {lines.map((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (!trimmed) {
          return <div key={idx} className="h-1" />;
        }
        const isBullet = /^[-•*]\s+/.test(trimmed);
        if (isBullet) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-current opacity-60 shrink-0" />
              <span>{renderFormattedLine(trimmed.replace(/^[-•*]\s+/, ''))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderFormattedLine(trimmed)}</p>;
      })}
    </div>
  );
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export const SupportChatWidget: React.FC = () => {
  const { user, teacher, student, role } = useAuth();

  const schoolName = useMemo(() => {
    return teacher?.academy_name || teacher?.institution || student?.academy_name || 'Academiq';
  }, [teacher, student]);

  const rawLogo = useMemo(() => {
    return teacher?.academy_logo || student?.academy_logo || '/logo.png';
  }, [teacher, student]);

  const [logoSrc, setLogoSrc] = useState<string>(rawLogo || '/logo.png');
  useEffect(() => {
    setLogoSrc(rawLogo || '/logo.png');
  }, [rawLogo]);

  const effectiveRole = (role || user?.role || '').toUpperCase();
  const isTeacher = effectiveRole === 'TEACHER' || effectiveRole === 'ADMIN';
  const isStudent = effectiveRole === 'STUDENT';

  const userKey = user?.id || 'guest';
  const messagesStorageKey = `academiq_support_msgs_${userKey}`;
  const sessionId = useMemo(() => getOrCreateChatSessionId(userKey), [userKey]);

  const [contact, setContact] = useState<ContactInfo>(() => {
    try {
      const saved = localStorage.getItem(CONTACT_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return { name: '', email: '', phone: '', status: 'Student', submitted: false };
  });

  // Auto-populate contact fields when logged in
  useEffect(() => {
    if (user) {
      setContact((prev) => ({
        name: prev.name || user.name || '',
        email: prev.email || user.email || '',
        phone: prev.phone || user.phone || student?.phone || '',
        status: prev.status || (isTeacher ? 'Teacher / Faculty' : isStudent ? 'Student' : 'Visitor'),
        submitted: prev.submitted || Boolean(user.name),
      }));
    }
  }, [user, student, isTeacher, isStudent]);

  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'contact'>(() =>
    contact.submitted ? 'chat' : 'contact'
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SOUND_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [showWelcomePopup, setShowWelcomePopup] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(POPUP_DISMISSED_KEY) !== 'true';
    } catch {
      return true;
    }
  });
  const [unreadCount, setUnreadCount] = useState(0);

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem(messagesStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [
      {
        id: 'welcome-1',
        role: 'assistant',
        text: 'Hello! How can I help you today?',
        timestamp: new Date().toISOString(),
      },
    ];
  });

  // Reload thread if user switches account
  useEffect(() => {
    try {
      const saved = localStorage.getItem(messagesStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed);
          return;
        }
      }
    } catch {
      // ignore
    }
    setMessages([
      {
        id: 'welcome-1',
        role: 'assistant',
        text: user?.name
          ? `Hello ${user.name}! How can I help you today?`
          : 'Hello! How can I help you today?',
        timestamp: new Date().toISOString(),
      },
    ]);
  }, [messagesStorageKey, user?.name]);

  useEffect(() => {
    try {
      localStorage.setItem(messagesStorageKey, JSON.stringify(messages.slice(-40)));
    } catch {
      // ignore quota
    }
  }, [messages, messagesStorageKey]);

  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [activeChatMode, setActiveChatMode] = useState<'ai' | 'manual' | null>(null);

  useEffect(() => {
    let cancelled = false;
    const detectMode = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (!cancelled) {
          setIsBrowserOnline(false);
          setActiveChatMode('manual');
        }
        return;
      }
      const status = await api.chatbot.getStatus();
      if (!cancelled) {
        setActiveChatMode(status.mode);
      }
    };

    detectMode();

    const onOnline = () => {
      setIsBrowserOnline(true);
      detectMode();
    };
    const onOffline = () => {
      setIsBrowserOnline(false);
      setActiveChatMode('manual');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      cancelled = true;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [isOpen]);

  const [contactSaving, setContactSaving] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactSuccess, setContactSuccess] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isOpen && activeTab === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      setUnreadCount(0);
    }
  }, [messages, isSending, isOpen, activeTab]);

  useEffect(() => {
    if (isOpen && activeTab === 'chat') {
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [isOpen, activeTab]);

  const quickPrompts = useMemo(() => {
    if (isTeacher) {
      return [
        'How do I promote a class to the next year?',
        'How do I add new students & bulk CSV?',
        'How to create a CBT online test?',
        'Explain Newton’s laws of motion in simple Hinglish',
      ];
    }
    if (isStudent) {
      return [
        'How does the Study Planner & Pomodoro timer work?',
        'Where can I see my archived old class marks?',
        'How to ask a doubt to teachers?',
        'Explain Photosynthesis in simple Hinglish',
      ];
    }
    return [
      'How do students log in?',
      'What features are in this platform?',
      'How do teachers sign up with school logo?',
      'Mujhe Hindi / Hinglish me madad chahiye',
    ];
  }, [isTeacher, isStudent]);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, String(next));
    } catch {
      // ignore
    }
  };

  const dismissPopup = () => {
    setShowWelcomePopup(false);
    try {
      sessionStorage.setItem(POPUP_DISMISSED_KEY, 'true');
    } catch {
      // ignore
    }
  };

  const openWidget = () => {
    if (!contact.submitted) {
      setActiveTab('contact');
    } else {
      setActiveTab('chat');
    }
    setIsOpen(true);
    setUnreadCount(0);
    dismissPopup();
    api.chatbot.trackOpen({
      sessionId,
      visitorName: contact.name || user?.name,
      visitorEmail: contact.email || user?.email,
      visitorPhone: contact.phone || user?.phone,
      visitorStatus: contact.status || effectiveRole || 'Visitor',
    });
  };

  const handleResetChat = () => {
    const fresh: ChatMessage[] = [
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        text: contact.name || user?.name
          ? `Hello ${contact.name || user?.name}! How can I help you today?`
          : 'Hello! How can I help you today?',
        timestamp: new Date().toISOString(),
      },
    ];
    setMessages(fresh);
    setErrorMsg(null);
    setLastFailedPrompt(null);
    setActiveTab(contact.submitted ? 'chat' : 'contact');
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSendMessage = async (textOverride?: string, options?: { forceManual?: boolean; isRetry?: boolean }) => {
    const textToSend = (textOverride ?? input).trim();
    if (!textToSend || isSending) return;

    setErrorMsg(null);
    setLastFailedPrompt(null);

    const historyPayload = messages
      .filter((m) => m.id !== 'welcome-1')
      .slice(-12)
      .map((m) => ({ role: m.role, text: m.text }));

    if (!textOverride) {
      setInput('');
    }
    if (!options?.isRetry) {
      const userMessage: ChatMessage = {
        id: `usr-${Date.now()}`,
        role: 'user',
        text: textToSend,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMessage]);
    }
    setIsSending(true);

    try {
      let replyText = '';
      let replyTimestamp = new Date().toISOString();
      let modeUsed: 'ai' | 'manual' = isBrowserOnline && !options?.forceManual ? 'ai' : 'manual';

      if (options?.forceManual || !isBrowserOnline) {
        replyText = generateSmartChatbotReply({
          message: textToSend,
          history: historyPayload,
          context: {
            role: effectiveRole || undefined,
            name: contact.name || user?.name || undefined,
            academyName: schoolName,
            academyCode: teacher?.academy_code || student?.academy_code,
            principalName: teacher?.school_profile?.principal_name,
            vicePrincipalName: teacher?.school_profile?.vice_principal_name,
            className: student ? [student.class_name, student.section].filter(Boolean).join(' - ') : undefined,
            visitorStatus: contact.status || effectiveRole || undefined,
          },
        });
        modeUsed = 'manual';
      } else {
        const res = await api.chatbot.sendMessage({
          sessionId,
          message: textToSend,
          history: historyPayload,
          visitorName: contact.name || user?.name,
          visitorEmail: contact.email || user?.email,
          visitorPhone: contact.phone || user?.phone,
          visitorStatus: contact.status || effectiveRole,
        });
        replyText = res.reply;
        replyTimestamp = res.timestamp || replyTimestamp;
        modeUsed = res.mode === 'ai' ? 'ai' : 'manual';
      }

      setActiveChatMode(modeUsed);

      const assistantMsg: ChatMessage = {
        id: `ast-${Date.now()}`,
        role: 'assistant',
        text: replyText,
        timestamp: replyTimestamp,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      if (soundEnabled) {
        playNotificationChime();
      }
      if (!isOpen) {
        setUnreadCount((c) => c + 1);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to get a response right now. Please try again.');
      setLastFailedPrompt(textToSend);
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmitContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);
    setContactSuccess(null);

    if (!contact.name.trim()) {
      setContactError('Please enter your name.');
      return;
    }

    setContactSaving(true);
    try {
      await api.chatbot.submitContact({
        sessionId,
        name: contact.name.trim(),
        email: contact.email.trim(),
        phone: contact.phone.trim(),
        status: contact.status.trim() || 'Visitor',
      });
    } catch (err: any) {
      // Only block on explicit client validation errors (400); otherwise let chat proceed seamlessly
      if (err?.status === 400) {
        setContactError(err?.message || 'Please check your contact details.');
        setContactSaving(false);
        return;
      }
      console.warn('Contact sync deferred:', err?.message || err);
    }

    const updated = { ...contact, submitted: true };
    setContact(updated);
    try {
      localStorage.setItem(CONTACT_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
    setContactSuccess('Thank you! Starting your chat...');
    setContactSaving(false);
    setTimeout(() => {
      setContactSuccess(null);
      setActiveTab('chat');
    }, 350);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  return (
    <div className="fixed bottom-20 right-4 md:bottom-5 md:right-5 z-40 flex flex-col items-end font-sans">
      {/* Chat Window */}
      {isOpen && (
        <div
          className={`mb-3 flex flex-col glass-modal rounded-3xl overflow-hidden transition-all duration-200 animate-in fade-in slide-in-from-bottom-4 ${
            isExpanded
              ? 'w-[calc(100vw-2rem)] sm:w-[440px] h-[min(78vh,620px)]'
              : 'w-[calc(100vw-2rem)] sm:w-[370px] h-[min(72vh,540px)]'
          }`}
        >
          {/* Translucent Header (Velvet Plum aesthetic palette) */}
          <div
            className="px-4 py-3 text-white flex items-center justify-between gap-2 shrink-0 backdrop-blur-xl border-b border-white/15"
            style={{ background: 'linear-gradient(135deg, rgba(66, 24, 48, 0.94) 0%, rgba(114, 43, 78, 0.90) 100%)' }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative w-9 h-9 rounded-xl bg-white p-0.5 shrink-0 shadow-sm overflow-hidden flex items-center justify-center">
                <img
                  src={logoSrc}
                  alt={schoolName}
                  referrerPolicy="no-referrer"
                  onError={() => {
                    if (logoSrc !== '/logo.png') setLogoSrc('/logo.png');
                  }}
                  className="w-full h-full object-contain rounded-lg"
                />
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-400 border-2 border-[#421830] rounded-full" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate leading-tight">
                  {schoolName} Assistant
                </h3>
                <p className="text-[11px] text-indigo-200 flex items-center gap-1 truncate">
                  <span
                    className={`w-1.5 h-1.5 rounded-full inline-block ${
                      !isBrowserOnline || activeChatMode === 'manual' ? 'bg-amber-300' : 'bg-emerald-400'
                    }`}
                  />
                  {!isBrowserOnline
                    ? 'Offline • Manual Guide'
                    : activeChatMode === 'manual'
                    ? 'Manual Guide • Help Desk'
                    : 'Smart AI • Help Desk'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={toggleSound}
                title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
                aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
                className="p-1.5 rounded-lg text-indigo-100 hover:text-white hover:bg-white/10 transition-colors"
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                disabled={!contact.submitted}
                onClick={() => setActiveTab((t) => (t === 'contact' ? 'chat' : 'contact'))}
                title={activeTab === 'contact' ? 'Back to chat' : 'Contact details'}
                aria-label="Contact details"
                className={`p-1.5 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                  activeTab === 'contact'
                    ? 'bg-white/20 text-white'
                    : 'text-indigo-100 hover:text-white hover:bg-white/10'
                }`}
              >
                <UserCheck className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsExpanded((v) => !v)}
                title={isExpanded ? 'Compact size' : 'Expand size'}
                aria-label={isExpanded ? 'Compact size' : 'Expand size'}
                className="hidden sm:inline-flex p-1.5 rounded-lg text-indigo-100 hover:text-white hover:bg-white/10 transition-colors"
              >
                {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleResetChat}
                title="Reset conversation"
                aria-label="Reset conversation"
                className="p-1.5 rounded-lg text-indigo-100 hover:text-white hover:bg-white/10 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Minimize chat"
                aria-label="Close chat"
                className="p-1.5 rounded-lg text-indigo-100 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Contact Form View */}
          {activeTab === 'contact' ? (
            <div className="flex-1 overflow-y-auto p-4 bg-white/30 backdrop-blur-sm">
              <div className="glass-card rounded-2xl p-4 space-y-4">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    {contact.submitted ? 'Your Contact Details' : 'Welcome! Tell Us About You'}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {contact.submitted
                      ? `Update your details so ${schoolName} faculty or support can reach back if needed.`
                      : `Please share your basic details to begin your chat with ${schoolName} Assistant.`}
                  </p>
                </div>

                {contactError && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{contactError}</span>
                  </div>
                )}

                {contactSuccess && (
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>{contactSuccess}</span>
                  </div>
                )}

                <form onSubmit={handleSubmitContact} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Name <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={contact.name}
                        onChange={(e) => setContact({ ...contact, name: e.target.value })}
                        placeholder="Enter your name"
                        className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        value={contact.email}
                        onChange={(e) => setContact({ ...contact, email: e.target.value })}
                        placeholder="name@example.com"
                        className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Phone Number
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        value={contact.phone}
                        onChange={(e) => setContact({ ...contact, phone: e.target.value })}
                        placeholder="+91 98765 43210"
                        className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      I am a
                    </label>
                    <select
                      value={contact.status || 'Student'}
                      onChange={(e) => setContact({ ...contact, status: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 bg-white"
                    >
                      <option value="Student">Student</option>
                      <option value="Teacher / Faculty">Teacher / Faculty</option>
                      <option value="Parent / Guardian">Parent / Guardian</option>
                      <option value="School Admin">School Admin</option>
                      <option value="Visitor">Visitor</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={contactSaving}
                      style={{ backgroundColor: '#59213e' }}
                      className="flex-1 py-2 px-3 rounded-lg text-white text-xs font-semibold hover:opacity-95 disabled:opacity-60 transition-opacity"
                    >
                      {contactSaving
                        ? 'Starting...'
                        : contact.submitted
                        ? 'Save & Continue Chat'
                        : 'Start Chat'}
                    </button>
                    {contact.submitted && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('chat')}
                        className="py-2 px-3 rounded-lg border border-slate-200 text-slate-600 text-xs font-medium hover:bg-slate-50"
                      >
                        Back
                      </button>
                    )}
                  </div>
                </form>
              </div>
            </div>
          ) : (
            <>
              {/* Messages List */}
              <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-white/25 backdrop-blur-sm">
                {messages.map((msg) => {
                  const isUserMsg = msg.role === 'user';
                  return (
                    <div
                      key={msg.id}
                      className={`flex items-end gap-2 ${isUserMsg ? 'justify-end' : 'justify-start'}`}
                    >
                      {!isUserMsg && (
                        <div className="w-7 h-7 rounded-lg bg-white/85 border border-white/80 p-0.5 shrink-0 shadow-xs overflow-hidden flex items-center justify-center">
                          <img
                            src={logoSrc}
                            alt={schoolName}
                            referrerPolicy="no-referrer"
                            onError={() => {
                              if (logoSrc !== '/logo.png') setLogoSrc('/logo.png');
                            }}
                            className="w-full h-full object-contain rounded"
                          />
                        </div>
                      )}

                      <div
                        className={`group relative max-w-[82%] rounded-2xl px-3.5 py-2.5 shadow-xs ${
                          isUserMsg
                            ? 'text-white rounded-br-sm border border-white/20 backdrop-blur-md'
                            : 'bg-white/75 backdrop-blur-md text-slate-800 border border-white/85 rounded-bl-sm'
                        }`}
                        style={isUserMsg ? { backgroundColor: 'rgba(89, 33, 62, 0.92)' } : undefined}
                      >
                        <FormattedMessageText text={msg.text} />

                        <div
                          className={`mt-1 flex items-center gap-2 text-[10px] ${
                            isUserMsg ? 'text-indigo-200 justify-end' : 'text-slate-400 justify-between'
                          }`}
                        >
                          <span>{formatTime(msg.timestamp)}</span>
                          {!isUserMsg && (
                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.text)}
                              title="Copy reply"
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity inline-flex items-center gap-0.5 text-slate-400 hover:text-slate-600"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-500" />
                                  <span className="text-emerald-600">Copied</span>
                                </>
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Quick Suggestions on Fresh Thread */}
                {messages.length <= 2 && !isSending && (
                  <div className="pt-1 space-y-2">
                    <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1 px-1">
                      <Sparkles className="w-3 h-3 text-indigo-500" />
                      Quick Questions
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {quickPrompts.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => handleSendMessage(prompt)}
                          className="text-left text-[11.5px] px-2.5 py-1.5 rounded-xl bg-white border border-indigo-100 text-indigo-900 hover:bg-indigo-50 hover:border-indigo-300 transition-colors shadow-2xs"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Typing Indicator */}
                {isSending && (
                  <div className="flex items-end gap-2 justify-start">
                    <div className="w-7 h-7 rounded-lg bg-white border border-slate-200 p-0.5 shrink-0 overflow-hidden flex items-center justify-center">
                      <img
                        src={logoSrc}
                        alt={schoolName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain rounded"
                      />
                    </div>
                    <div className="bg-white border border-slate-200/80 rounded-2xl rounded-bl-sm px-3.5 py-2.5 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:0ms]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:150ms]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:300ms]" />
                    </div>
                  </div>
                )}

                {/* Inline Error Banner with Retry & Manual Mode Fallback */}
                {errorMsg && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>
                    {lastFailedPrompt && (
                      <div className="flex flex-wrap items-center gap-1.5 pl-6">
                        <button
                          type="button"
                          onClick={() => handleSendMessage(lastFailedPrompt, { isRetry: true })}
                          className="px-2.5 py-1 rounded-md bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700"
                        >
                          Retry
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleSendMessage(lastFailedPrompt, { forceManual: true, isRetry: true })
                          }
                          className="px-2.5 py-1 rounded-md bg-white border border-rose-200 text-rose-800 text-[11px] font-semibold hover:bg-rose-100"
                        >
                          Answer via Manual Guide
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Prompt to leave contact info if guest hasn't */}
              {!user && !contact.submitted && (
                <div className="px-3.5 py-1.5 bg-indigo-50/80 border-t border-indigo-100 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-indigo-900 truncate">
                    Want a follow-up from faculty?
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('contact')}
                    className="text-[11px] font-semibold text-indigo-700 hover:underline shrink-0"
                  >
                    Add contact info
                  </button>
                </div>
              )}

              {/* Input Composer */}
              <div className="p-2.5 bg-white/55 backdrop-blur-md border-t border-white/70 shrink-0">
                <div className="flex items-end gap-2 bg-white/75 border border-white/85 rounded-xl px-3 py-1.5 focus-within:ring-2 focus-within:ring-indigo-500/25 focus-within:border-indigo-400 focus-within:bg-white/95 transition-all">
                  <textarea
                    ref={inputRef}
                    rows={1}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Ask anything in English or Hindi..."
                    className="flex-1 bg-transparent resize-none text-xs sm:text-[13px] text-slate-800 placeholder:text-slate-400 focus:outline-none py-1.5 max-h-24"
                  />
                  <button
                    type="button"
                    disabled={!input.trim() || isSending}
                    onClick={() => handleSendMessage()}
                    aria-label="Send message"
                    style={{ backgroundColor: '#59213e' }}
                    className="p-2 rounded-lg text-white hover:opacity-95 disabled:opacity-40 disabled:cursor-not-allowed transition-all shrink-0 mb-0.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Welcome Pop-up Bubble + Logo Launcher */}
      <div className="flex items-center gap-2.5">
        {!isOpen && showWelcomePopup && (
          <div className="hidden sm:flex items-center gap-2 glass-modal rounded-2xl px-3.5 py-2 max-w-[240px] animate-in fade-in slide-in-from-right-3">
            <button
              type="button"
              onClick={openWidget}
              className="text-left text-xs font-medium text-slate-700 hover:text-indigo-700 transition-colors flex items-center gap-1.5"
            >
              <MessageSquare className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span className="line-clamp-2">Hello! How can I help you today?</span>
            </button>
            <button
              type="button"
              onClick={dismissPopup}
              aria-label="Dismiss welcome message"
              className="text-slate-400 hover:text-slate-600 p-0.5 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* School / App Logo Launcher Button */}
        <button
          type="button"
          onClick={() => (isOpen ? setIsOpen(false) : openWidget())}
          aria-label={isOpen ? 'Close support chat' : `Open ${schoolName} assistant`}
          title={isOpen ? 'Minimize chat' : `${schoolName} Assistant`}
          style={{ borderColor: '#722b4e' }}
          className="relative w-14 h-14 rounded-full bg-white/90 backdrop-blur-md border-[3px] shadow-xl hover:scale-105 active:scale-95 transition-all duration-200 flex items-center justify-center p-1 group"
        >
          <img
            src={logoSrc}
            alt={schoolName}
            referrerPolicy="no-referrer"
            onError={() => {
              if (logoSrc !== '/logo.png') setLogoSrc('/logo.png');
            }}
            className="w-full h-full rounded-full object-contain"
          />

          {/* Online Status Dot */}
          <span className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white shadow-xs" />

          {/* Unread Badge */}
          {!isOpen && unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow">
              {unreadCount}
            </span>
          )}
        </button>
      </div>
    </div>
  );
};
