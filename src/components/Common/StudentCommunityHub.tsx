import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MessagesSquare,
  ShieldCheck,
  Search,
  Plus,
  Paperclip,
  Image as ImageIcon,
  FileText,
  FileSpreadsheet,
  Presentation,
  Music,
  Link2,
  BarChart3,
  Pin,
  Lock,
  Unlock,
  CheckCircle2,
  Trash2,
  ThumbsUp,
  MessageCircle,
  Bookmark,
  Download,
  Eye,
  X,
  Send,
  Sparkles,
  BookOpen,
  School,
  RefreshCw,
  LayoutList,
  MessageSquareText,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import {
  CommunityAttachment,
  CommunityCategory,
  CommunityPost,
} from '../../types';
import {
  downloadCommunityAttachment,
  getAttachmentTypeLabel,
  readCommunityAttachmentFile,
} from '../../utils/communityMedia';
import { sanitizeHref } from '../../utils/urlValidation';

interface StudentCommunityHubProps {
  mode: 'student' | 'teacher' | 'admin';
  initialSchoolId?: string;
  lockSchool?: boolean;
}

const CATEGORY_META: Record<
  CommunityCategory,
  { label: string; badgeClass: string }
> = {
  notes_share: {
    label: 'Notes Share',
    badgeClass: 'bg-emerald-500/15 text-emerald-800 border-emerald-300/60',
  },
  doubt_help: {
    label: 'Doubt Help',
    badgeClass: 'bg-indigo-500/15 text-indigo-900 border-indigo-300/60',
  },
  school_talk: {
    label: 'School Talk',
    badgeClass: 'bg-amber-500/15 text-amber-900 border-amber-300/60',
  },
  homework: {
    label: 'Homework',
    badgeClass: 'bg-rose-500/15 text-rose-800 border-rose-300/60',
  },
  exam_prep: {
    label: 'Exam Prep',
    badgeClass: 'bg-purple-500/15 text-purple-900 border-purple-300/60',
  },
};

const QUICK_FILTERS = [
  { id: 'all', label: 'All Posts' },
  { id: 'pinned', label: 'Pinned' },
  { id: 'photos', label: 'Photos' },
  { id: 'docs', label: 'PDFs & Docs' },
  { id: 'polls', label: 'Polls' },
  { id: 'solved', label: 'Solved' },
  { id: 'saved', label: 'Saved' },
] as const;

type QuickFilterId = (typeof QUICK_FILTERS)[number]['id'];

function canonicalClassMatch(val?: string | null): string {
  const s = typeof val === 'string' ? val.trim().toLowerCase().replace(/\s+/g, ' ') : '';
  if (!s) return '';
  const m = s.match(/^(?:class|grade|std|standard)?\s*(\d{1,2})(?:st|nd|rd|th)?$/i);
  return m ? `class ${parseInt(m[1], 10)}` : s;
}

function formatRelativeTime(iso?: string): string {
  if (!iso) return 'Just now';
  try {
    const diffMs = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 7) return `${days}d ago`;
    return new Date(iso).toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return iso;
  }
}

