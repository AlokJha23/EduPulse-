import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  Building2,
  Users,
  GraduationCap,
  MessageSquare,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  ArrowLeft,
  BookOpen,
  FileCheck2,
  HelpCircle,
  Megaphone,
  Layers,
  Award,
  CalendarCheck,
  Phone,
  Mail,
  MapPin,
  Clock,
  Globe,
  Trash2,
  Download,
  Send,
  Activity,
  Eye,
  EyeOff,
  Bell,
  UserCheck,
  Sparkles,
  Power,
  SlidersHorizontal,
  Save,
  KeyRound,
  MonitorPlay,
  Copy,
  Check,
  X,
  HeartPulse,
  FileKey2,
  Palette,
  MessagesSquare,
  Camera,
  Laptop,
  Smartphone,
  Tablet,
  LogOut,
  MessageSquarePlus,
  Star,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { isSuperAdminEmail, isSuperAdminUser } from '../../utils/rbac';
import {
  SCHOOL_FEATURES_CATALOG,
  ALL_SCHOOL_FEATURE_KEYS,
  SchoolFeatureKey,
  normalizeFeatureKeys,
} from '../../utils/featureFlags';
import { PlatformHealthRadarReport, SchoolHealthRadarEntry } from '../../utils/healthRadarEngine';
import { LoginActivityEntry, StudentPasswordUpdateLog, UserFeedbackItem } from '../../types';
import { SchoolPreviewView } from './SchoolPreviewView';
import { VaultTransferPanel } from './VaultTransferPanel';
import { SchoolBrandingStudio } from './SchoolBrandingStudio';
import { HealthRadarPanel } from './HealthRadarPanel';
import { StudentCommunityHub } from '../Common/StudentCommunityHub';
import { ClassGallery } from '../Common/ClassGallery';
import { AcademicPromotionConsole } from '../Common/AcademicPromotionConsole';

type AdminTab =
  | 'overview'
  | 'health'
  | 'schools'
  | 'promotion'
  | 'communities'
  | 'gallery'
  | 'vault'
  | 'security'
  | 'feedback'
  | 'chatbot'
  | 'users'
  | 'broadcast';