export const StudentCommunityHub: React.FC<StudentCommunityHubProps> = ({
  mode,
  initialSchoolId,
  lockSchool = false,
}) => {
  const { user, student, teacher } = useAuth();
  const currentActorId = user?.id || student?.id || teacher?.id || 'local-user';
  const studentAutoClass = student?.class_name?.trim() || 'General';

  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [classes, setClasses] = useState<string[]>(
    mode === 'student' ? [studentAutoClass] : ['General']
  );
  const [detectedClass, setDetectedClass] = useState<string>(studentAutoClass);
  const [academyName, setAcademyName] = useState<string>('Academiq Campus');
  const [adminSchools, setAdminSchools] = useState<
    Array<{ academy_id: string; academy_name: string; academy_code: string; post_count: number }>
  >([]);

  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(initialSchoolId || 'all');
  const [selectedClassRoom, setSelectedClassRoom] = useState<string>(
    mode === 'student' ? studentAutoClass : 'all'
  );
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [quickFilter, setQuickFilter] = useState<QuickFilterId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [layoutMode, setLayoutMode] = useState<'community' | 'chat'>('community');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Quick Chat Bar state (instant 1-click chat + attachments)
  const [quickChatText, setQuickChatText] = useState('');
  const [quickChatAtts, setQuickChatAtts] = useState<CommunityAttachment[]>([]);
  const [sendingQuickChat, setSendingQuickChat] = useState(false);
  const quickFileInputRef = useRef<HTMLInputElement | null>(null);

  // Full Post Composer state
  const [showComposer, setShowComposer] = useState(false);
  const [composeClass, setComposeClass] = useState<string>(
    mode === 'student' ? studentAutoClass : 'General'
  );
  const [composeAcademyId, setComposeAcademyId] = useState<string>(initialSchoolId || '');
  const [composeCategory, setComposeCategory] = useState<CommunityCategory>('notes_share');
  const [composeTitle, setComposeTitle] = useState('');
  const [composeContent, setComposeContent] = useState('');
  const [composeAttachments, setComposeAttachments] = useState<CommunityAttachment[]>([]);
  const [composePin, setComposePin] = useState(false);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [showPollBuilder, setShowPollBuilder] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [submittingPost, setSubmittingPost] = useState(false);
  const [readingFiles, setReadingFiles] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Expanded reply threads & per-post reply inputs
  const [expandedPostIds, setExpandedPostIds] = useState<Record<string, boolean>>({});
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyAttachments, setReplyAttachments] = useState<Record<string, CommunityAttachment[]>>({});
  const [submittingReplyId, setSubmittingReplyId] = useState<string | null>(null);

  // Saved bookmarks stored locally
  const bookmarkKey = `academiq_community_saved_${currentActorId}`;
  const [savedIds, setSavedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(bookmarkKey);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Preview modals (Lightbox for Photos, Inline Reader for PDFs)
  const [previewImage, setPreviewImage] = useState<CommunityAttachment | null>(null);
  const [previewPdf, setPreviewPdf] = useState<CommunityAttachment | null>(null);

  const showToastMsg = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3200);
  };

  useEffect(() => {
    if (initialSchoolId) {
      setSelectedSchoolId(initialSchoolId);
      setComposeAcademyId(initialSchoolId);
    }
  }, [initialSchoolId]);

  const loadFeed = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setError(null);

      if (mode === 'admin') {
        const res = await api.superAdmin.getCommunities();
        setAdminSchools(res.schools || []);
        setClasses(res.classes || ['General']);
        setPosts(res.posts || []);
        if (!composeAcademyId) {
          if (initialSchoolId) setComposeAcademyId(initialSchoolId);
          else if (res.schools?.length > 0) setComposeAcademyId(res.schools[0].academy_id);
        }
      } else if (mode === 'teacher') {
        const res = await api.teacher.getCommunity();
        setAcademyName(res.academy_name || teacher?.academy_name || 'Academiq Campus');
        setClasses(res.classes || ['General']);
        setPosts(res.posts || []);
      } else {
        const res = await api.student.getCommunity();
        const autoCls =
          (res as any).detected_class || res.default_class || student?.class_name?.trim() || 'General';
        setAcademyName(res.academy_name || student?.academy_name || 'Academiq Campus');
        setDetectedClass(autoCls);
        setClasses([autoCls]);
        setSelectedClassRoom(autoCls);
        setComposeClass(autoCls);
        setPosts(res.posts || []);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load community posts.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadFeed();
  }, [mode, initialSchoolId]);

  // Keep student strictly locked to their auto-detected class
  useEffect(() => {
    if (mode === 'student' && student?.class_name?.trim()) {
      const auto = student.class_name.trim();
      setDetectedClass(auto);
      setSelectedClassRoom(auto);
      setComposeClass(auto);
    }
  }, [mode, student?.class_name]);

  // For teachers/admin, sync composeClass when picking a specific class room
  useEffect(() => {
    if (mode !== 'student' && selectedClassRoom !== 'all') {
      setComposeClass(selectedClassRoom);
    }
  }, [mode, selectedClassRoom]);

  const toggleSavePost = (postId: string) => {
    setSavedIds((prev) => {
      const next = prev.includes(postId) ? prev.filter((id) => id !== postId) : [...prev, postId];
      try {
        localStorage.setItem(bookmarkKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleSelectComposerFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;
    setReadingFiles(true);
    setError(null);
    try {
      const parsed: CommunityAttachment[] = [];
      for (const file of files.slice(0, 6)) {
        const att = await readCommunityAttachmentFile(file);
        parsed.push(att);
      }
      setComposeAttachments((prev) => [...prev, ...parsed].slice(0, 8));
    } catch (err: any) {
      setError(err?.message || 'Could not attach selected file.');
    } finally {
      setReadingFiles(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSelectQuickChatFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;
    setError(null);
    try {
      const parsed: CommunityAttachment[] = [];
      for (const file of files.slice(0, 4)) {
        const att = await readCommunityAttachmentFile(file);
        parsed.push(att);
      }
      setQuickChatAtts((prev) => [...prev, ...parsed].slice(0, 5));
    } catch (err: any) {
      setError(err?.message || 'Could not attach selected file.');
    } finally {
      if (quickFileInputRef.current) quickFileInputRef.current.value = '';
    }
  };

  const handleSelectReplyFiles = async (postId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;
    setError(null);
    try {
      const parsed: CommunityAttachment[] = [];
      for (const file of files.slice(0, 3)) {
        const att = await readCommunityAttachmentFile(file);
        parsed.push(att);
      }
      setReplyAttachments((prev) => ({
        ...prev,
        [postId]: [...(prev[postId] || []), ...parsed].slice(0, 4),
      }));
    } catch (err: any) {
      setError(err?.message || 'Failed to read reply attachment.');
    } finally {
      e.target.value = '';
    }
  };

  const handleAddExternalLink = () => {
    const trimmedUrl = linkUrl.trim();
    if (!trimmedUrl) return;
    const normalizedUrl = /^https?:\/\//i.test(trimmedUrl) ? trimmedUrl : `https://${trimmedUrl}`;
    const newAtt: CommunityAttachment = {
      id: `lnk-${Date.now()}`,
      type: 'link',
      name: linkTitle.trim() || normalizedUrl,
      url: normalizedUrl,
      size: 'External Link',
    };
    setComposeAttachments((prev) => [...prev, newAtt]);
    setLinkTitle('');
    setLinkUrl('');
    setShowLinkInput(false);
  };

  const handleSendQuickChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickChatText.trim();
    if (!text && quickChatAtts.length === 0) return;

    const targetSchoolId =
      mode === 'admin'
        ? selectedSchoolId !== 'all'
          ? selectedSchoolId
          : composeAcademyId || adminSchools[0]?.academy_id || ''
        : undefined;

    if (mode === 'admin' && !targetSchoolId) {
      setError('Select a school above to send a chat message.');
      return;
    }

    const targetClass =
      mode === 'student'
        ? detectedClass
        : selectedClassRoom !== 'all'
        ? selectedClassRoom
        : 'General';

    setSendingQuickChat(true);
    setError(null);
    try {
      const payload = {
        academy_id: targetSchoolId,
        class_name: targetClass,
        category: 'school_talk' as CommunityCategory,
        title: '',
        content: text,
        attachments: quickChatAtts,
      };
      const created =
        mode === 'admin'
          ? await api.superAdmin.createCommunityPost(payload)
          : mode === 'teacher'
          ? await api.teacher.createCommunityPost(payload)
          : await api.student.createCommunityPost(payload);

      setPosts((prev) => [created, ...prev]);
      setQuickChatText('');
      setQuickChatAtts([]);
    } catch (err: any) {
      setError(err?.message || 'Failed to send message.');
    } finally {
      setSendingQuickChat(false);
    }
  };

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeTitle.trim() && !composeContent.trim() && composeAttachments.length === 0 && !showPollBuilder) {
      setError('Please write a message, attach a photo/PDF/file, or add a study poll.');
      return;
    }

    const effectiveAdminSchool =
      mode === 'admin'
        ? selectedSchoolId !== 'all'
          ? selectedSchoolId
          : composeAcademyId
        : undefined;

    if (mode === 'admin' && !effectiveAdminSchool) {
      setError('Please choose which school this post belongs to.');
      return;
    }

    let pollPayload: any = null;
    if (showPollBuilder) {
      const cleanOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
      if (!pollQuestion.trim() || cleanOpts.length < 2) {
        setError('A poll needs a question and at least 2 options.');
        return;
      }
      pollPayload = {
        question: pollQuestion.trim(),
        options: cleanOpts.map((text, idx) => ({ id: `opt-${Date.now()}-${idx}`, text, votes: [] })),
      };
    }

    setSubmittingPost(true);
    setError(null);
    try {
      const payload = {
        academy_id: effectiveAdminSchool,
        class_name: mode === 'student' ? detectedClass : composeClass || 'General',
        category: composeCategory,
        title: composeTitle.trim() || CATEGORY_META[composeCategory].label,
        content: composeContent.trim(),
        attachments: composeAttachments,
        poll: pollPayload,
        is_pinned: (mode === 'teacher' || mode === 'admin') && composePin,
      };

      const created =
        mode === 'admin'
          ? await api.superAdmin.createCommunityPost(payload)
          : mode === 'teacher'
          ? await api.teacher.createCommunityPost(payload)
          : await api.student.createCommunityPost(payload);

      setPosts((prev) => [created, ...prev]);
      setComposeTitle('');
      setComposeContent('');
      setComposeAttachments([]);
      setComposePin(false);
      setShowPollBuilder(false);
      setPollQuestion('');
      setPollOptions(['', '']);
      setShowComposer(false);
      showToastMsg(`Posted to ${payload.class_name}!`);
    } catch (err: any) {
      setError(err?.message || 'Failed to publish post.');
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleSendReply = async (postId: string) => {
    const text = (replyDrafts[postId] || '').trim();
    const atts = replyAttachments[postId] || [];
    if (!text && atts.length === 0) return;

    setSubmittingReplyId(postId);
    setError(null);
    try {
      const reply =
        mode === 'admin'
          ? await api.superAdmin.replyCommunityPost(postId, { content: text, attachments: atts })
          : mode === 'teacher'
          ? await api.teacher.replyCommunityPost(postId, { content: text, attachments: atts })
          : await api.student.replyCommunityPost(postId, { content: text, attachments: atts });

      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, replies: [...(p.replies || []), reply], updated_at: reply.created_at }
            : p
        )
      );
      setReplyDrafts((prev) => ({ ...prev, [postId]: '' }));
      setReplyAttachments((prev) => ({ ...prev, [postId]: [] }));
    } catch (err: any) {
      setError(err?.message || 'Failed to post reply.');
    } finally {
      setSubmittingReplyId(null);
    }
  };

  const handleToggleHelpful = async (postId: string) => {
    if (mode === 'admin') return;
    try {
      const res =
        mode === 'teacher'
          ? await api.teacher.toggleCommunityHelpful(postId)
          : await api.student.toggleCommunityHelpful(postId);
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, helpful_by: res.helpful_by || [] } : p))
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to update helpful reaction.');
    }
  };

  const handleVotePoll = async (postId: string, optionId: string) => {
    if (mode === 'admin') return;
    try {
      const res =
        mode === 'teacher'
          ? await api.teacher.voteCommunityPoll(postId, optionId)
          : await api.student.voteCommunityPoll(postId, optionId);
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, poll: res.poll } : p))
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to record vote.');
    }
  };

  const handleModerate = async (
    postId: string,
    patch: { is_pinned?: boolean; is_locked?: boolean; is_solved?: boolean }
  ) => {
    try {
      const updated =
        mode === 'admin'
          ? await api.superAdmin.moderateCommunityPost(postId, patch)
          : await api.teacher.moderateCommunityPost(postId, patch);
      setPosts((prev) =>
        prev
          .map((p) => (p.id === postId ? { ...p, ...updated } : p))
          .sort((a, b) => {
            if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) return a.is_pinned ? -1 : 1;
            return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
          })
      );
      showToastMsg('Post moderation updated.');
    } catch (err: any) {
      setError(err?.message || 'Moderation action failed.');
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      if (mode === 'admin') await api.superAdmin.deleteCommunityPost(postId);
      else if (mode === 'teacher') await api.teacher.deleteCommunityPost(postId);
      else await api.student.deleteCommunityPost(postId);

      setPosts((prev) => prev.filter((p) => p.id !== postId));
      showToastMsg('Post removed.');
    } catch (err: any) {
      setError(err?.message || 'Failed to delete post.');
    }
  };

  const handleDeleteReply = async (postId: string, replyId: string) => {
    try {
      if (mode === 'admin') await api.superAdmin.deleteCommunityReply(postId, replyId);
      else if (mode === 'teacher') await api.teacher.deleteCommunityReply(postId, replyId);
      else return;

      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, replies: (p.replies || []).filter((r) => r.id !== replyId) } : p
        )
      );
      showToastMsg('Reply deleted.');
    } catch (err: any) {
      setError(err?.message || 'Failed to delete reply.');
    }
  };

  const handleExportModerationLog = () => {
    const lines = [
      `ACADEMIQ CLASS CHAT & COMMUNITY EXPORT`,
      `Exported At: ${new Date().toLocaleString()}`,
      `Total Messages/Posts Shown: ${filteredPosts.length}`,
      '====================================================',
      '',
    ];
    filteredPosts.forEach((p, idx) => {
      lines.push(
        `#${idx + 1} [${p.academy_name} • ${p.class_name}] (${CATEGORY_META[p.category]?.label || p.category})`,
        ...(p.title ? [`Title: ${p.title}`] : []),
        `By: ${p.author_name} (${p.author_role}${p.author_class ? ` • ${p.author_class}` : ''}) at ${new Date(p.created_at).toLocaleString()}`,
        `Message: ${p.content || '(No text)'}`,
        `Attachments: ${(p.attachments || []).map((a) => `${a.name} (${a.type})`).join(', ') || 'None'}`,
        `Replies (${p.replies?.length || 0}):`,
        ...(p.replies || []).map((r) => `  - ${r.author_name} (${r.author_role}): ${r.content}`),
        '----------------------------------------------------',
        ''
      );
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `class-community-log-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const classPostCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0 };
    posts.forEach((p) => {
      if (mode === 'admin' && selectedSchoolId !== 'all' && p.academy_id !== selectedSchoolId) return;
      counts.all += 1;
      const cls = p.class_name || 'General';
      counts[cls] = (counts[cls] || 0) + 1;
    });
    return counts;
  }, [posts, mode, selectedSchoolId]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((p) => {
      if (mode === 'admin' && selectedSchoolId !== 'all' && p.academy_id !== selectedSchoolId) return false;

      if (mode === 'student') {
        if (canonicalClassMatch(p.class_name) !== canonicalClassMatch(detectedClass)) {
          return false;
        }
      } else if (
        selectedClassRoom !== 'all' &&
        canonicalClassMatch(p.class_name) !== canonicalClassMatch(selectedClassRoom)
      ) {
        return false;
      }

      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;

      if (quickFilter === 'pinned' && !p.is_pinned) return false;
      if (quickFilter === 'photos' && !(p.attachments || []).some((a) => a.type === 'image')) return false;
      if (
        quickFilter === 'docs' &&
        !(p.attachments || []).some((a) => ['pdf', 'doc', 'slides', 'spreadsheet', 'text'].includes(a.type))
      ) {
        return false;
      }
      if (quickFilter === 'polls' && !p.poll) return false;
      if (quickFilter === 'solved' && !p.is_solved) return false;
      if (quickFilter === 'saved' && !savedIds.includes(p.id)) return false;

      if (!q) return true;
      return (
        (p.title || '').toLowerCase().includes(q) ||
        (p.content || '').toLowerCase().includes(q) ||
        (p.author_name || '').toLowerCase().includes(q) ||
        (p.class_name || '').toLowerCase().includes(q) ||
        (p.academy_name || '').toLowerCase().includes(q) ||
        (p.attachments || []).some((a) => (a.name || '').toLowerCase().includes(q))
      );
    });
  }, [
    posts,
    mode,
    detectedClass,
    selectedSchoolId,
    selectedClassRoom,
    selectedCategory,
    quickFilter,
    savedIds,
    searchQuery,
  ]);

  const chatSortedPosts = useMemo(() => {
    return [...filteredPosts].sort(
      (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
    );
  }, [filteredPosts]);

  const renderAttachmentBadge = (att: CommunityAttachment, compact = false) => {
    if (att.type === 'image' && att.dataUrl) {
      return (
        <div
          key={att.id}
          className={`group relative overflow-hidden rounded-2xl border border-white/60 bg-white/60 shadow-xs ${
            compact ? 'w-32 h-24' : 'h-48 w-full'
          }`}
        >
          <img
            src={att.dataUrl}
            alt={att.name}
            onClick={() => setPreviewImage(att)}
            className="w-full h-full object-cover cursor-pointer transition-transform duration-200 group-hover:scale-105"
          />
          <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-slate-950/75 to-transparent flex items-center justify-between gap-2 text-white">
            <span className="text-[10px] font-medium truncate">{att.name}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                downloadCommunityAttachment(att);
              }}
              className="p-1 rounded-lg bg-white/20 hover:bg-white/35 transition-colors"
              title="Download Photo"
            >
              <Download className="w-3 h-3" />
            </button>
          </div>
        </div>
      );
    }

    if (att.type === 'audio' && att.dataUrl) {
      return (
        <div
          key={att.id}
          className="rounded-2xl bg-white/75 border border-rose-200/70 p-3 flex flex-col gap-2"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <Music className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 truncate">{att.name}</p>
                <p className="text-[10px] text-slate-500">Voice / Audio • {att.size || 'Audio'}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => downloadCommunityAttachment(att)}
              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
              title="Download Audio"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>
          <audio controls src={att.dataUrl} className="w-full h-8" />
        </div>
      );
    }

    if (att.type === 'link') {
      const safeLink = sanitizeHref(att.url);
      if (!safeLink) return null;
      return (
        <a
          key={att.id}
          href={safeLink}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-indigo-50/70 hover:bg-indigo-100/70 border border-indigo-200/70 text-xs transition-colors"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Link2 className="w-4 h-4 text-indigo-700 shrink-0" />
            <div className="min-w-0">
              <p className="font-semibold text-indigo-950 truncate">{att.name}</p>
              <p className="text-[10px] text-indigo-700/80 truncate">{safeLink}</p>
            </div>
          </div>
          <span className="text-[10px] font-bold text-indigo-800 shrink-0">Open Link</span>
        </a>
      );
    }

    const Icon =
      att.type === 'spreadsheet'
        ? FileSpreadsheet
        : att.type === 'slides'
        ? Presentation
        : FileText;

    const iconBg =
      att.type === 'pdf'
        ? 'bg-rose-100 text-rose-700'
        : att.type === 'doc'
        ? 'bg-indigo-100 text-indigo-800'
        : att.type === 'slides'
        ? 'bg-amber-100 text-amber-800'
        : att.type === 'spreadsheet'
        ? 'bg-emerald-100 text-emerald-700'
        : 'bg-slate-100 text-slate-700';

    return (
      <div
        key={att.id}
        className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-white/80 border border-slate-200/80 text-xs"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${iconBg}`}>
            <Icon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 truncate">{att.name}</p>
            <p className="text-[10px] text-slate-500">
              {getAttachmentTypeLabel(att.type)} {att.size ? `• ${att.size}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {att.type === 'pdf' && att.dataUrl && (
            <button
              type="button"
              onClick={() => setPreviewPdf(att)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-800 text-white text-[11px] font-semibold hover:bg-indigo-900"
            >
              <Eye className="w-3 h-3" />
              <span>Preview</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => downloadCommunityAttachment(att)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold"
          >
            <Download className="w-3 h-3" />
            <span>Save</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      {/* Hero Header */}
      <div
        className={`rounded-3xl p-6 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
          mode === 'student' ? 'glass-hero-student' : 'glass-hero-teacher'
        }`}
      >
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 backdrop-blur-md flex items-center justify-center shrink-0">
            <MessagesSquare className="w-6 h-6 text-amber-200" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                {mode === 'admin'
                  ? 'All Schools & Classes Chat Monitor'
                  : mode === 'teacher'
                  ? 'All Classes Chat & Community (Faculty Oversight)'
                  : `${detectedClass} — Student Class Chat & Community`}
              </h1>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/15 text-emerald-200 border border-white/20">
                {mode === 'student' ? 'Auto-Detected Class' : 'All Classes Visible'}
              </span>
            </div>
            <p className="text-xs text-white/85 mt-1">
              {mode === 'admin'
                ? 'Inspect and moderate peer student chats, shared notes, photos & PDFs across every class of every school.'
                : mode === 'teacher'
                ? `${academyName} • Switch between any class room to view student chats, share study files, or moderate.`
                : `${academyName} • Automatically connected to your ${detectedClass} classmates, school teachers & admin.`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Toggle: Community Feed vs Live Class Chat */}
          <div className="inline-flex rounded-xl bg-black/20 p-1 border border-white/15">
            <button
              type="button"
              onClick={() => setLayoutMode('community')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                layoutMode === 'community' ? 'bg-white text-indigo-950 shadow-xs' : 'text-white/85 hover:text-white'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span>Posts</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('chat')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                layoutMode === 'chat' ? 'bg-white text-indigo-950 shadow-xs' : 'text-white/85 hover:text-white'
              }`}
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              <span>Chat View</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => void loadFeed(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {mode === 'admin' && (
            <button
              type="button"
              onClick={handleExportModerationLog}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Log</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowComposer((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-indigo-950 font-bold text-xs shadow-md hover:bg-rose-50 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{showComposer ? 'Close Form' : 'Rich Post / Poll'}</span>
          </button>
        </div>
      </div>

      {/* Prominent English Guidelines & Visibility Notice */}
      <div className="glass-card rounded-2xl p-4 border-l-4 border-l-emerald-600 flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-800 flex items-center justify-center shrink-0 mt-0.5">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div className="space-y-1 text-xs leading-relaxed text-slate-700">
          <p className="font-bold text-slate-900">
            Peer Study &amp; Mutual Help Community Guidelines (English)
          </p>
          <p>
            This community is built strictly for students to help each other by sharing handwritten notes, PDFs, homework doubts, exam preparation tips, and positive school discussions inside their own class. To maintain a safe, respectful learning space, <strong>all teachers in this school and platform administrators can view every class room chat and moderate posts</strong>.
          </p>
        </div>
      </div>

      {toast && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="underline font-semibold">
            Dismiss
          </button>
        </div>
      )}

      {/* Rich Post Composer (Notes, Polls, Multi-Format Upload) */}
      {showComposer && (
        <form
          onSubmit={handlePublishPost}
          className="glass-card rounded-3xl p-5 space-y-4 border border-indigo-200/70"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-700" />
              <span>
                Share Study Post {mode === 'student' ? `in ${detectedClass}` : '(Notes, Photos, PDFs, Audio & Polls)'}
              </span>
            </h2>
            <button
              type="button"
              onClick={() => setShowComposer(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {mode === 'admin' && !lockSchool && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Target School
                </label>
                <select
                  value={composeAcademyId}
                  onChange={(e) => setComposeAcademyId(e.target.value)}
                  className="glass-input w-full px-3 py-2 rounded-xl text-xs font-medium"
                >
                  <option value="">Select School...</option>
                  {adminSchools.map((s) => (
                    <option key={s.academy_id} value={s.academy_id}>
                      {s.academy_name} ({s.academy_code || 'Campus'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Class Room Channel
              </label>
              {mode === 'student' ? (
                <div className="glass-input w-full px-3 py-2 rounded-xl text-xs font-bold text-emerald-800 bg-emerald-50/70">
                  {detectedClass} (Auto-Detected)
                </div>
              ) : (
                <select
                  value={composeClass}
                  onChange={(e) => setComposeClass(e.target.value)}
                  className="glass-input w-full px-3 py-2 rounded-xl text-xs font-medium"
                >
                  {classes.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls === 'General' ? 'General (All School)' : cls}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Topic Category
              </label>
              <select
                value={composeCategory}
                onChange={(e) => setComposeCategory(e.target.value as CommunityCategory)}
                className="glass-input w-full px-3 py-2 rounded-xl text-xs font-medium"
              >
                {Object.entries(CATEGORY_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <input
            type="text"
            value={composeTitle}
            onChange={(e) => setComposeTitle(e.target.value)}
            placeholder="Short title (e.g., Chapter 4 Physics Formula Sheet / Maths Doubt Q12)"
            className="glass-input w-full px-3.5 py-2.5 rounded-xl text-xs font-semibold"
          />

          <textarea
            rows={3}
            value={composeContent}
            onChange={(e) => setComposeContent(e.target.value)}
            placeholder="Write your study note, question, or helpful message for classmates..."
            className="glass-input w-full px-3.5 py-2.5 rounded-xl text-xs leading-relaxed"
          />

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.md,.json,.mp3,.wav,.m4a,.ogg"
              onChange={handleSelectComposerFiles}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={readingFiles}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/80 hover:bg-white border border-slate-200 text-xs font-semibold text-slate-800"
            >
              <Paperclip className="w-3.5 h-3.5 text-indigo-700" />
              <span>{readingFiles ? 'Reading Files...' : 'Upload Photo / PDF / Docs / Audio'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowLinkInput((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/80 hover:bg-white border border-slate-200 text-xs font-semibold text-slate-800"
            >
              <Link2 className="w-3.5 h-3.5 text-emerald-700" />
              <span>Attach Link</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPollBuilder((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold ${
                showPollBuilder
                  ? 'bg-indigo-800 text-white border-indigo-800'
                  : 'bg-white/80 hover:bg-white border-slate-200 text-slate-800'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>{showPollBuilder ? 'Remove Poll' : 'Add Study Poll'}</span>
            </button>

            {(mode === 'teacher' || mode === 'admin') && (
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50/80 border border-amber-200 text-xs font-semibold text-amber-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={composePin}
                  onChange={(e) => setComposePin(e.target.checked)}
                  className="rounded border-amber-400"
                />
                <span>Pin to top of class room</span>
              </label>
            )}
          </div>

          {showLinkInput && (
            <div className="p-3 rounded-2xl bg-white/75 border border-slate-200 flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={linkTitle}
                onChange={(e) => setLinkTitle(e.target.value)}
                placeholder="Link Label (optional)"
                className="glass-input px-3 py-2 rounded-xl text-xs sm:w-48"
              />
              <input
                type="text"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="Paste URL (https://...)"
                className="glass-input flex-1 px-3 py-2 rounded-xl text-xs"
              />
              <button
                type="button"
                onClick={handleAddExternalLink}
                className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800"
              >
                Add Link
              </button>
            </div>
          )}

          {showPollBuilder && (
            <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200/80 space-y-2.5">
              <p className="text-xs font-bold text-indigo-950">Quick Peer Study Poll</p>
              <input
                type="text"
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Poll question (e.g., Which chapter revision notes should we share next?)"
                className="glass-input w-full px-3 py-2 rounded-xl text-xs font-semibold"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {pollOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={opt}
                      onChange={(e) => {
                        const next = [...pollOptions];
                        next[idx] = e.target.value;
                        setPollOptions(next);
                      }}
                      placeholder={`Option ${idx + 1}`}
                      className="glass-input flex-1 px-3 py-1.5 rounded-xl text-xs"
                    />
                    {pollOptions.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setPollOptions(pollOptions.filter((_, i) => i !== idx))}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {pollOptions.length < 4 && (
                <button
                  type="button"
                  onClick={() => setPollOptions([...pollOptions, ''])}
                  className="text-[11px] font-bold text-indigo-800 hover:underline"
                >
                  + Add Another Option
                </button>
              )}
            </div>
          )}

          {composeAttachments.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-bold text-slate-600">
                Attached Files ({composeAttachments.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {composeAttachments.map((att) => (
                  <div key={att.id} className="relative group">
                    {renderAttachmentBadge(att, true)}
                    <button
                      type="button"
                      onClick={() =>
                        setComposeAttachments((prev) => prev.filter((item) => item.id !== att.id))
                      }
                      className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-md hover:bg-rose-700"
                      title="Remove attachment"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-slate-500">
              Supports PNG/JPG/WebP, PDF, DOCX, PPTX, XLSX/CSV, MP3/WAV Audio, TXT &amp; Links.
            </span>
            <button
              type="submit"
              disabled={submittingPost}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-800 text-white text-xs font-bold hover:bg-indigo-900 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submittingPost ? 'Posting...' : 'Publish Post'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Room Channels & Search/Filters */}
      <div className="glass-card rounded-3xl p-4 space-y-3.5">
        <div className="flex flex-col lg:flex-row gap-3">
          {mode === 'admin' && !lockSchool && (
            <div className="sm:w-64 shrink-0">
              <select
                value={selectedSchoolId}
                onChange={(e) => setSelectedSchoolId(e.target.value)}
                className="glass-input w-full px-3 py-2 rounded-xl text-xs font-semibold"
              >
                <option value="all">All Registered Schools ({posts.length})</option>
                {adminSchools.map((s) => (
                  <option key={s.academy_id} value={s.academy_id}>
                    {s.academy_name} ({s.post_count})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                mode === 'student'
                  ? `Search ${detectedClass} chat, notes, PDFs, or classmates...`
                  : 'Search class chats, notes, doubts, file names, or students...'
              }
              className="glass-input w-full pl-9 pr-3 py-2 rounded-xl text-xs"
            />
          </div>

          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="glass-input px-3 py-2 rounded-xl text-xs font-medium lg:w-44"
          >
            <option value="all">All Categories</option>
            {Object.entries(CATEGORY_META).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>

        {/* Class Room Header: Locked Auto-Detected Class for Students OR Full Multi-Class Switcher for Teachers/Admin */}
        {mode === 'student' ? (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-emerald-50/90 border border-emerald-200/80 text-xs">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 animate-pulse" />
              <span className="font-extrabold text-emerald-950">
                Active Class Room: {detectedClass}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-200/70 text-emerald-900 text-[10px] font-bold">
                Auto-Detected ({filteredPosts.length} {filteredPosts.length === 1 ? 'message' : 'messages'})
              </span>
            </div>
            <span className="text-[11px] text-emerald-800/85 font-medium">
              Strictly scoped to your class • Teachers &amp; Admin can also view
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
            <button
              type="button"
              onClick={() => setSelectedClassRoom('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all border ${
                selectedClassRoom === 'all'
                  ? 'bg-indigo-800 text-white border-indigo-800 shadow-xs'
                  : 'bg-white/70 text-slate-700 border-slate-200/80 hover:bg-white'
              }`}
            >
              All Classes ({classPostCounts.all || 0})
            </button>

            {classes.map((cls) => {
              const isActive = canonicalClassMatch(selectedClassRoom) === canonicalClassMatch(cls);
              const count = classPostCounts[cls] || 0;
              return (
                <button
                  key={cls}
                  type="button"
                  onClick={() => setSelectedClassRoom(cls)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all border ${
                    isActive
                      ? 'bg-indigo-800 text-white border-indigo-800 shadow-xs'
                      : 'bg-white/70 text-slate-700 border-slate-200/80 hover:bg-white'
                  }`}
                >
                  <span>{cls === 'General' ? 'General (All School)' : cls}</span>
                  {count > 0 && (
                    <span
                      className={`text-[10px] px-1.5 rounded-full font-bold ${
                        isActive ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-700'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Quick Media & Status Filters */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/60">
          {QUICK_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setQuickFilter(f.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                quickFilter === f.id
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 hover:bg-white/80'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Instant Quick Class Chat Input Bar */}
      <form
        onSubmit={handleSendQuickChat}
        className="glass-card rounded-2xl p-3.5 space-y-2 border border-emerald-200/70"
      >
        {quickChatAtts.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {quickChatAtts.map((att) => (
              <div
                key={att.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-[11px] font-semibold text-indigo-900"
              >
                <span className="truncate max-w-[160px]">{att.name}</span>
                <button
                  type="button"
                  onClick={() => setQuickChatAtts((prev) => prev.filter((x) => x.id !== att.id))}
                  className="text-rose-600"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2">
          <input
            ref={quickFileInputRef}
            type="file"
            multiple
            accept="image/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.mp3,.wav,.m4a,.ogg"
            onChange={handleSelectQuickChatFiles}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => quickFileInputRef.current?.click()}
            title="Attach Photo, PDF, Docs, or Audio"
            className="p-2.5 rounded-xl bg-white/85 hover:bg-white border border-slate-200 text-slate-700 shrink-0"
          >
            <Paperclip className="w-4 h-4 text-indigo-700" />
          </button>
          <input
            type="text"
            value={quickChatText}
            onChange={(e) => setQuickChatText(e.target.value)}
            placeholder={
              mode === 'student'
                ? `Message ${detectedClass} classmates or attach notes/photo/PDF...`
                : `Send quick message to ${
                    selectedClassRoom === 'all' ? 'General (All School)' : selectedClassRoom
                  }...`
            }
            className="glass-input flex-1 px-3.5 py-2.5 rounded-xl text-xs"
          />
          <button
            type="submit"
            disabled={sendingQuickChat || (!quickChatText.trim() && quickChatAtts.length === 0)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{sendingQuickChat ? 'Sending...' : 'Send'}</span>
          </button>
        </div>
      </form>

      {/* Main Content: Empty / Community Feed / Live Chat Stream */}
      {loading ? (
        <div className="glass-card rounded-3xl p-10 text-center text-xs text-slate-500">
          Loading class chat &amp; community discussions...
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="glass-card rounded-3xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-800 flex items-center justify-center mx-auto">
            <BookOpen className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-900">
              No messages in {mode === 'student' ? detectedClass : selectedClassRoom === 'all' ? 'this view' : selectedClassRoom} yet
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Say hello, share handwritten study notes, upload a photo/PDF, or start a study poll above!
            </p>
          </div>
        </div>
      ) : layoutMode === 'chat' ? (
        /* CHAT STREAM VIEW */
        <div className="glass-card rounded-3xl p-4 sm:p-5 space-y-3 max-h-[68vh] overflow-y-auto">
          {chatSortedPosts.map((post) => {
            const isMine =
              post.author_user_id === currentActorId ||
              (student?.id && post.author_id === student.id) ||
              (teacher?.id && post.author_id === teacher.id);
            const canDelete = mode === 'admin' || mode === 'teacher' || isMine;
            const imageAtts = (post.attachments || []).filter((a) => a.type === 'image');
            const otherAtts = (post.attachments || []).filter((a) => a.type !== 'image');

            return (
              <div
                key={post.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[90%] sm:max-w-[78%] rounded-2xl p-3.5 space-y-2 border shadow-2xs ${
                    post.author_role === 'TEACHER'
                      ? 'bg-indigo-50/90 border-indigo-200/80 text-slate-900'
                      : post.author_role === 'ADMIN'
                      ? 'bg-emerald-50/90 border-emerald-200/80 text-slate-900'
                      : isMine
                      ? 'bg-emerald-700 text-white border-emerald-800 rounded-br-sm'
                      : 'bg-white/85 border-slate-200/80 text-slate-900 rounded-bl-sm'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 text-[10px]">
                    <div className="flex items-center gap-1.5 flex-wrap font-bold">
                      <span>{post.author_name}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full ${
                          post.author_role === 'TEACHER'
                            ? 'bg-indigo-800 text-white'
                            : post.author_role === 'ADMIN'
                            ? 'bg-emerald-700 text-white'
                            : isMine
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {post.author_role === 'TEACHER'
                          ? 'Teacher'
                          : post.author_role === 'ADMIN'
                          ? 'Admin'
                          : post.class_name}
                      </span>
                      {mode !== 'student' && (
                        <span className="opacity-75">• {post.class_name}</span>
                      )}
                      {mode === 'admin' && !lockSchool && (
                        <span className="opacity-75">• {post.academy_name}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="opacity-70">{formatRelativeTime(post.created_at)}</span>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDeletePost(post.id)}
                          className="p-0.5 rounded hover:bg-rose-500/20 text-rose-500"
                          title="Delete message"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {post.title && (
                    <p className="text-xs font-extrabold">{post.title}</p>
                  )}
                  {post.content && (
                    <p className="text-xs whitespace-pre-wrap leading-relaxed">{post.content}</p>
                  )}

                  {imageAtts.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {imageAtts.map((att) => renderAttachmentBadge(att, true))}
                    </div>
                  )}
                  {otherAtts.length > 0 && (
                    <div className="space-y-1.5 text-slate-900">
                      {otherAtts.map((att) => renderAttachmentBadge(att, true))}
                    </div>
                  )}

                  {(post.replies || []).length > 0 && (
                    <div className="pt-1.5 border-t border-black/10 space-y-1">
                      {(post.replies || []).map((r) => (
                        <div key={r.id} className="text-[11px] opacity-90">
                          <strong>{r.author_name}:</strong> {r.content}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* COMMUNITY FEED VIEW */
        <div className="space-y-4">
          {filteredPosts.map((post) => {
            const catMeta = CATEGORY_META[post.category] || CATEGORY_META.notes_share;
            const helpfulList = post.helpful_by || [];
            const hasHelpful = helpfulList.includes(currentActorId);
            const isSaved = savedIds.includes(post.id);
            const isExpanded = Boolean(expandedPostIds[post.id]);
            const canDelete =
              mode === 'admin' ||
              mode === 'teacher' ||
              post.author_user_id === currentActorId ||
              (student?.id && post.author_id === student.id);
            const canModerate = mode === 'teacher' || mode === 'admin';
            const totalPollVotes = post.poll
              ? post.poll.options.reduce((sum, o) => sum + (o.votes?.length || 0), 0)
              : 0;
            const imageAtts = (post.attachments || []).filter((a) => a.type === 'image');
            const otherAtts = (post.attachments || []).filter((a) => a.type !== 'image');

            return (
              <article
                key={post.id}
                className={`glass-card rounded-3xl p-5 space-y-3.5 transition-all ${
                  post.is_pinned ? 'ring-2 ring-amber-400/70' : ''
                }`}
              >
                {/* Header Row */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {post.author_photo ? (
                      <img
                        src={post.author_photo}
                        alt={post.author_name}
                        className="w-10 h-10 rounded-2xl object-cover ring-1 ring-white/60 shrink-0"
                      />
                    ) : (
                      <div
                        className={`w-10 h-10 rounded-2xl flex items-center justify-center font-extrabold text-xs shrink-0 ${
                          post.author_role === 'TEACHER'
                            ? 'bg-indigo-800 text-white'
                            : post.author_role === 'ADMIN'
                            ? 'bg-emerald-700 text-white'
                            : 'bg-rose-100 text-rose-900'
                        }`}
                      >
                        {(post.author_name || 'S').slice(0, 2).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-extrabold text-slate-900">
                          {post.author_name}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            post.author_role === 'TEACHER'
                              ? 'bg-indigo-800 text-white border-indigo-800'
                              : post.author_role === 'ADMIN'
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white/80 text-slate-700 border-slate-200'
                          }`}
                        >
                          {post.author_role === 'TEACHER'
                            ? `Teacher${post.author_subject ? ` • ${post.author_subject}` : ''}`
                            : post.author_role === 'ADMIN'
                            ? 'Platform Admin'
                            : `Student${post.author_class ? ` • ${post.author_class}` : ''}`}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-900/5 text-slate-700 border border-slate-300/60">
                          {post.class_name || 'General'}
                        </span>
                        {mode === 'admin' && !lockSchool && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                            <School className="w-3 h-3" />
                            <span>{post.academy_name}</span>
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-500">
                        <span className={`px-2 py-0.5 rounded-lg border font-semibold ${catMeta.badgeClass}`}>
                          {catMeta.label}
                        </span>
                        <span>• {formatRelativeTime(post.created_at)}</span>
                        {post.is_pinned && (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-bold">
                            <Pin className="w-3 h-3" /> Pinned
                          </span>
                        )}
                        {post.is_solved && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                            <CheckCircle2 className="w-3 h-3" /> Verified Helpful
                          </span>
                        )}
                        {post.is_locked && (
                          <span className="inline-flex items-center gap-1 text-rose-700 font-bold">
                            <Lock className="w-3 h-3" /> Locked
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Moderation & Owner Actions */}
                  <div className="flex items-center gap-1.5 shrink-0 self-start">
                    {canModerate && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleModerate(post.id, { is_pinned: !post.is_pinned })}
                          title={post.is_pinned ? 'Unpin Post' : 'Pin Post'}
                          className={`p-1.5 rounded-xl border text-xs transition-colors ${
                            post.is_pinned
                              ? 'bg-amber-100 border-amber-300 text-amber-800'
                              : 'bg-white/70 border-slate-200 text-slate-600 hover:bg-white'
                          }`}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleModerate(post.id, { is_solved: !post.is_solved })}
                          title={post.is_solved ? 'Unmark Solved' : 'Mark Solved / Helpful'}
                          className={`p-1.5 rounded-xl border text-xs transition-colors ${
                            post.is_solved
                              ? 'bg-emerald-100 border-emerald-300 text-emerald-800'
                              : 'bg-white/70 border-slate-200 text-slate-600 hover:bg-white'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleModerate(post.id, { is_locked: !post.is_locked })}
                          title={post.is_locked ? 'Unlock Replies' : 'Lock Replies'}
                          className={`p-1.5 rounded-xl border text-xs transition-colors ${
                            post.is_locked
                              ? 'bg-rose-100 border-rose-300 text-rose-800'
                              : 'bg-white/70 border-slate-200 text-slate-600 hover:bg-white'
                          }`}
                        >
                          {post.is_locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleSavePost(post.id)}
                      title={isSaved ? 'Remove Bookmark' : 'Save Post'}
                      className={`p-1.5 rounded-xl border text-xs transition-colors ${
                        isSaved
                          ? 'bg-indigo-100 border-indigo-300 text-indigo-800'
                          : 'bg-white/70 border-slate-200 text-slate-600 hover:bg-white'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                    </button>

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => void handleDeletePost(post.id)}
                        title="Delete Post"
                        className="p-1.5 rounded-xl border border-rose-200 bg-rose-50/80 text-rose-700 hover:bg-rose-100 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Title & Content */}
                <div className="space-y-1.5">
                  {post.title && (
                    <h3 className="text-base font-extrabold text-slate-900 leading-snug">
                      {post.title}
                    </h3>
                  )}
                  {post.content && (
                    <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                      {post.content}
                    </p>
                  )}
                </div>

                {/* Image Gallery */}
                {imageAtts.length > 0 && (
                  <div
                    className={`grid gap-2.5 ${
                      imageAtts.length === 1 ? 'grid-cols-1 max-w-md' : 'grid-cols-2 sm:grid-cols-3'
                    }`}
                  >
                    {imageAtts.map((att) => renderAttachmentBadge(att, false))}
                  </div>
                )}

                {/* Other Attachments */}
                {otherAtts.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {otherAtts.map((att) => renderAttachmentBadge(att, false))}
                  </div>
                )}

                {/* Study Poll */}
                {post.poll && (
                  <div className="p-4 rounded-2xl bg-white/75 border border-indigo-200/70 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                        <BarChart3 className="w-3.5 h-3.5 text-indigo-700" />
                        <span>{post.poll.question}</span>
                      </p>
                      <span className="text-[10px] font-semibold text-slate-500">
                        {totalPollVotes} {totalPollVotes === 1 ? 'vote' : 'votes'}
                      </span>
                    </div>
                    <div className="space-y-2">
                      {post.poll.options.map((opt) => {
                        const count = opt.votes?.length || 0;
                        const pct = totalPollVotes > 0 ? Math.round((count / totalPollVotes) * 100) : 0;
                        const myVote = (opt.votes || []).includes(currentActorId);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={mode === 'admin'}
                            onClick={() => void handleVotePoll(post.id, opt.id)}
                            className={`relative w-full text-left overflow-hidden rounded-xl border px-3 py-2 text-xs transition-all ${
                              myVote
                                ? 'border-indigo-700 bg-indigo-50/70 font-bold text-indigo-950'
                                : 'border-slate-200 bg-white/80 hover:bg-slate-50 text-slate-800'
                            }`}
                          >
                            <div
                              className="absolute inset-y-0 left-0 bg-indigo-500/15 transition-all duration-300"
                              style={{ width: `${pct}%` }}
                            />
                            <div className="relative flex items-center justify-between gap-2">
                              <span>{opt.text}</span>
                              <span className="text-[11px] font-bold text-slate-600">
                                {pct}% ({count})
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Footer Reactions & Thread Trigger */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/60">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={mode === 'admin'}
                      onClick={() => void handleToggleHelpful(post.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                        hasHelpful
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white/75 text-slate-700 border-slate-200 hover:bg-white'
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span>Helpful ({helpfulList.length})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedPostIds((prev) => ({ ...prev, [post.id]: !prev[post.id] }))
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/75 text-slate-700 border border-slate-200 hover:bg-white transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-indigo-700" />
                      <span>
                        {post.replies?.length || 0}{' '}
                        {(post.replies?.length || 0) === 1 ? 'Reply' : 'Replies'}
                      </span>
                    </button>
                  </div>

                  <span className="text-[10px] text-slate-400">
                    Visible to {post.class_name || 'Class'}, Teachers &amp; Admin
                  </span>
                </div>

                {/* Expandable Replies Thread */}
                {isExpanded && (
                  <div className="pt-2 space-y-3 border-t border-slate-200/60">
                    {(post.replies || []).length === 0 ? (
                      <p className="text-xs text-slate-500 italic px-1">
                        No replies yet. Help your classmate with an answer or notes!
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {(post.replies || []).map((rep) => (
                          <div
                            key={rep.id}
                            className={`rounded-2xl p-3 text-xs space-y-2 border ${
                              rep.author_role === 'TEACHER'
                                ? 'bg-indigo-50/75 border-indigo-200/80'
                                : rep.author_role === 'ADMIN'
                                ? 'bg-emerald-50/75 border-emerald-200/80'
                                : 'bg-white/70 border-slate-200/70'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-slate-900">{rep.author_name}</span>
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                    rep.author_role === 'TEACHER'
                                      ? 'bg-indigo-800 text-white'
                                      : rep.author_role === 'ADMIN'
                                      ? 'bg-emerald-700 text-white'
                                      : 'bg-slate-200/80 text-slate-700'
                                  }`}
                                >
                                  {rep.author_role === 'TEACHER'
                                    ? 'Faculty'
                                    : rep.author_role === 'ADMIN'
                                    ? 'Admin'
                                    : rep.author_class || 'Classmate'}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  {formatRelativeTime(rep.created_at)}
                                </span>
                              </div>
                              {canModerate && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteReply(post.id, rep.id)}
                                  className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg"
                                  title="Delete reply"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>

                            {rep.content && (
                              <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                                {rep.content}
                              </p>
                            )}

                            {(rep.attachments || []).length > 0 && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {(rep.attachments || []).map((att) => renderAttachmentBadge(att, true))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Reply Composer */}
                    {(!post.is_locked || mode === 'teacher' || mode === 'admin') ? (
                      <div className="space-y-2 pt-1">
                        {(replyAttachments[post.id] || []).length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {(replyAttachments[post.id] || []).map((att) => (
                              <div
                                key={att.id}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-[11px] font-medium text-indigo-900"
                              >
                                <span className="truncate max-w-[140px]">{att.name}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setReplyAttachments((prev) => ({
                                      ...prev,
                                      [post.id]: (prev[post.id] || []).filter((x) => x.id !== att.id),
                                    }))
                                  }
                                  className="text-rose-600"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          <label className="p-2 rounded-xl bg-white/80 border border-slate-200 text-slate-600 hover:text-indigo-800 cursor-pointer shrink-0">
                            <Paperclip className="w-4 h-4" />
                            <input
                              type="file"
                              multiple
                              accept="image/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.mp3,.wav,.m4a"
                              onChange={(e) => void handleSelectReplyFiles(post.id, e)}
                              className="hidden"
                            />
                          </label>
                          <input
                            type="text"
                            value={replyDrafts[post.id] || ''}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                void handleSendReply(post.id);
                              }
                            }}
                            placeholder="Write a helpful reply or attach solution photo/PDF..."
                            className="glass-input flex-1 px-3 py-2 rounded-xl text-xs"
                          />
                          <button
                            type="button"
                            disabled={submittingReplyId === post.id}
                            onClick={() => void handleSendReply(post.id)}
                            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-indigo-800 text-white text-xs font-bold hover:bg-indigo-900 disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Reply</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-medium text-rose-800 flex items-center gap-2">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Replies on this post have been locked by a teacher or admin.</span>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Image Lightbox Modal */}
      {previewImage && (
        <div
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full bg-white/95 rounded-3xl overflow-hidden shadow-2xl border border-white/40"
          >
            <div className="p-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ImageIcon className="w-4 h-4 text-indigo-700 shrink-0" />
                <span className="text-xs font-bold text-slate-900 truncate">{previewImage.name}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadCommunityAttachment(previewImage)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-800 text-white text-xs font-semibold hover:bg-indigo-900"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewImage(null)}
                  className="p-1.5 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-slate-900 flex items-center justify-center max-h-[75vh]">
              <img
                src={previewImage.dataUrl || previewImage.url}
                alt={previewImage.name}
                className="max-h-[70vh] max-w-full object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}

      {/* Inline PDF Reader Modal */}
      {previewPdf && (
        <div
          onClick={() => setPreviewPdf(null)}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-5xl w-full h-[85vh] bg-white rounded-3xl overflow-hidden shadow-2xl flex flex-col"
          >
            <div className="p-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-rose-700 shrink-0" />
                <span className="text-xs font-bold text-slate-900 truncate">{previewPdf.name}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadCommunityAttachment(previewPdf)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-800 text-white text-xs font-semibold hover:bg-indigo-900"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewPdf(null)}
                  className="p-1.5 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe
              title={previewPdf.name}
              src={previewPdf.dataUrl || previewPdf.url}
              className="flex-1 w-full bg-slate-100"
            />
          </div>
        </div>
      )}
    </div>
  );
};