type SchoolInspectorTab = 'features' | 'branding' | 'community' | 'gallery' | 'teachers' | 'students' | 'content';

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString([], {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const PlatformAdminConsole: React.FC<{ initialSection?: string }> = ({
  initialSection,
}) => {
  const { user, teacher, student } = useAuth();
  const isAllowed = isSuperAdminUser(user, teacher, student);

  const [activeTab, setActiveTab] = useState<AdminTab>(
    initialSection === 'security' ? 'security' : 'overview'
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Overview & Health Radar state
  const [overview, setOverview] = useState<{ stats: any; recent_activity: any[] } | null>(null);
  const [healthRadar, setHealthRadar] = useState<PlatformHealthRadarReport | null>(null);

  // Chatbot monitor state
  const [chatSessions, setChatSessions] = useState<any[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [chatSearch, setChatSearch] = useState('');
  const [chatFilter, setChatFilter] = useState<'all' | 'with_messages' | 'unreviewed'>('all');

  // Schools state
  const [schools, setSchools] = useState<any[]>([]);
  const [schoolSearch, setSchoolSearch] = useState('');
  const [schoolStatusFilter, setSchoolStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [selectedSchoolDetail, setSelectedSchoolDetail] = useState<any | null>(null);
  const [schoolInspectorTab, setSchoolInspectorTab] = useState<SchoolInspectorTab>('features');
  const [schoolDetailLoading, setSchoolDetailLoading] = useState(false);
  const [schoolStudentSearch, setSchoolStudentSearch] = useState('');
  const [draftSchoolFeatures, setDraftSchoolFeatures] = useState<SchoolFeatureKey[]>([]);
  const [savingFeatures, setSavingFeatures] = useState(false);

  // All Members Directory state
  const [members, setMembers] = useState<any[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [memberRoleFilter, setMemberRoleFilter] = useState<'all' | 'TEACHER' | 'STUDENT'>('all');
  const [memberStatusFilter, setMemberStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Broadcast state
  const [broadcastTarget, setBroadcastTarget] = useState<'all_users' | 'all_teachers' | 'all_students' | 'academy'>('all_users');
  const [broadcastAcademyId, setBroadcastAcademyId] = useState('');
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcasting, setBroadcasting] = useState(false);

  // Admin Support Actions: Preview School View & Temp Password Reset
  const [previewSchoolData, setPreviewSchoolData] = useState<any | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [resetTarget, setResetTarget] = useState<{
    user_id: string;
    name: string;
    role: 'TEACHER' | 'STUDENT';
    email?: string;
    login_id?: string;
    academy_name?: string;
  } | null>(null);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [resetResult, setResetResult] = useState<{
    user_id: string;
    role: 'TEACHER' | 'STUDENT';
    name: string;
    email: string;
    login_id: string;
    academy_name: string;
    temporary_password: string;
  } | null>(null);
  const [copiedReset, setCopiedReset] = useState(false);

  // Global Security Activity, Student Password Updates & Feedback Inbox state
  const [securitySummaries, setSecuritySummaries] = useState<any[]>([]);
  const [securityHistory, setSecurityHistory] = useState<LoginActivityEntry[]>([]);
  const [securitySearch, setSecuritySearch] = useState('');
  const [securityRoleFilter, setSecurityRoleFilter] = useState<'all' | 'TEACHER' | 'STUDENT' | 'ADMIN'>('all');
  const [confirmForceLogoutUser, setConfirmForceLogoutUser] = useState<string | null>(null);
  const [forcingLogoutUserId, setForcingLogoutUserId] = useState<string | null>(null);

  const [passwordUpdates, setPasswordUpdates] = useState<StudentPasswordUpdateLog[]>([]);
  const [unreadPasswordUpdatesCount, setUnreadPasswordUpdatesCount] = useState(0);
  const [passwordUpdateSearch, setPasswordUpdateSearch] = useState('');
  const [passwordUpdateSchoolFilter, setPasswordUpdateSchoolFilter] = useState('all');
  const [hiddenPasswordUpdateIds, setHiddenPasswordUpdateIds] = useState<Record<string, boolean>>({});
  const [copiedPasswordUpdateId, setCopiedPasswordUpdateId] = useState<string | null>(null);
  const [markingPasswordUpdates, setMarkingPasswordUpdates] = useState(false);

  const [feedbackList, setFeedbackList] = useState<UserFeedbackItem[]>([]);
  const [feedbackCounts, setFeedbackCounts] = useState<{ total: number; open: number; reviewed: number; resolved: number }>({
    total: 0,
    open: 0,
    reviewed: 0,
    resolved: 0,
  });
  const [feedbackFilter, setFeedbackFilter] = useState<'all' | 'open' | 'reviewed' | 'resolved'>('all');
  const [feedbackDraftNotes, setFeedbackDraftNotes] = useState<Record<string, string>>({});
  const [savingFeedbackId, setSavingFeedbackId] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setStatusBanner(msg);
    setTimeout(() => setStatusBanner((prev) => (prev === msg ? null : prev)), 3500);
  };

  useEffect(() => {
    if (initialSection === 'security') {
      setActiveTab('security');
    }
  }, [initialSection]);

  const loadAllData = async (silent = false) => {
    if (!isAllowed) return;
    try {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setError(null);

      const [ov, cs, sc, us, hr, secAct, fbRes, pwUpdRes] = await Promise.all([
        api.superAdmin.getOverview(),
        api.superAdmin.getChatbotSessions(),
        api.superAdmin.getSchools(),
        api.superAdmin.getUsers(),
        api.superAdmin.getHealthRadar(),
        api.superAdmin.getSecurityActivity().catch(() => ({ user_summaries: [], history: [] })),
        api.superAdmin.getFeedback().catch(() => ({ feedback: [], counts: { total: 0, open: 0, reviewed: 0, resolved: 0 } })),
        api.superAdmin.getPasswordUpdates().catch(() => ({ updates: [], unread_count: 0 })),
      ]);

      setOverview(ov);
      setChatSessions(cs.sessions || []);
      if (!selectedSessionId && cs.sessions?.length > 0) {
        setSelectedSessionId(cs.sessions[0].id);
      }
      setSchools(sc.schools || []);
      setMembers(us.members || []);
      setHealthRadar(hr || null);
      setSecuritySummaries(secAct?.user_summaries || []);
      setSecurityHistory(secAct?.history || []);
      setFeedbackList(fbRes?.feedback || []);
      setFeedbackCounts(fbRes?.counts || { total: 0, open: 0, reviewed: 0, resolved: 0 });
      setPasswordUpdates(pwUpdRes?.updates || []);
      setUnreadPasswordUpdatesCount(pwUpdRes?.unread_count ?? (pwUpdRes?.updates || []).filter((u: any) => !u.seen_by_admin).length);
    } catch (err: any) {
      setError(err?.message || 'Unable to load control center data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleMarkPasswordUpdatesSeen = async (id?: string) => {
    setMarkingPasswordUpdates(true);
    try {
      const res = await api.superAdmin.markPasswordUpdatesSeen(id);
      setPasswordUpdates((prev) =>
        prev.map((item) => (!id || item.id === id ? { ...item, seen_by_admin: true } : item))
      );
      setUnreadPasswordUpdatesCount(res?.unread_count ?? 0);
      window.dispatchEvent(new Event('academiq:notifications-updated'));
      showToast(id ? 'Password notification marked as seen.' : 'All password notifications marked as seen.');
    } catch (err: any) {
      setError(err?.message || 'Could not update password notification status.');
    } finally {
      setMarkingPasswordUpdates(false);
    }
  };

  const handleCopyPasswordUpdate = async (id: string, pwd: string) => {
    try {
      await navigator.clipboard.writeText(pwd);
      setCopiedPasswordUpdateId(id);
      setTimeout(() => setCopiedPasswordUpdateId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleForceLogoutUser = async (userId: string) => {
    setForcingLogoutUserId(userId);
    setError(null);
    try {
      const res = await api.superAdmin.logoutAllUser(userId);
      showToast(res.message || 'User signed out from all devices.');
      setConfirmForceLogoutUser(null);
      await loadAllData(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to sign out user devices.');
    } finally {
      setForcingLogoutUserId(null);
    }
  };

  const handleUpdateFeedbackStatus = async (
    id: string,
    status: 'open' | 'reviewed' | 'resolved'
  ) => {
    setSavingFeedbackId(id);
    setError(null);
    try {
      const note = feedbackDraftNotes[id];
      const res = await api.superAdmin.updateFeedback(id, {
        status,
        admin_note: note,
      });
      setFeedbackList((prev) => prev.map((f) => (f.id === id ? res.feedback : f)));
      showToast('Feedback report updated.');
      await loadAllData(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to update feedback report.');
    } finally {
      setSavingFeedbackId(null);
    }
  };

  useEffect(() => {
    if (isAllowed) {
      loadAllData();
    }
  }, [isAllowed]);

  const openSchoolDetail = async (academyId: string) => {
    try {
      setSchoolDetailLoading(true);
      setSchoolInspectorTab('features');
      setSchoolStudentSearch('');
      const detail = await api.superAdmin.getSchoolDetail(academyId);
      setSelectedSchoolDetail(detail);
      setDraftSchoolFeatures(
        normalizeFeatureKeys(detail?.enabled_features ?? detail?.school?.enabled_features)
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to load school details.');
    } finally {
      setSchoolDetailLoading(false);
    }
  };

  const handleToggleDraftFeature = (key: SchoolFeatureKey) => {
    setDraftSchoolFeatures((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const handleSaveSchoolFeatures = async () => {
    if (!selectedSchoolDetail?.school?.academy_id) return;
    const academyId = selectedSchoolDetail.school.academy_id;
    setSavingFeatures(true);
    setError(null);
    try {
      const res = await api.superAdmin.updateSchoolFeatures(academyId, draftSchoolFeatures);
      const updated = normalizeFeatureKeys(res?.enabled_features ?? draftSchoolFeatures);
      setDraftSchoolFeatures(updated);
      setSelectedSchoolDetail((prev: any) =>
        prev
          ? {
              ...prev,
              enabled_features: updated,
              school: prev.school ? { ...prev.school, enabled_features: updated } : prev.school,
            }
          : prev
      );
      setSchools((prev) =>
        prev.map((s) => (s.academy_id === academyId ? { ...s, enabled_features: updated } : s))
      );
      showToast(res?.message || 'School feature access saved.');
    } catch (err: any) {
      setError(err?.message || 'Failed to save school feature permissions.');
    } finally {
      setSavingFeatures(false);
    }
  };

  const handleToggleSchoolStatus = async (academyId: string, nextActive: boolean) => {
    try {
      const res = await api.superAdmin.toggleSchoolStatus(academyId, nextActive);
      showToast(res.message || 'School status updated.');
      await loadAllData(true);
      if (selectedSchoolDetail?.school?.academy_id === academyId) {
        await openSchoolDetail(academyId);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to update school status.');
    }
  };

  const handleToggleUserStatus = async (userId: string, nextActive: boolean) => {
    try {
      await api.superAdmin.toggleUserStatus(userId, nextActive);
      showToast(nextActive ? 'Member account activated.' : 'Member account deactivated.');
      await loadAllData(true);
      if (selectedSchoolDetail?.school?.academy_id) {
        await openSchoolDetail(selectedSchoolDetail.school.academy_id);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to update member status.');
    }
  };

  const handleOpenSchoolPreview = async (academyId: string) => {
    try {
      setError(null);
      setPreviewLoading(true);
      setPreviewSchoolData(null);
      const snapshot = await api.superAdmin.getSchoolPreview(academyId);
      setPreviewSchoolData(snapshot);
    } catch (err: any) {
      setError(err?.message || 'Failed to open school preview.');
      setPreviewSchoolData(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleOpenResetModal = (target: {
    user_id: string;
    name: string;
    role: 'TEACHER' | 'STUDENT';
    email?: string;
    login_id?: string;
    academy_name?: string;
  }) => {
    setResetTarget(target);
    setResetResult(null);
    setCopiedReset(false);
    setError(null);
  };

  const handleConfirmResetPassword = async () => {
    if (!resetTarget) return;
    setResettingPassword(true);
    setError(null);
    try {
      const res = await api.superAdmin.resetUserPassword(resetTarget.user_id);
      setResetResult({
        user_id: res.user_id,
        role: res.role,
        name: res.name,
        email: res.email,
        login_id: res.login_id,
        academy_name: res.academy_name,
        temporary_password: res.temporary_password,
      });
      showToast(`Temporary password generated for ${res.name}.`);
      await loadAllData(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to generate temporary password.');
      setResetTarget(null);
    } finally {
      setResettingPassword(false);
    }
  };

  const handleCopyResetCredentials = async () => {
    if (!resetResult) return;
    const text = [
      `Name: ${resetResult.name} (${resetResult.role})`,
      `School: ${resetResult.academy_name}`,
      `Login ID: ${resetResult.login_id}`,
      resetResult.email ? `Email: ${resetResult.email}` : '',
      `Temporary Password: ${resetResult.temporary_password}`,
      `Note: Please log in and set a new permanent password.`,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReset(true);
      setTimeout(() => setCopiedReset(false), 2000);
    } catch {
      // Fallback ignored if clipboard denied
    }
  };

  const handleToggleReviewSession = async (session: any) => {
    try {
      await api.superAdmin.markSessionReviewed(session.id, !session.reviewed);
      setChatSessions((prev) =>
        prev.map((s) => (s.id === session.id ? { ...s, reviewed: !s.reviewed } : s))
      );
    } catch (err: any) {
      setError(err?.message || 'Could not update session.');
    }
  };

  const handleDeleteSession = async (id: string) => {
    try {
      await api.superAdmin.deleteChatSession(id);
      setChatSessions((prev) => prev.filter((s) => s.id !== id));
      if (selectedSessionId === id) {
        setSelectedSessionId(null);
      }
      showToast('Chat session deleted.');
    } catch (err: any) {
      setError(err?.message || 'Failed to delete session.');
    }
  };

  const handleExportTranscript = (session: any) => {
    const header = [
      `Visitor Name: ${session.visitor_name}`,
      `Email: ${session.visitor_email || 'N/A'}`,
      `Phone: ${session.visitor_phone || 'N/A'}`,
      `Status/Role: ${session.visitor_status || session.user_role || 'Visitor'}`,
      `School: ${session.academy_name || 'Academiq'}`,
      `Opened At: ${formatDateTime(session.opened_at)}`,
      `Last Activity: ${formatDateTime(session.last_activity_at)}`,
      '--------------------------------------------------',
      '',
    ].join('\n');

    const body = (session.messages || [])
      .map(
        (m: any) =>
          `[${formatDateTime(m.timestamp)}] ${m.role === 'user' ? session.visitor_name : 'Assistant'}: ${m.text}`
      )
      .join('\n\n');

    const blob = new Blob([header + (body || 'No messages sent in this session.')], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chat-${(session.visitor_name || 'visitor').replace(/[^a-z0-9]/gi, '_')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastMessage.trim()) return;
    setBroadcasting(true);
    try {
      const res = await api.superAdmin.broadcast({
        target: broadcastTarget,
        academy_id: broadcastTarget === 'academy' ? broadcastAcademyId : undefined,
        title: broadcastTitle.trim(),
        message: broadcastMessage.trim(),
      });
      showToast(res.message || 'Broadcast sent.');
      setBroadcastTitle('');
      setBroadcastMessage('');
    } catch (err: any) {
      setError(err?.message || 'Failed to send broadcast.');
    } finally {
      setBroadcasting(false);
    }
  };

  const filteredSessions = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    return chatSessions.filter((s) => {
      if (chatFilter === 'with_messages' && (!s.messages || s.messages.length === 0)) return false;
      if (chatFilter === 'unreviewed' && s.reviewed) return false;
      if (!q) return true;
      const inMeta =
        (s.visitor_name || '').toLowerCase().includes(q) ||
        (s.visitor_email || '').toLowerCase().includes(q) ||
        (s.visitor_phone || '').toLowerCase().includes(q) ||
        (s.academy_name || '').toLowerCase().includes(q) ||
        (s.visitor_status || '').toLowerCase().includes(q);
      const inMsgs = (s.messages || []).some((m: any) => (m.text || '').toLowerCase().includes(q));
      return inMeta || inMsgs;
    });
  }, [chatSessions, chatSearch, chatFilter]);

  const selectedSession = useMemo(() => {
    return (
      chatSessions.find((s) => s.id === selectedSessionId) ||
      filteredSessions[0] ||
      null
    );
  }, [chatSessions, selectedSessionId, filteredSessions]);

  const filteredSchools = useMemo(() => {
    const q = schoolSearch.trim().toLowerCase();
    return schools.filter((s) => {
      if (schoolStatusFilter === 'active' && !s.is_active) return false;
      if (schoolStatusFilter === 'suspended' && s.is_active) return false;
      if (!q) return true;
      return (
        (s.academy_name || '').toLowerCase().includes(q) ||
        (s.academy_code || '').toLowerCase().includes(q) ||
        (s.owner_name || '').toLowerCase().includes(q) ||
        (s.owner_email || '').toLowerCase().includes(q) ||
        (s.principal_name || '').toLowerCase().includes(q) ||
        (s.city_state || '').toLowerCase().includes(q)
      );
    });
  }, [schools, schoolSearch, schoolStatusFilter]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return members.filter((m) => {
      if (memberRoleFilter !== 'all' && m.role !== memberRoleFilter) return false;
      if (memberStatusFilter === 'active' && !m.is_active) return false;
      if (memberStatusFilter === 'inactive' && m.is_active) return false;
      if (!q) return true;
      return (
        (m.name || '').toLowerCase().includes(q) ||
        (m.email || '').toLowerCase().includes(q) ||
        (m.phone || '').toLowerCase().includes(q) ||
        (m.code_id || '').toLowerCase().includes(q) ||
        (m.academy_name || '').toLowerCase().includes(q)
      );
    });
  }, [members, memberSearch, memberRoleFilter, memberStatusFilter]);

  if (!isAllowed) {
    return null;
  }

  if (loading && !overview) {
    return (
      <div className="p-10 text-center text-slate-500 text-sm">
        Loading Control Center...
      </div>
    );
  }

  if (previewLoading || previewSchoolData) {
    return (
      <SchoolPreviewView
        data={previewSchoolData}
        loading={previewLoading}
        onExit={() => {
          setPreviewSchoolData(null);
          setPreviewLoading(false);
        }}
      />
    );
  }

  const stats = overview?.stats || {};

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Executive Header */}
      <div className="glass-hero-teacher rounded-3xl p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 backdrop-blur-md flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6 text-emerald-300" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                Admin Control Center
              </h1>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                Owner Exclusive
              </span>
            </div>
            <p className="text-xs text-indigo-200 mt-1">
              Monitor chatbot visitors & conversations, inspect all registered schools, and manage active/deactivated accounts.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => loadAllData(true)}
          disabled={refreshing}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh Live Data'}</span>
        </button>
      </div>

      {statusBanner && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{statusBanner}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'overview', label: 'Overview & Pulse', icon: Activity },
          {
            id: 'health',
            label: `Health & Alerts${
              (healthRadar?.summary?.inactive_7d_count || 0) + (healthRadar?.summary?.declining_students_count || 0) > 0
                ? ` (${(healthRadar?.summary?.inactive_7d_count || 0) + (healthRadar?.summary?.declining_students_count || 0)})`
                : ''
            }`,
            icon: HeartPulse,
          },
          {
            id: 'schools',
            label: `Registered Schools (${schools.length})`,
            icon: Building2,
          },
          {
            id: 'promotion',
            label: 'Year Promotion & Archives',
            icon: GraduationCap,
          },
          {
            id: 'communities',
            label: 'Class Chats & Communities',
            icon: MessagesSquare,
          },
          {
            id: 'gallery',
            label: 'Photo Gallery',
            icon: Camera,
          },
          { id: 'vault', label: 'Backup Vault (.academiq)', icon: FileKey2 },
          {
            id: 'security',
            label: `Security & Passwords (${unreadPasswordUpdatesCount > 0 ? `${unreadPasswordUpdatesCount} New` : securityHistory.length})`,
            icon: ShieldCheck,
          },
          {
            id: 'feedback',
            label: `Feedback & Bugs (${feedbackCounts.open > 0 ? `${feedbackCounts.open} Open` : feedbackCounts.total})`,
            icon: MessageSquarePlus,
          },
          {
            id: 'chatbot',
            label: `Chatbot Logs (${chatSessions.length})`,
            icon: MessageSquare,
          },
          {
            id: 'users',
            label: `All Members (${members.length})`,
            icon: Users,
          },
          { id: 'broadcast', label: 'Platform Broadcast', icon: Megaphone },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id as AdminTab);
                if (tab.id !== 'schools') setSelectedSchoolDetail(null);
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                isActive
                  ? 'bg-indigo-800 text-white shadow-sm'
                  : 'glass-card text-slate-600 hover:bg-white/80'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* HEALTH RADAR & INACTIVE ALERTS TAB */}
      {activeTab === 'health' && (
        <HealthRadarPanel
          report={healthRadar}
          loading={loading}
          onInspectSchool={(academyId) => {
            setActiveTab('schools');
            void openSchoolDetail(academyId);
          }}
          onSendReminder={(sch: SchoolHealthRadarEntry) => {
            setBroadcastTarget('academy');
            setBroadcastAcademyId(sch.academy_id);
            setBroadcastTitle(`Attendance & Activity Reminder — ${sch.academy_name}`);
            setBroadcastMessage(
              sch.attendance_freshness.days_since_last === null
                ? 'Please begin marking daily student attendance and publishing practice assessments in Academiq.'
                : `Attendance has not been recorded for ${sch.attendance_freshness.days_since_last} days. Please update daily attendance records to keep your School Health Score green.`
            );
            setActiveTab('broadcast');
          }}
        />
      )}

      {/* COMMUNITIES OVERSIGHT TAB */}
      {activeTab === 'communities' && <StudentCommunityHub mode="admin" />}

      {/* CROSS-SCHOOL PHOTO GALLERY TAB */}
      {activeTab === 'gallery' && <ClassGallery role="ADMIN" currentUserId={user?.id || 'super-admin'} />}

      {/* ENCRYPTED BACKUP & DEVICE-TRANSFER VAULT TAB */}
      {activeTab === 'vault' && (
        <VaultTransferPanel
          overviewStats={stats}
          onRestored={() => loadAllData(true)}
          onToast={showToast}
        />
      )}

      {/* CROSS-SCHOOL ACADEMIC YEAR PROMOTION & ARCHIVE ENGINE */}
      {activeTab === 'promotion' && (
        <AcademicPromotionConsole mode="admin" schools={schools} />
      )}

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>Registered Schools</span>
                <Building2 className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-2">
                {stats.total_schools || 0}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                <span className="text-emerald-600 font-semibold">{stats.active_schools || 0} active</span>
                {' • '}
                <span className="text-rose-600 font-semibold">{stats.suspended_schools || 0} deactivated</span>
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>Total Faculty / Teachers</span>
                <UserCheck className="w-4 h-4 text-violet-600" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-2">
                {stats.total_teachers || 0}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                {stats.active_teachers || 0} active educators
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>Enrolled Students</span>
                <GraduationCap className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-2">
                {stats.total_students || 0}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                <span className="text-emerald-600 font-semibold">{stats.active_students || 0} active</span>
                {' • '}
                <span className="text-rose-600 font-semibold">{stats.inactive_students || 0} deactivated</span>
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>Chatbot Visitors & Chats</span>
                <MessageSquare className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-2">
                {stats.chatbot_sessions || 0}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                {stats.chatbot_messages || 0} total messages •{' '}
                <span className="text-indigo-600 font-semibold">
                  {stats.chatbot_unreviewed || 0} new
                </span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Study Notes', val: stats.total_materials || 0, icon: BookOpen },
              { label: 'CBT Tests & Results', val: `${stats.total_tests || 0} / ${stats.total_test_results || 0}`, icon: HelpCircle },
              { label: 'Assignments & Doubts', val: `${stats.total_assignments || 0} / ${stats.total_doubts || 0}`, icon: FileCheck2 },
              { label: 'Attendance & Marks', val: `${stats.total_attendance_records || 0} / ${stats.total_marks_entries || 0}`, icon: CalendarCheck },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700 shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900">{item.val}</div>
                    <div className="text-[11px] text-slate-500">{item.label}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Student Password Update Notifications Banner (All Schools) */}
          {passwordUpdates.length > 0 && (
            <div
              className={`rounded-2xl border p-4 shadow-xs space-y-3 ${
                unreadPasswordUpdatesCount > 0
                  ? 'bg-emerald-50/90 border-emerald-300'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                      <span>Student Password Update Alerts (All Schools)</span>
                      {unreadPasswordUpdatesCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                          {unreadPasswordUpdatesCount} New
                        </span>
                      )}
                    </h2>
                    <p className="text-[11px] text-slate-600">
                      Real-time notifications whenever any student across any registered school updates their password.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {unreadPasswordUpdatesCount > 0 && (
                    <button
                      type="button"
                      disabled={markingPasswordUpdates}
                      onClick={() => void handleMarkPasswordUpdatesSeen()}
                      className="px-3 py-1.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 text-[11px] font-bold cursor-pointer"
                    >
                      Mark All Seen
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('security')}
                    className="px-3 py-1.5 rounded-xl bg-indigo-800 hover:bg-indigo-900 text-white text-[11px] font-bold cursor-pointer"
                  >
                    View All ({passwordUpdates.length})
                  </button>
                </div>
              </div>

              <div className="grid gap-2">
                {passwordUpdates.slice(0, 3).map((pu) => {
                  const isHidden = !!hiddenPasswordUpdateIds[pu.id];
                  return (
                    <div
                      key={pu.id}
                      className="bg-white rounded-xl border border-slate-200 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {!pu.seen_by_admin && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-extrabold uppercase">
                              New
                            </span>
                          )}
                          <span className="font-bold text-slate-900">{pu.student_name}</span>
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                            {pu.student_id}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            • {pu.class_name} - Sec {pu.section} • <strong>{pu.academy_name}</strong>
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600">
                          {pu.student_name} updated their password via{' '}
                          <strong>{pu.change_source === 'first_login' ? 'First Login Setup' : 'Profile Settings'}</strong>{' '}
                          • {formatDateTime(pu.updated_at)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] font-bold text-slate-500 uppercase">Password:</span>
                        <span className="font-mono text-xs font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg select-all">
                          {isHidden ? '••••••••' : pu.updated_password}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setHiddenPasswordUpdateIds((prev) => ({ ...prev, [pu.id]: !prev[pu.id] }))
                          }
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                          title={isHidden ? 'Show password' : 'Hide password'}
                        >
                          {isHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyPasswordUpdate(pu.id, pu.updated_password)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          {copiedPasswordUpdateId === pu.id ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedPasswordUpdateId === pu.id ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Live Platform Activity Feed */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                Recent Platform Activity
              </h2>
              <span className="text-[11px] text-slate-400">Latest 25 events</span>
            </div>
            <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
              {(overview?.recent_activity || []).length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">No platform activity recorded yet.</div>
              ) : (
                (overview?.recent_activity || []).map((act) => (
                  <div key={act.id} className="px-5 py-3 flex items-start justify-between gap-3 hover:bg-slate-50/70">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{act.title}</p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">{act.subtitle}</p>
                    </div>
                    <span className="text-[10px] text-slate-400 shrink-0 whitespace-nowrap">
                      {formatDateTime(act.timestamp)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CHATBOT MONITOR & TRANSCRIPTS */}
      {activeTab === 'chatbot' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Sessions List */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col overflow-hidden h-[620px]">
            <div className="p-3.5 border-b border-slate-200 space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={chatSearch}
                  onChange={(e) => setChatSearch(e.target.value)}
                  placeholder="Search visitor name, phone, email, or chat..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
              </div>
              <div className="flex gap-1.5">
                {[
                  { id: 'all', label: 'All Opens' },
                  { id: 'with_messages', label: 'With Chats' },
                  { id: 'unreviewed', label: 'New / Unread' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setChatFilter(f.id as any)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                      chatFilter === f.id
                        ? 'bg-indigo-800 text-white'
                        : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/80'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {filteredSessions.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No chatbot sessions found.
                </div>
              ) : (
                filteredSessions.map((s) => {
                  const isSelected = selectedSession?.id === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedSessionId(s.id)}
                      className={`w-full text-left p-3.5 transition-colors hover:bg-slate-50/70 ${
                        isSelected ? 'bg-indigo-50/75 ring-1 ring-inset ring-indigo-300/70' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {!s.reviewed && (
                              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                            )}
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {s.visitor_name || 'Guest Visitor'}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                              {s.visitor_status || s.user_role || 'Visitor'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {[s.visitor_phone, s.visitor_email].filter(Boolean).join(' • ') || 'No phone/email entered'}
                          </p>
                          <p className="text-[10px] text-indigo-600 truncate mt-0.5">
                            School: {s.academy_name || 'Academiq'}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                            {s.messages?.length || 0} msgs
                          </span>
                          <p className="text-[10px] text-slate-400 mt-1">
                            {formatDateTime(s.last_activity_at || s.opened_at)}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Transcript Detail */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col overflow-hidden h-[620px]">
            {!selectedSession ? (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-400 p-8">
                Select a visitor from the left to view their details and conversation transcript.
              </div>
            ) : (
              <>
                <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-slate-900">
                        {selectedSession.visitor_name}
                      </h3>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-semibold">
                        {selectedSession.visitor_status || selectedSession.user_role || 'Visitor'}
                      </span>
                      {selectedSession.info_submitted && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-semibold">
                          Info Submitted
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3 h-3 text-slate-400" />
                        {selectedSession.visitor_email || 'No email'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3 h-3 text-slate-400" />
                        {selectedSession.visitor_phone || 'No phone'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="w-3 h-3 text-slate-400" />
                        {selectedSession.academy_name || 'Academiq'}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400">
                      Opened: {formatDateTime(selectedSession.opened_at)} • Last active:{' '}
                      {formatDateTime(selectedSession.last_activity_at)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleReviewSession(selectedSession)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                        selectedSession.reviewed
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {selectedSession.reviewed ? 'Reviewed' : 'Mark Reviewed'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportTranscript(selectedSession)}
                      title="Export transcript"
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSession(selectedSession.id)}
                      title="Delete log"
                      className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/40">
                  {!selectedSession.messages || selectedSession.messages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-400 p-6">
                      <MessageSquare className="w-8 h-8 text-slate-300 mb-2" />
                      <p className="font-medium text-slate-600">
                        User opened the chatbot{selectedSession.info_submitted ? ' & submitted details' : ''}.
                      </p>
                      <p className="mt-1">No conversation messages have been sent in this session yet.</p>
                    </div>
                  ) : (
                    selectedSession.messages.map((m: any) => {
                      const isUsr = m.role === 'user';
                      return (
                        <div
                          key={m.id}
                          className={`flex flex-col ${isUsr ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-2xs ${
                              isUsr
                                ? 'bg-indigo-800 text-white rounded-br-sm'
                                : 'bg-white/85 border border-slate-200/80 text-slate-800 rounded-bl-sm'
                            }`}
                          >
                            <div className="text-[10px] font-bold opacity-75 mb-1">
                              {isUsr ? selectedSession.visitor_name : 'Assistant'}
                            </div>
                            <p className="whitespace-pre-wrap">{m.text}</p>
                            <div className="text-[9px] opacity-60 mt-1 text-right">
                              {formatDateTime(m.timestamp)}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: REGISTERED SCHOOLS & DEEP INSPECTOR */}
      {activeTab === 'schools' && (
        <>
          {selectedSchoolDetail ? (
            <div className="space-y-5">
              {/* Back & School Header */}
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => setSelectedSchoolDetail(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to All Schools
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenSchoolPreview(selectedSchoolDetail.school.academy_id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition-colors"
                  >
                    <MonitorPlay className="w-3.5 h-3.5" />
                    Preview School View
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleToggleSchoolStatus(
                        selectedSchoolDetail.school.academy_id,
                        !selectedSchoolDetail.school.is_active
                      )
                    }
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
                      selectedSchoolDetail.school.is_active
                        ? 'bg-rose-600 text-white hover:bg-rose-700'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                    }`}
                  >
                    <Power className="w-3.5 h-3.5" />
                    {selectedSchoolDetail.school.is_active
                      ? 'Deactivate Entire School'
                      : 'Activate Entire School'}
                  </button>
                </div>
              </div>

              {schoolDetailLoading ? (
                <div className="p-8 text-center text-xs text-slate-500">Loading school profile...</div>
              ) : (
                <>
                  {/* Full School Profile Card */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <img
                          src={selectedSchoolDetail.school.academy_logo || '/logo.png'}
                          alt={selectedSchoolDetail.school.academy_name}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-2xl object-contain bg-slate-50 border border-slate-200 p-1 shrink-0"
                        />
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="text-lg font-extrabold text-slate-900">
                              {selectedSchoolDetail.school.academy_name}
                            </h2>
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold">
                              {selectedSchoolDetail.school.academy_code || 'N/A'}
                            </span>
                            <span
                              className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold ${
                                selectedSchoolDetail.school.is_active
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {selectedSchoolDetail.school.is_active ? 'Active' : 'Deactivated'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-1">
                            Head / Registered by: <strong>{selectedSchoolDetail.school.owner_name}</strong> ({selectedSchoolDetail.school.owner_email})
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100 text-xs">
                      <div>
                        <span className="text-slate-400 block text-[11px]">Principal / Vice Principal</span>
                        <span className="font-semibold text-slate-800">
                          {selectedSchoolDetail.school.school_profile?.principal_name || '—'} /{' '}
                          {selectedSchoolDetail.school.school_profile?.vice_principal_name || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">Type & Board</span>
                        <span className="font-semibold text-slate-800">
                          {selectedSchoolDetail.school.school_profile?.institute_type || 'School'} •{' '}
                          {selectedSchoolDetail.school.school_profile?.board || 'General'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">Contact Phone & Email</span>
                        <span className="font-semibold text-slate-800">
                          {selectedSchoolDetail.school.school_profile?.contact_phone ||
                            selectedSchoolDetail.school.owner_phone ||
                            '—'}{' '}
                          • {selectedSchoolDetail.school.school_profile?.contact_email || selectedSchoolDetail.school.owner_email}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">Location & Timings</span>
                        <span className="font-semibold text-slate-800 flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                          {selectedSchoolDetail.school.school_profile?.city_state ||
                            selectedSchoolDetail.school.school_profile?.address ||
                            '—'}
                          {selectedSchoolDetail.school.school_profile?.timings
                            ? ` (${selectedSchoolDetail.school.school_profile.timings})`
                            : ''}
                        </span>
                      </div>
                    </div>

                    {(selectedSchoolDetail.school.school_profile?.website ||
                      selectedSchoolDetail.school.school_profile?.about) && (
                      <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                        {selectedSchoolDetail.school.school_profile?.website && (
                          <div className="flex items-center gap-1.5 text-indigo-600">
                            <Globe className="w-3.5 h-3.5" />
                            <span>{selectedSchoolDetail.school.school_profile.website}</span>
                          </div>
                        )}
                        {selectedSchoolDetail.school.school_profile?.about && (
                          <p>{selectedSchoolDetail.school.school_profile.about}</p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* School Inspector Sub-tabs */}
                  <div className="flex flex-wrap gap-2">
                    {[
                      {
                        id: 'features',
                        label: `Assigned Modules (${draftSchoolFeatures.length}/${ALL_SCHOOL_FEATURE_KEYS.length})`,
                      },
                      {
                        id: 'branding',
                        label: 'Branding, Seal & Signature',
                      },
                      {
                        id: 'community',
                        label: 'Class Chats & Community',
                      },
                      {
                        id: 'gallery',
                        label: 'Photo Gallery',
                      },
                      {
                        id: 'teachers',
                        label: `Teachers / Faculty (${selectedSchoolDetail.teachers?.length || 0})`,
                      },
                      {
                        id: 'students',
                        label: `Enrolled Students (${selectedSchoolDetail.students?.length || 0})`,
                      },
                      {
                        id: 'content',
                        label: `Activity & Content (${
                          (selectedSchoolDetail.materials?.length || 0) +
                          (selectedSchoolDetail.tests?.length || 0) +
                          (selectedSchoolDetail.assignments?.length || 0)
                        })`,
                      },
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setSchoolInspectorTab(st.id as SchoolInspectorTab)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
                          schoolInspectorTab === st.id
                            ? 'bg-indigo-800 text-white'
                            : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {st.id === 'branding' && <Palette className="w-3.5 h-3.5" />}
                        {st.id === 'community' && <MessagesSquare className="w-3.5 h-3.5" />}
                        {st.id === 'gallery' && <Camera className="w-3.5 h-3.5" />}
                        <span>{st.label}</span>
                      </button>
                    ))}
                  </div>

                  {/* Assigned Features Selector (Admin-Only Control) */}
                  {schoolInspectorTab === 'features' && (
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                            <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
                            <span>Manual Feature Allocation for {selectedSchoolDetail.school.academy_name}</span>
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Only modules enabled below will be visible and accessible to this school&apos;s teachers and students.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDraftSchoolFeatures([...ALL_SCHOOL_FEATURE_KEYS])}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Enable All
                          </button>
                          <button
                            type="button"
                            onClick={() => setDraftSchoolFeatures([])}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Disable All
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveSchoolFeatures}
                            disabled={savingFeatures}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-indigo-800 text-white text-xs font-bold hover:bg-indigo-900 transition-colors disabled:opacity-50"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>{savingFeatures ? 'Saving...' : 'Save Module Access'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {SCHOOL_FEATURES_CATALOG.map((feat) => {
                          const enabled = draftSchoolFeatures.includes(feat.key);
                          return (
                            <label
                              key={feat.key}
                              className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-start gap-3 ${
                                enabled
                                  ? 'border-indigo-500 bg-indigo-50/40'
                                  : 'border-slate-200 bg-white hover:border-slate-300'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={enabled}
                                onChange={() => handleToggleDraftFeature(feat.key)}
                                className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-bold text-slate-900">{feat.label}</span>
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                      enabled
                                        ? 'bg-emerald-100 text-emerald-700'
                                        : 'bg-slate-100 text-slate-500'
                                    }`}
                                  >
                                    {enabled ? 'Enabled' : 'Disabled'}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                                  {feat.description}
                                </p>
                                <span className="inline-block text-[10px] text-indigo-700 font-semibold mt-1.5">
                                  Scope: {feat.audience}
                                </span>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Teachers in School */}
                  {schoolInspectorTab === 'teachers' && (
                    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
                      <div className="divide-y divide-slate-100">
                        {(selectedSchoolDetail.teachers || []).length === 0 ? (
                          <div className="p-6 text-center text-xs text-slate-400">No teachers found.</div>
                        ) : (
                          selectedSchoolDetail.teachers.map((t: any) => {
                            const isSelfAdmin = isSuperAdminEmail(t.email);
                            return (
                              <div
                                key={t.id}
                                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                              >
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-sm font-bold text-slate-900">{t.name}</span>
                                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                      {t.teacher_id}
                                    </span>
                                    <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                                      {t.role_in_academy || 'FACULTY'}
                                    </span>
                                    <span
                                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                                        t.is_active
                                          ? 'bg-emerald-100 text-emerald-700'
                                          : 'bg-rose-100 text-rose-700'
                                      }`}
                                    >
                                      {t.is_active ? 'Active' : 'Deactivated'}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-500">
                                    {t.email} • {t.phone || 'No phone'} • Subject: {t.subject}
                                  </p>
                                </div>

                                {!isSelfAdmin && (
                                  <div className="flex items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleOpenResetModal({
                                          user_id: t.user_id || t.id,
                                          name: t.name,
                                          role: 'TEACHER',
                                          email: t.email,
                                          login_id: t.teacher_id,
                                          academy_name: selectedSchoolDetail.school.academy_name,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-amber-200 text-amber-800 bg-amber-50/70 hover:bg-amber-100 transition-colors"
                                    >
                                      <KeyRound className="w-3 h-3" />
                                      Reset Password
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleUserStatus(t.user_id, !t.is_active)}
                                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                                        t.is_active
                                          ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                                          : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                                      }`}
                                    >
                                      {t.is_active ? 'Deactivate' : 'Activate'}
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}

                  {/* Students in School */}
                  {schoolInspectorTab === 'students' && (
                    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
                      <div className="p-3.5 border-b border-slate-100">
                        <div className="relative max-w-sm">
                          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={schoolStudentSearch}
                            onChange={(e) => setSchoolStudentSearch(e.target.value)}
                            placeholder="Search student by name, ID, roll no, class..."
                            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                          />
                        </div>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {(selectedSchoolDetail.students || [])
                          .filter((s: any) => {
                            const q = schoolStudentSearch.trim().toLowerCase();
                            if (!q) return true;
                            return (
                              (s.name || '').toLowerCase().includes(q) ||
                              (s.student_id || '').toLowerCase().includes(q) ||
                              (s.roll_number || '').toLowerCase().includes(q) ||
                              (s.class_name || '').toLowerCase().includes(q)
                            );
                          })
                          .map((s: any) => (
                            <div
                              key={s.id}
                              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3">
                                <img
                                  src={s.profile_photo || '/logo.png'}
                                  alt={s.name}
                                  referrerPolicy="no-referrer"
                                  className="w-10 h-10 rounded-full object-cover border border-slate-200 bg-slate-100 shrink-0"
                                />
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-sm font-bold text-slate-900">{s.name}</span>
                                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                      {s.student_id} (Roll #{s.roll_number})
                                    </span>
                                    <span
                                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                                        s.is_active
                                          ? 'bg-emerald-100 text-emerald-700'
                                          : 'bg-rose-100 text-rose-700'
                                      }`}
                                    >
                                      {s.is_active ? 'Active' : 'Deactivated'}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-500">
                                    {s.class_name} - {s.section} • {s.email} • Phone: {s.phone || s.parent_phone || '—'}
                                  </p>
                                  {s.parent_name && (
                                    <p className="text-[11px] text-slate-400">
                                      Parent: {s.parent_name} ({s.parent_phone || '—'})
                                    </p>
                                  )}
                                  {s.student_updated_password && (
                                    <div className="mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px]">
                                      <FileKey2 className="w-3 h-3 text-emerald-600" />
                                      <span className="text-emerald-800 font-semibold">Updated Password:</span>
                                      <span className="font-mono font-extrabold text-emerald-900 select-all">
                                        {s.student_updated_password}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => void handleCopyPasswordUpdate(`stu-row-${s.id}`, s.student_updated_password)}
                                        className="ml-1 text-emerald-700 hover:text-emerald-900 cursor-pointer"
                                        title="Copy updated password"
                                      >
                                        {copiedPasswordUpdateId === `stu-row-${s.id}` ? (
                                          <Check className="w-3 h-3" />
                                        ) : (
                                          <Copy className="w-3 h-3" />
                                        )}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenResetModal({
                                      user_id: s.user_id || s.id,
                                      name: s.name,
                                      role: 'STUDENT',
                                      email: s.email,
                                      login_id: s.student_id,
                                      academy_name: selectedSchoolDetail.school.academy_name,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-amber-200 text-amber-800 bg-amber-50/70 hover:bg-amber-100 transition-colors"
                                >
                                  <KeyRound className="w-3 h-3" />
                                  Reset Password
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleUserStatus(s.user_id, !s.is_active)}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                                    s.is_active
                                      ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                                      : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                                  }`}
                                >
                                  {s.is_active ? 'Deactivate' : 'Activate'}
                                </button>
                              </div>
                            </div>
                          ))}
                        {(selectedSchoolDetail.students || []).length === 0 && (
                          <div className="p-6 text-center text-xs text-slate-400">
                            No students added in this school yet.
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Content & Activity in School */}
                  {schoolInspectorTab === 'content' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                          <span className="text-[11px] text-slate-500">Classes Created</span>
                          <div className="text-xl font-bold text-slate-900 mt-1">
                            {selectedSchoolDetail.classes?.length || 0}
                          </div>
                        </div>
                        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                          <span className="text-[11px] text-slate-500">Notes Uploaded</span>
                          <div className="text-xl font-bold text-slate-900 mt-1">
                            {selectedSchoolDetail.materials?.length || 0}
                          </div>
                        </div>
                        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                          <span className="text-[11px] text-slate-500">CBT Tests / Submissions</span>
                          <div className="text-xl font-bold text-slate-900 mt-1">
                            {selectedSchoolDetail.tests?.length || 0} / {selectedSchoolDetail.stats?.test_results_count || 0}
                          </div>
                        </div>
                        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                          <span className="text-[11px] text-slate-500">Attendance / Marks Entries</span>
                          <div className="text-xl font-bold text-slate-900 mt-1">
                            {selectedSchoolDetail.stats?.attendance_count || 0} / {selectedSchoolDetail.stats?.marks_count || 0}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                            Uploaded Notes & Materials ({selectedSchoolDetail.materials?.length || 0})
                          </h4>
                          <div className="space-y-2 max-h-64 overflow-y-auto">
                            {(selectedSchoolDetail.materials || []).length === 0 ? (
                              <p className="text-xs text-slate-400">No notes uploaded yet.</p>
                            ) : (
                              selectedSchoolDetail.materials.map((m: any) => (
                                <div key={m.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                                  <div className="font-semibold text-slate-900">{m.title}</div>
                                  <div className="text-[11px] text-slate-500">
                                    {m.subject} • {m.class_name} • By {m.author_teacher_name || m.teacher_name || 'Faculty'}
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>

                        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                            Tests, Assignments & Announcements
                          </h4>
                          <div className="space-y-2 max-h-64 overflow-y-auto">
                            {(selectedSchoolDetail.tests || []).map((tst: any) => (
                              <div key={tst.id} className="p-2.5 rounded-xl bg-indigo-50/50 border border-indigo-100 text-xs">
                                <span className="text-[10px] font-bold text-indigo-700 uppercase">CBT Test</span>
                                <div className="font-semibold text-slate-900">{tst.title}</div>
                                <div className="text-[11px] text-slate-500">{tst.subject} • {tst.class_name}</div>
                              </div>
                            ))}
                            {(selectedSchoolDetail.assignments || []).map((asg: any) => (
                              <div key={asg.id} className="p-2.5 rounded-xl bg-emerald-50/50 border border-emerald-100 text-xs">
                                <span className="text-[10px] font-bold text-emerald-700 uppercase">Assignment</span>
                                <div className="font-semibold text-slate-900">{asg.title}</div>
                                <div className="text-[11px] text-slate-500">{asg.subject} • Due: {asg.due_date || 'N/A'}</div>
                              </div>
                            ))}
                            {(selectedSchoolDetail.announcements || []).map((ann: any) => (
                              <div key={ann.id} className="p-2.5 rounded-xl bg-amber-50/50 border border-amber-100 text-xs">
                                <span className="text-[10px] font-bold text-amber-700 uppercase">Announcement</span>
                                <div className="font-semibold text-slate-900">{ann.title}</div>
                              </div>
                            ))}
                            {(selectedSchoolDetail.tests?.length || 0) === 0 &&
                              (selectedSchoolDetail.assignments?.length || 0) === 0 &&
                              (selectedSchoolDetail.announcements?.length || 0) === 0 && (
                                <p className="text-xs text-slate-400">No tests, assignments, or announcements yet.</p>
                              )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Branding, Round Stamp & Signature Studio */}
                  {schoolInspectorTab === 'branding' && (
                    <SchoolBrandingStudio
                      school={selectedSchoolDetail.school}
                      onToast={showToast}
                      onSaved={(updatedProfile) => {
                        setSelectedSchoolDetail((prev: any) =>
                          prev
                            ? {
                                ...prev,
                                school: {
                                  ...prev.school,
                                  school_profile: updatedProfile,
                                },
                              }
                            : prev
                        );
                      }}
                    />
                  )}

                  {/* School All-Class Chats & Community Oversight */}
                  {schoolInspectorTab === 'community' && (
                    <StudentCommunityHub
                      mode="admin"
                      initialSchoolId={selectedSchoolDetail.school.academy_id}
                      lockSchool
                    />
                  )}

                  {/* School Photo Gallery Oversight */}
                  {schoolInspectorTab === 'gallery' && (
                    <ClassGallery
                      role="ADMIN"
                      currentUserId={user?.id || 'super-admin'}
                      initialSchoolId={selectedSchoolDetail.school.academy_id}
                      lockSchool
                    />
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-col sm:flex-row gap-3 justify-between">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={schoolSearch}
                    onChange={(e) => setSchoolSearch(e.target.value)}
                    placeholder="Search school name, code, principal, owner email..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                  />
                </div>
                <div className="flex gap-1.5">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'active', label: 'Active' },
                    { id: 'suspended', label: 'Deactivated' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setSchoolStatusFilter(st.id as any)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                        schoolStatusFilter === st.id
                          ? 'bg-indigo-800 text-white'
                          : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/80'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Schools List */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredSchools.length === 0 ? (
                  <div className="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">
                    No matching registered schools found.
                  </div>
                ) : (
                  filteredSchools.map((s) => (
                    <div
                      key={s.academy_id}
                      className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col justify-between gap-4 hover:border-indigo-300 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={s.academy_logo || '/logo.png'}
                            alt={s.academy_name}
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 rounded-xl object-contain bg-slate-50 border border-slate-200 p-0.5 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h3 className="text-sm font-bold text-slate-900 truncate">
                                {s.academy_name}
                              </h3>
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                                  s.is_active
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-rose-100 text-rose-700'
                                }`}
                              >
                                {s.is_active ? 'Active' : 'Deactivated'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 truncate">
                              Code: <span className="font-mono font-semibold">{s.academy_code || 'N/A'}</span> • Owner: {s.owner_name}
                            </p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {s.owner_email}
                              {s.principal_name ? ` • Principal: ${s.principal_name}` : ''}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-2 text-center bg-slate-50 rounded-xl p-2.5 text-[11px]">
                        <div>
                          <div className="font-bold text-slate-900">{s.counts?.teachers || 0}</div>
                          <div className="text-slate-500">Teachers</div>
                        </div>
                        <div>
                          <div className="font-bold text-slate-900">{s.counts?.students || 0}</div>
                          <div className="text-slate-500">Students</div>
                        </div>
                        <div>
                          <div className="font-bold text-slate-900">{s.counts?.materials || 0}</div>
                          <div className="text-slate-500">Notes</div>
                        </div>
                        <div>
                          <div className="font-bold text-slate-900">{s.counts?.tests || 0}</div>
                          <div className="text-slate-500">Tests</div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] px-2.5 py-2 rounded-xl bg-indigo-50/60 border border-indigo-100">
                        <span className="font-semibold text-indigo-900">
                          Assigned Modules: {(s.enabled_features || []).length} / {ALL_SCHOOL_FEATURE_KEYS.length}
                        </span>
                        <span className="text-indigo-700 truncate max-w-[180px]">
                          {(s.enabled_features || []).length === 0
                            ? 'Standard Only'
                            : `${(s.enabled_features || []).length} Active`}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openSchoolDetail(s.academy_id)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-indigo-800 text-white text-xs font-semibold hover:bg-indigo-900 transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Inspect & Modules
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenSchoolPreview(s.academy_id)}
                          title="Open read-only dashboard preview for this school"
                          className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold hover:bg-amber-100 transition-colors"
                        >
                          <MonitorPlay className="w-3.5 h-3.5" />
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleSchoolStatus(s.academy_id, !s.is_active)}
                          className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                            s.is_active
                              ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                              : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                          }`}
                        >
                          {s.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 4: ALL MEMBERS DIRECTORY */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search any teacher or student by name, email, phone, ID, school..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                value={memberRoleFilter}
                onChange={(e) => setMemberRoleFilter(e.target.value as any)}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
              >
                <option value="all">All Roles</option>
                <option value="TEACHER">Teachers Only</option>
                <option value="STUDENT">Students Only</option>
              </select>
              <select
                value={memberStatusFilter}
                onChange={(e) => setMemberStatusFilter(e.target.value as any)}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
              >
                <option value="all">All Status</option>
                <option value="active">Active Only</option>
                <option value="inactive">Deactivated Only</option>
              </select>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="divide-y divide-slate-100">
              {filteredMembers.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">No members found.</div>
              ) : (
                filteredMembers.map((m) => (
                  <div
                    key={`${m.role}-${m.member_id}`}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-slate-900">{m.name}</span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                            m.role === 'TEACHER'
                              ? 'bg-indigo-100 text-indigo-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {m.role}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                          {m.code_id}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                            m.is_active
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {m.is_active ? 'Active' : 'Deactivated'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        {m.email} • {m.phone || 'No phone'} • School: <strong>{m.academy_name}</strong> ({m.class_info})
                      </p>
                    </div>

                    {!m.is_super_admin && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenResetModal({
                              user_id: m.user_id || m.member_id,
                              name: m.name,
                              role: m.role,
                              email: m.email,
                              login_id: m.code_id,
                              academy_name: m.academy_name,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-amber-200 text-amber-800 bg-amber-50/70 hover:bg-amber-100 transition-colors"
                        >
                          <KeyRound className="w-3 h-3" />
                          Reset Password
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleUserStatus(m.user_id, !m.is_active)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            m.is_active
                              ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                              : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                          }`}
                        >
                          {m.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: PLATFORM BROADCAST */}
      {activeTab === 'broadcast' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs max-w-2xl">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-indigo-600" />
            Send Platform Announcement
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Deliver instant notifications directly to teachers, students, or a specific registered school.
          </p>

          <form onSubmit={handleSendBroadcast} className="space-y-4 mt-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Target Audience</label>
              <select
                value={broadcastTarget}
                onChange={(e) => setBroadcastTarget(e.target.value as any)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
              >
                <option value="all_users">All Platform Users (Teachers & Students)</option>
                <option value="all_teachers">All Teachers / School Admins</option>
                <option value="all_students">All Enrolled Students</option>
                <option value="academy">Specific School / Institution</option>
              </select>
            </div>

            {broadcastTarget === 'academy' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Select School</label>
                <select
                  required
                  value={broadcastAcademyId}
                  onChange={(e) => setBroadcastAcademyId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                >
                  <option value="">Choose a school...</option>
                  {schools.map((s) => (
                    <option key={s.academy_id} value={s.academy_id}>
                      {s.academy_name} ({s.academy_code || 'No Code'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Notification Title</label>
              <input
                type="text"
                required
                value={broadcastTitle}
                onChange={(e) => setBroadcastTitle(e.target.value)}
                placeholder="e.g. Scheduled Maintenance or Important Update"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Message</label>
              <textarea
                rows={4}
                required
                value={broadcastMessage}
                onChange={(e) => setBroadcastMessage(e.target.value)}
                placeholder="Write the message to deliver..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
              />
            </div>

            <button
              type="submit"
              disabled={broadcasting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-800 text-white text-xs font-bold hover:bg-indigo-900 transition-colors disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{broadcasting ? 'Sending...' : 'Deliver Broadcast'}</span>
            </button>
          </form>
        </div>
      )}

      {/* TAB: SECURITY, PASSWORD NOTIFICATIONS & ALL-USER LOGIN DEVICE HISTORY */}
      {activeTab === 'security' && (
        <div className="space-y-5">
          {/* Student Password Update Notifications (All Schools) */}
          <div className="bg-white rounded-2xl border border-emerald-200 shadow-xs overflow-hidden">
            <div className="px-5 py-4 bg-gradient-to-r from-emerald-50 to-teal-50/60 border-b border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <FileKey2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                    <span>Student Password Update Notifications (All Schools)</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold">
                      {passwordUpdates.length} Total
                    </span>
                    {unreadPasswordUpdatesCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                        {unreadPasswordUpdatesCount} Unread
                      </span>
                    )}
                  </h2>
                  <p className="text-[11px] text-slate-600">
                    Every password update by any student across all registered schools appears here with the new password and alert message.
                  </p>
                </div>
              </div>

              {unreadPasswordUpdatesCount > 0 && (
                <button
                  type="button"
                  disabled={markingPasswordUpdates}
                  onClick={() => void handleMarkPasswordUpdatesSeen()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 self-start sm:self-auto"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Mark All Seen</span>
                </button>
              )}
            </div>

            <div className="p-3.5 border-b border-slate-100 flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={passwordUpdateSearch}
                  onChange={(e) => setPasswordUpdateSearch(e.target.value)}
                  placeholder="Search student name, ID, roll no, class, school, or password..."
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200"
                />
              </div>
              <select
                value={passwordUpdateSchoolFilter}
                onChange={(e) => setPasswordUpdateSchoolFilter(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
              >
                <option value="all">All Schools</option>
                {Array.from(
                  new Map(
                    [
                      ...schools.map((s) => [s.academy_id, s.academy_name] as [string, string]),
                      ...passwordUpdates.map((p) => [p.academy_id, p.academy_name] as [string, string]),
                    ]
                  ).entries()
                ).map(([aid, aname]) => (
                  <option key={aid} value={aid}>
                    {aname}
                  </option>
                ))}
              </select>
            </div>

            <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
              {(() => {
                const q = passwordUpdateSearch.trim().toLowerCase();
                const filteredUpdates = passwordUpdates.filter((pu) => {
                  if (passwordUpdateSchoolFilter !== 'all' && pu.academy_id !== passwordUpdateSchoolFilter) {
                    return false;
                  }
                  if (!q) return true;
                  return (
                    (pu.student_name || '').toLowerCase().includes(q) ||
                    (pu.student_id || '').toLowerCase().includes(q) ||
                    (pu.roll_number || '').toLowerCase().includes(q) ||
                    (pu.class_name || '').toLowerCase().includes(q) ||
                    (pu.academy_name || '').toLowerCase().includes(q) ||
                    (pu.updated_password || '').toLowerCase().includes(q)
                  );
                });

                if (filteredUpdates.length === 0) {
                  return (
                    <div className="p-8 text-center text-xs text-slate-400">
                      No student password updates recorded matching this filter yet.
                    </div>
                  );
                }

                return filteredUpdates.map((pu) => {
                  const isHidden = !!hiddenPasswordUpdateIds[pu.id];
                  return (
                    <div
                      key={pu.id}
                      className={`p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                        !pu.seen_by_admin ? 'bg-emerald-50/40' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {!pu.seen_by_admin && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold uppercase">
                              New
                            </span>
                          )}
                          <span className="text-xs sm:text-sm font-bold text-slate-900">
                            {pu.student_name}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 font-mono text-[10px] font-bold">
                            {pu.student_id} · Roll #{pu.roll_number}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                            {pu.class_name} - Sec {pu.section}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-violet-50 text-violet-800 text-[10px] font-bold">
                            {pu.academy_name}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700">
                          {pu.student_name} ({pu.student_id} • {pu.class_name} - Sec {pu.section}, {pu.academy_name}) updated their portal password to:{' '}
                          <span className="font-mono font-extrabold text-emerald-800">
                            {isHidden ? '••••••••' : pu.updated_password}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Source: {pu.change_source === 'first_login' ? 'First Login Security Setup' : 'Student Profile Settings'} •{' '}
                          {formatDateTime(pu.updated_at)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200">
                          <span className="text-[10px] font-bold uppercase text-emerald-700">New Password:</span>
                          <span className="font-mono text-xs font-extrabold text-emerald-900 select-all">
                            {isHidden ? '••••••••' : pu.updated_password}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setHiddenPasswordUpdateIds((prev) => ({ ...prev, [pu.id]: !prev[pu.id] }))
                          }
                          className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                          title={isHidden ? 'Show password' : 'Hide password'}
                        >
                          {isHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyPasswordUpdate(pu.id, pu.updated_password)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          {copiedPasswordUpdateId === pu.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedPasswordUpdateId === pu.id ? 'Copied' : 'Copy'}</span>
                        </button>
                        {!pu.seen_by_admin && (
                          <button
                            type="button"
                            disabled={markingPasswordUpdates}
                            onClick={() => void handleMarkPasswordUpdatesSeen(pu.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Mark Seen</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={securitySearch}
                onChange={(e) => setSecuritySearch(e.target.value)}
                placeholder="Search user, school, device, IP, or login ID..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200"
              />
            </div>
            <select
              value={securityRoleFilter}
              onChange={(e) => setSecurityRoleFilter(e.target.value as any)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
            >
              <option value="all">All Roles</option>
              <option value="TEACHER">Teachers</option>
              <option value="STUDENT">Students</option>
              <option value="ADMIN">Admins</option>
            </select>
          </div>

          {/* All Users Last Login Summary */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>All Users — Last Login Time &amp; Device Status ({securitySummaries.length})</span>
              </h2>
            </div>

            <div className="divide-y divide-slate-100">
              {securitySummaries
                .filter((u) => {
                  if (securityRoleFilter !== 'all' && u.role !== securityRoleFilter) return false;
                  const q = securitySearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    (u.name || '').toLowerCase().includes(q) ||
                    (u.email || '').toLowerCase().includes(q) ||
                    (u.login_id || '').toLowerCase().includes(q) ||
                    (u.academy_name || '').toLowerCase().includes(q) ||
                    (u.last_device_label || '').toLowerCase().includes(q) ||
                    (u.last_ip_address || '').toLowerCase().includes(q)
                  );
                })
                .map((u) => (
                  <div
                    key={u.user_id}
                    className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-bold text-slate-900">{u.name}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            u.role === 'ADMIN'
                              ? 'bg-emerald-100 text-emerald-800'
                              : u.role === 'TEACHER'
                              ? 'bg-indigo-100 text-indigo-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {u.role}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          v{u.session_version || 1} · {u.active_sessions || 0} active
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        {u.email} · {u.academy_name} · ID: <span className="font-mono">{u.login_id}</span>
                      </p>
                      <p className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2">
                        <span>
                          Last Login: <strong>{formatDateTime(u.last_login_at)}</strong>
                        </span>
                        <span>·</span>
                        <span>{u.last_device_label}</span>
                        <span>·</span>
                        <span className="font-mono">IP: {u.last_ip_address}</span>
                      </p>
                    </div>

                    {!u.is_super_admin && (
                      <div className="flex items-center gap-2 shrink-0">
                        {confirmForceLogoutUser === u.user_id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={forcingLogoutUserId === u.user_id}
                              onClick={() => void handleForceLogoutUser(u.user_id)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              {forcingLogoutUserId === u.user_id ? '...' : 'Confirm Revoke'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmForceLogoutUser(null)}
                              className="px-2 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmForceLogoutUser(u.user_id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 bg-rose-50/70 hover:bg-rose-100 text-xs font-semibold cursor-pointer"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            <span>Force Logout All</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
            </div>
          </div>

          {/* Live Platform Device Login History */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-600" />
                <span>Platform Login Device Audit Log ({securityHistory.length})</span>
              </h3>
            </div>

            {securityHistory.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No login activity recorded yet. New teacher and student logins will appear here.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
                {securityHistory
                  .filter((h) => {
                    if (securityRoleFilter !== 'all' && h.role !== securityRoleFilter) return false;
                    const q = securitySearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      (h.user_name || '').toLowerCase().includes(q) ||
                      (h.user_email || '').toLowerCase().includes(q) ||
                      (h.academy_name || '').toLowerCase().includes(q) ||
                      (h.device_label || '').toLowerCase().includes(q) ||
                      (h.ip_address || '').toLowerCase().includes(q)
                    );
                  })
                  .map((entry) => (
                    <div
                      key={entry.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
                          {entry.device_type === 'Mobile' ? (
                            <Smartphone className="w-4 h-4 text-emerald-600" />
                          ) : entry.device_type === 'Tablet' ? (
                            <Tablet className="w-4 h-4 text-amber-600" />
                          ) : (
                            <Laptop className="w-4 h-4 text-indigo-600" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-slate-900">{entry.user_name}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold">
                              {entry.role}
                            </span>
                            <span className="text-[11px] text-slate-600">{entry.device_label}</span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                            {entry.academy_name || 'Academiq'} · IP: <span className="font-mono">{entry.ip_address}</span> ·{' '}
                            <span className="tabular-nums">{formatDateTime(entry.logged_in_at)}</span>
                          </p>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold self-start sm:self-auto ${
                          entry.revoked
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {entry.revoked ? 'Revoked' : 'Active'}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: USER FEEDBACK & BUG REPORTS INBOX */}
      {activeTab === 'feedback' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <p className="text-[11px] text-slate-500 font-semibold">Total Submissions</p>
              <p className="text-2xl font-black text-slate-900 mt-1 tabular-nums">{feedbackCounts.total}</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <p className="text-[11px] text-amber-700 font-semibold">Open</p>
              <p className="text-2xl font-black text-amber-700 mt-1 tabular-nums">{feedbackCounts.open}</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <p className="text-[11px] text-indigo-700 font-semibold">Reviewed</p>
              <p className="text-2xl font-black text-indigo-700 mt-1 tabular-nums">{feedbackCounts.reviewed}</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <p className="text-[11px] text-emerald-700 font-semibold">Resolved</p>
              <p className="text-2xl font-black text-emerald-700 mt-1 tabular-nums">{feedbackCounts.resolved}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {(['all', 'open', 'reviewed', 'resolved'] as const).map((statusKey) => (
              <button
                key={statusKey}
                type="button"
                onClick={() => setFeedbackFilter(statusKey)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize cursor-pointer ${
                  feedbackFilter === statusKey
                    ? 'bg-indigo-800 text-white'
                    : 'bg-white border border-slate-200 text-slate-600'
                }`}
              >
                {statusKey}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {feedbackList.filter((f) => feedbackFilter === 'all' || f.status === feedbackFilter).length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">
                No feedback or bug reports in this filter.
              </div>
            ) : (
              feedbackList
                .filter((f) => feedbackFilter === 'all' || f.status === feedbackFilter)
                .map((fb) => (
                  <div
                    key={fb.id}
                    className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-slate-900">{fb.subject}</span>
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 text-[10px] font-bold uppercase">
                            {fb.category.replace('_', ' ')}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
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
                        <p className="text-[11px] text-slate-500">
                          By <strong>{fb.user_name}</strong> ({fb.user_role}) · {fb.academy_name || 'Campus'} ·{' '}
                          {fb.device_label || 'Web'} {fb.current_view ? `· View: ${fb.current_view}` : ''} ·{' '}
                          {formatDateTime(fb.created_at)}
                        </p>
                      </div>

                      {typeof fb.rating === 'number' && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          {[1, 2, 3, 4, 5].map((st) => (
                            <Star
                              key={st}
                              className={`w-3.5 h-3.5 ${
                                st <= fb.rating! ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
                              }`}
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    <p className="text-xs text-slate-700 bg-slate-50 rounded-xl p-3 border border-slate-200">
                      {fb.message}
                    </p>

                    <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                      <input
                        type="text"
                        value={feedbackDraftNotes[fb.id] ?? fb.admin_note ?? ''}
                        onChange={(e) =>
                          setFeedbackDraftNotes((prev) => ({ ...prev, [fb.id]: e.target.value }))
                        }
                        placeholder="Add optional admin note..."
                        className="flex-1 px-3 py-1.5 text-xs rounded-xl border border-slate-200"
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        {(['open', 'reviewed', 'resolved'] as const).map((nextStatus) => (
                          <button
                            key={nextStatus}
                            type="button"
                            disabled={savingFeedbackId === fb.id}
                            onClick={() => void handleUpdateFeedbackStatus(fb.id, nextStatus)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold capitalize cursor-pointer border ${
                              fb.status === nextStatus
                                ? 'bg-indigo-800 text-white border-indigo-800'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {nextStatus}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ))
            )}
          </div>
        </div>
      )}

      {/* Admin Support Action: Temporary Password Reset Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-md p-4">
          <div className="w-full max-w-md glass-modal rounded-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-gradient-to-r from-indigo-800 to-indigo-950 px-5 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center">
                  <KeyRound className="w-4 h-4 text-amber-300" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">
                    {resetResult ? 'Temporary Password Generated' : 'Reset Member Password'}
                  </h3>
                  <p className="text-[11px] text-indigo-200">
                    Admin Support Action • {resetTarget.role}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setResetTarget(null);
                  setResetResult(null);
                }}
                className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {!resetResult ? (
                <>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Member:</span>
                      <span className="font-bold text-slate-900">{resetTarget.name}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Login ID:</span>
                      <span className="font-mono font-semibold text-slate-800">
                        {resetTarget.login_id || '—'}
                      </span>
                    </div>
                    {resetTarget.email && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Email:</span>
                        <span className="font-medium text-slate-800 truncate">{resetTarget.email}</span>
                      </div>
                    )}
                    {resetTarget.academy_name && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">School:</span>
                        <span className="font-medium text-slate-800">{resetTarget.academy_name}</span>
                      </div>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    Generating a temporary password will immediately invalidate their old password and prompt them to set a new permanent password when they next sign in.
                  </p>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setResetTarget(null)}
                      className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmResetPassword}
                      disabled={resettingPassword}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold disabled:opacity-50"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{resettingPassword ? 'Generating...' : 'Generate Temp Password'}</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-2 text-xs">
                    <div className="flex items-center gap-2 text-emerald-800 font-bold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Password Reset Successful</span>
                    </div>
                    <div className="grid grid-cols-1 gap-1 text-slate-700 pt-1">
                      <div>
                        <span className="text-slate-500">User:</span>{' '}
                        <strong>{resetResult.name}</strong> ({resetResult.role})
                      </div>
                      <div>
                        <span className="text-slate-500">Login ID / Email:</span>{' '}
                        <span className="font-mono font-semibold">{resetResult.login_id}</span>
                        {resetResult.email ? ` • ${resetResult.email}` : ''}
                      </div>
                    </div>
                    <div className="mt-2 p-3 rounded-lg bg-white border border-emerald-300 flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 block">
                          Temporary Password (Shown Once)
                        </span>
                        <span className="text-base font-mono font-extrabold text-slate-900 tracking-wide select-all">
                          {resetResult.temporary_password}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyResetCredentials}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-800 text-white text-xs font-semibold hover:bg-indigo-900 transition-colors shrink-0"
                      >
                        {copiedReset ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-300" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                    Share this temporary password privately with the member. On next login, they will be asked to choose their own permanent password.
                  </p>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setResetTarget(null);
                        setResetResult(null);
                      }}
                      className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
                    >
                      Done
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
