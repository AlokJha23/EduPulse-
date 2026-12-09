import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MessagesSquare,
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
  BookOpen,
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

const CATEGORY_LABELS: Record<CommunityCategory, string> = {
  notes_share: 'Notes Share',
  doubt_help: 'Doubt Help',
  school_talk: 'School Talk',
  homework: 'Homework',
  exam_prep: 'Exam Prep',
};

const QUICK_TABS = [
  { id: 'all', label: 'All' },
  { id: 'files', label: 'Files & Photos' },
  { id: 'pinned', label: 'Pinned' },
  { id: 'saved', label: 'Saved' },
] as const;

type QuickTabId = (typeof QUICK_TABS)[number]['id'];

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
    return new Date(iso).toLocaleDateString([], { day: '2-digit', month: 'short' });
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
  const [quickTab, setQuickTab] = useState<QuickTabId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [layoutMode, setLayoutMode] = useState<'community' | 'chat'>('community');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Instant Quick Message / File Composer
  const [quickText, setQuickText] = useState('');
  const [quickAtts, setQuickAtts] = useState<CommunityAttachment[]>([]);
  const [sendingQuick, setSendingQuick] = useState(false);
  const quickFileRef = useRef<HTMLInputElement | null>(null);

  // Full Study Post / Poll Modal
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

  // Reply state
  const [expandedPostIds, setExpandedPostIds] = useState<Record<string, boolean>>({});
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyAttachments, setReplyAttachments] = useState<Record<string, CommunityAttachment[]>>({});
  const [submittingReplyId, setSubmittingReplyId] = useState<string | null>(null);

  // Saved bookmarks
  const bookmarkKey = `academiq_community_saved_${currentActorId}`;
  const [savedIds, setSavedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(bookmarkKey);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Preview modals
  const [previewImage, setPreviewImage] = useState<CommunityAttachment | null>(null);
  const [previewPdf, setPreviewPdf] = useState<CommunityAttachment | null>(null);

  const showToastMsg = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3000);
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
      setError(err?.message || 'Unable to load class community.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadFeed();
  }, [mode, initialSchoolId]);

  useEffect(() => {
    if (mode === 'student' && student?.class_name?.trim()) {
      const auto = student.class_name.trim();
      setDetectedClass(auto);
      setSelectedClassRoom(auto);
      setComposeClass(auto);
    }
  }, [mode, student?.class_name]);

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

  const handleSelectFiles = async (
    filesInput: FileList | null,
    target: 'quick' | 'composer' | string
  ) => {
    const files = filesInput ? Array.from(filesInput) : [];
    if (files.length === 0) return;
    setReadingFiles(true);
    setError(null);
    try {
      const parsed: CommunityAttachment[] = [];
      for (const f of files.slice(0, 6)) {
        parsed.push(await readCommunityAttachmentFile(f));
      }
      if (target === 'quick') {
        setQuickAtts((prev) => [...prev, ...parsed].slice(0, 5));
      } else if (target === 'composer') {
        setComposeAttachments((prev) => [...prev, ...parsed].slice(0, 8));
      } else {
        setReplyAttachments((prev) => ({
          ...prev,
          [target]: [...(prev[target] || []), ...parsed].slice(0, 4),
        }));
      }
    } catch (err: any) {
      setError(err?.message || 'Could not attach selected file.');
    } finally {
      setReadingFiles(false);
    }
  };

  const handleAddExternalLink = () => {
    const trimmed = linkUrl.trim();
    if (!trimmed) return;
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    setComposeAttachments((prev) => [
      ...prev,
      {
        id: `lnk-${Date.now()}`,
        type: 'link',
        name: linkTitle.trim() || normalized,
        url: normalized,
        size: 'Link',
      },
    ]);
    setLinkTitle('');
    setLinkUrl('');
    setShowLinkInput(false);
  };

  const handleSendQuickMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickText.trim();
    if (!text && quickAtts.length === 0) return;

    const targetSchoolId =
      mode === 'admin'
        ? selectedSchoolId !== 'all'
          ? selectedSchoolId
          : composeAcademyId || adminSchools[0]?.academy_id || ''
        : undefined;

    if (mode === 'admin' && !targetSchoolId) {
      setError('Select a school first to send a message.');
      return;
    }

    const targetClass =
      mode === 'student'
        ? detectedClass
        : selectedClassRoom !== 'all'
        ? selectedClassRoom
        : 'General';

    setSendingQuick(true);
    setError(null);
    try {
      const payload = {
        academy_id: targetSchoolId,
        class_name: targetClass,
        category: 'school_talk' as CommunityCategory,
        title: '',
        content: text,
        attachments: quickAtts,
      };
      const created =
        mode === 'admin'
          ? await api.superAdmin.createCommunityPost(payload)
          : mode === 'teacher'
          ? await api.teacher.createCommunityPost(payload)
          : await api.student.createCommunityPost(payload);
      setPosts((prev) => [created, ...prev]);
      setQuickText('');
      setQuickAtts([]);
    } catch (err: any) {
      setError(err?.message || 'Failed to send message.');
    } finally {
      setSendingQuick(false);
    }
  };

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !composeTitle.trim() &&
      !composeContent.trim() &&
      composeAttachments.length === 0 &&
      !showPollBuilder
    ) {
      setError('Please write a message, attach a file, or add a poll.');
      return;
    }

    const effectiveAdminSchool =
      mode === 'admin'
        ? selectedSchoolId !== 'all'
          ? selectedSchoolId
          : composeAcademyId
        : undefined;

    if (mode === 'admin' && !effectiveAdminSchool) {
      setError('Please select a school.');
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
        title: composeTitle.trim() || CATEGORY_LABELS[composeCategory],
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
      showToastMsg(`Posted to ${payload.class_name}.`);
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
      setError(err?.message || 'Failed to update helpful count.');
    }
  };

  const handleVotePoll = async (postId: string, optionId: string) => {
    if (mode === 'admin') return;
    try {
      const res =
        mode === 'teacher'
          ? await api.teacher.voteCommunityPoll(postId, optionId)
          : await api.student.voteCommunityPoll(postId, optionId);
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, poll: res.poll } : p)));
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
      showToastMsg('Updated post status.');
    } catch (err: any) {
      setError(err?.message || 'Moderation failed.');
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
    } catch (err: any) {
      setError(err?.message || 'Failed to delete reply.');
    }
  };

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((p) => {
      if (mode === 'admin' && selectedSchoolId !== 'all' && p.academy_id !== selectedSchoolId) return false;
      if (mode === 'student') {
        if (canonicalClassMatch(p.class_name) !== canonicalClassMatch(detectedClass)) return false;
      } else if (
        selectedClassRoom !== 'all' &&
        canonicalClassMatch(p.class_name) !== canonicalClassMatch(selectedClassRoom)
      ) {
        return false;
      }
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;

      if (quickTab === 'pinned' && !p.is_pinned) return false;
      if (quickTab === 'files' && (!p.attachments || p.attachments.length === 0)) return false;
      if (quickTab === 'saved' && !savedIds.includes(p.id)) return false;

      if (!q) return true;
      return (
        (p.title || '').toLowerCase().includes(q) ||
        (p.content || '').toLowerCase().includes(q) ||
        (p.author_name || '').toLowerCase().includes(q) ||
        (p.class_name || '').toLowerCase().includes(q) ||
        (p.attachments || []).some((a) => (a.name || '').toLowerCase().includes(q))
      );
    });
  }, [posts, mode, detectedClass, selectedSchoolId, selectedClassRoom, selectedCategory, quickTab, savedIds, searchQuery]);

  const chatSortedPosts = useMemo(() => {
    return [...filteredPosts].sort(
      (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
    );
  }, [filteredPosts]);

  const renderAttachment = (att: CommunityAttachment, compact = false) => {
    if (att.type === 'image' && att.dataUrl) {
      return (
        <div
          key={att.id}
          className={`group relative overflow-hidden rounded-xl border border-white/60 bg-white/60 ${
            compact ? 'w-36 h-24' : 'h-48 w-full'
          }`}
        >
          <img
            src={att.dataUrl}
            alt={att.name}
            onClick={() => setPreviewImage(att)}
            className="w-full h-full object-cover cursor-pointer group-hover:scale-105 transition-transform duration-200"
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              downloadCommunityAttachment(att);
            }}
            className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-black/60 text-white hover:bg-black/80"
            title="Download photo"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }

    if (att.type === 'audio' && att.dataUrl) {
      return (
        <div key={att.id} className="rounded-xl bg-white/75 border border-white/70 p-2.5 flex items-center gap-2.5">
          <Music className="w-4 h-4 text-rose-700 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900 truncate">{att.name}</p>
            <audio controls src={att.dataUrl} className="w-full h-7 mt-1" />
          </div>
          <button
            type="button"
            onClick={() => downloadCommunityAttachment(att)}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 shrink-0"
            title="Download audio"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }

    if (att.type === 'link' && att.url) {
      const safeHref = sanitizeHref(att.url);
      if (!safeHref) return null;
      return (
        <a
          key={att.id}
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-xl bg-white/75 border border-white/70 px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-white transition"
        >
          <span className="flex items-center gap-2 font-semibold text-indigo-800 truncate">
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{att.name}</span>
          </span>
          <span className="text-[10px] text-slate-500 shrink-0">Open ↗</span>
        </a>
      );
    }

    const isPdf = att.type === 'pdf';
    return (
      <div
        key={att.id}
        className="rounded-xl bg-white/75 border border-white/70 px-3 py-2 flex items-center justify-between gap-2 text-xs"
      >
        <div className="flex items-center gap-2 min-w-0">
          {att.type === 'spreadsheet' ? (
            <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
          ) : att.type === 'slides' ? (
            <Presentation className="w-4 h-4 text-amber-700 shrink-0" />
          ) : (
            <FileText className={`w-4 h-4 shrink-0 ${isPdf ? 'text-rose-700' : 'text-indigo-700'}`} />
          )}
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 truncate">{att.name}</p>
            <p className="text-[10px] text-slate-500">
              {getAttachmentTypeLabel(att.type)} {att.size ? `· ${att.size}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {isPdf && att.dataUrl && (
            <button
              type="button"
              onClick={() => setPreviewPdf(att)}
              className="px-2 py-1 rounded-lg bg-rose-50 text-rose-800 hover:bg-rose-100 text-[11px] font-semibold cursor-pointer"
            >
              View
            </button>
          )}
          <button
            type="button"
            onClick={() => downloadCommunityAttachment(att)}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            title="Download file"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  const renderPostCard = (post: CommunityPost) => {
    const isAuthor = post.author_user_id === currentActorId || post.author_id === currentActorId;
    const canModerate = mode === 'teacher' || mode === 'admin';
    const canDelete = canModerate || isAuthor;
    const hasLikedHelpful = (post.helpful_by || []).includes(currentActorId);
    const isSaved = savedIds.includes(post.id);
    const isExpanded = Boolean(expandedPostIds[post.id]) || (post.replies?.length || 0) > 0;
    const totalPollVotes = post.poll
      ? post.poll.options.reduce((sum, o) => sum + (o.votes?.length || 0), 0)
      : 0;

    return (
      <article key={post.id} className="glass-card rounded-2xl p-4 sm:p-5 border border-white/55 space-y-3">
        {/* Clean Unboxed Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[var(--theme-text-muted)] flex-wrap">
              <span className="font-bold text-[var(--theme-text-primary)]">{post.author_name}</span>
              <span>·</span>
              <span>
                {post.author_role === 'ADMIN'
                  ? 'Admin'
                  : post.author_role === 'TEACHER'
                  ? post.author_subject || 'Teacher'
                  : post.author_class || post.class_name}
              </span>
              {mode !== 'student' && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-[var(--theme-accent)]">{post.class_name}</span>
                </>
              )}
              <span>·</span>
              <span>{CATEGORY_LABELS[post.category] || 'Discussion'}</span>
              <span>·</span>
              <span className="tabular-nums">{formatRelativeTime(post.created_at)}</span>
              {post.is_pinned && <span className="text-amber-700 font-bold">· Pinned</span>}
              {post.is_solved && <span className="text-emerald-700 font-bold">· Solved</span>}
              {post.is_locked && <span className="text-slate-500 font-semibold">· Locked</span>}
            </div>

            {post.title && post.title !== CATEGORY_LABELS[post.category] && (
              <h3 className="text-base font-extrabold text-[var(--theme-text-primary)] mt-1">
                {post.title}
              </h3>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => toggleSavePost(post.id)}
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                isSaved ? 'text-amber-600 bg-amber-50' : 'text-slate-400 hover:bg-white/60'
              }`}
              title="Bookmark"
            >
              <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
            </button>
            {canModerate && (
              <>
                <button
                  type="button"
                  onClick={() => handleModerate(post.id, { is_pinned: !post.is_pinned })}
                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                    post.is_pinned ? 'text-amber-700 bg-amber-50' : 'text-slate-400 hover:bg-white/60'
                  }`}
                  title={post.is_pinned ? 'Unpin' : 'Pin'}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleModerate(post.id, { is_solved: !post.is_solved })}
                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                    post.is_solved ? 'text-emerald-700 bg-emerald-50' : 'text-slate-400 hover:bg-white/60'
                  }`}
                  title={post.is_solved ? 'Reopen' : 'Mark solved'}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleModerate(post.id, { is_locked: !post.is_locked })}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-white/60 transition cursor-pointer"
                  title={post.is_locked ? 'Unlock' : 'Lock thread'}
                >
                  {post.is_locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                </button>
              </>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => handleDeletePost(post.id)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                title="Delete post"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Message Body */}
        {post.content && (
          <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">{post.content}</p>
        )}

        {/* Attachments */}
        {post.attachments && post.attachments.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {post.attachments.map((att) => renderAttachment(att))}
          </div>
        )}

        {/* Poll */}
        {post.poll && (
          <div className="rounded-xl bg-white/65 border border-white/80 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-900">
              <span className="flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
                {post.poll.question}
              </span>
              <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                {totalPollVotes} votes
              </span>
            </div>
            <div className="space-y-1.5">
              {post.poll.options.map((opt) => {
                const count = opt.votes?.length || 0;
                const pct = totalPollVotes > 0 ? Math.round((count / totalPollVotes) * 100) : 0;
                const votedByMe = opt.votes?.includes(currentActorId);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={mode === 'admin'}
                    onClick={() => handleVotePoll(post.id, opt.id)}
                    className={`w-full relative overflow-hidden rounded-lg border px-3 py-2 text-left text-xs transition cursor-pointer ${
                      votedByMe ? 'border-[var(--theme-accent)] font-bold' : 'border-slate-200 hover:bg-white'
                    }`}
                  >
                    <div
                      className="absolute inset-y-0 left-0 bg-[var(--theme-accent)]/12"
                      style={{ width: `${pct}%` }}
                    />
                    <div className="relative flex items-center justify-between">
                      <span>{opt.text}</span>
                      <span className="tabular-nums text-slate-600">{pct}%</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center gap-4 pt-2 border-t border-white/50 text-xs">
          <button
            type="button"
            disabled={mode === 'admin'}
            onClick={() => handleToggleHelpful(post.id)}
            className={`inline-flex items-center gap-1.5 font-semibold tabular-nums cursor-pointer ${
              hasLikedHelpful ? 'text-[var(--theme-accent)]' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ThumbsUp className={`w-3.5 h-3.5 ${hasLikedHelpful ? 'fill-current' : ''}`} />
            <span>Helpful ({post.helpful_by?.length || 0})</span>
          </button>

          <button
            type="button"
            onClick={() => setExpandedPostIds((prev) => ({ ...prev, [post.id]: !isExpanded }))}
            className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-slate-900 tabular-nums cursor-pointer"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Replies ({post.replies?.length || 0})</span>
          </button>
        </div>

        {/* Replies Section */}
        {isExpanded && (
          <div className="pt-2 space-y-2.5 border-t border-white/40">
            {(post.replies || []).map((reply) => (
              <div key={reply.id} className="rounded-xl bg-white/55 px-3.5 py-2.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] text-slate-600">
                    <strong className="text-slate-900">{reply.author_name}</strong> ·{' '}
                    {reply.author_role === 'TEACHER'
                      ? 'Teacher'
                      : reply.author_role === 'ADMIN'
                      ? 'Admin'
                      : reply.author_class || 'Student'}{' '}
                    · {formatRelativeTime(reply.created_at)}
                  </div>
                  {canModerate && (
                    <button
                      type="button"
                      onClick={() => handleDeleteReply(post.id, reply.id)}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      aria-label="Delete reply"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
                {reply.content && <p className="text-slate-800 whitespace-pre-wrap">{reply.content}</p>}
                {reply.attachments && reply.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {reply.attachments.map((att) => renderAttachment(att, true))}
                  </div>
                )}
              </div>
            ))}

            {!post.is_locked || canModerate ? (
              <div className="space-y-1.5">
                {(replyAttachments[post.id] || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {(replyAttachments[post.id] || []).map((att) => (
                      <span
                        key={att.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white text-[11px] border border-slate-200"
                      >
                        {att.name}
                        <button
                          type="button"
                          onClick={() =>
                            setReplyAttachments((prev) => ({
                              ...prev,
                              [post.id]: (prev[post.id] || []).filter((x) => x.id !== att.id),
                            }))
                          }
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <label className="p-2 rounded-xl glass-input cursor-pointer shrink-0" title="Attach file">
                    <Paperclip className="w-3.5 h-3.5 text-slate-600" />
                    <input
                      type="file"
                      multiple
                      onChange={(e) => {
                        void handleSelectFiles(e.target.files, post.id);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="text"
                    value={replyDrafts[post.id] || ''}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendReply(post.id);
                      }
                    }}
                    placeholder="Write a helpful reply..."
                    className="glass-input flex-1 rounded-xl px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={submittingReplyId === post.id}
                    onClick={() => void handleSendReply(post.id)}
                    className="btn-theme-primary px-3 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">Replies are locked by faculty.</p>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="space-y-4">
      {/* Compact Header */}
      <div className="glass-card rounded-2xl p-5 border border-white/55 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--theme-accent)]">
            <MessagesSquare className="w-4 h-4" />
            <span>{mode === 'admin' ? 'All Schools & Classes' : academyName}</span>
            {mode === 'student' && (
              <>
                <span>·</span>
                <span>{detectedClass}</span>
              </>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[var(--theme-text-primary)]">
            {mode === 'student' ? `${detectedClass} Peer Community` : 'Class Chat & Student Community'}
          </h1>
          <p className="text-xs text-[var(--theme-text-muted)]">
            Student peer space to help each other with notes, doubts, PDFs &amp; school discussions — visible to teachers &amp; admin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-xl bg-white/55 p-1 border border-white/70">
            <button
              type="button"
              onClick={() => setLayoutMode('community')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                layoutMode === 'community' ? 'btn-theme-primary shadow-xs' : 'text-slate-600'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span>Feed</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('chat')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                layoutMode === 'chat' ? 'btn-theme-primary shadow-xs' : 'text-slate-600'
              }`}
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              <span>Live Chat</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowComposer(true)}
            className="btn-theme-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Post / Poll</span>
          </button>

          <button
            type="button"
            onClick={() => void loadFeed(true)}
            className="glass-input p-2 rounded-xl text-slate-600 hover:text-slate-900 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {(toast || error) && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between ${
            error
              ? 'bg-rose-500/10 text-rose-800 border border-rose-500/20'
              : 'bg-emerald-500/10 text-emerald-800 border border-emerald-500/20'
          }`}
        >
          <span>{error || toast}</span>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setToast(null);
            }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Instant Quick Chat & Multi-Format Attachment Bar */}
      <form
        onSubmit={handleSendQuickMessage}
        className="glass-card rounded-2xl p-3 border border-white/55 space-y-2"
      >
        {quickAtts.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-1">
            {quickAtts.map((att) => (
              <span
                key={att.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white text-xs font-medium border border-slate-200"
              >
                <span className="truncate max-w-[160px]">{att.name}</span>
                <button
                  type="button"
                  onClick={() => setQuickAtts((prev) => prev.filter((x) => x.id !== att.id))}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => quickFileRef.current?.click()}
            className="glass-input p-2.5 rounded-xl text-slate-700 hover:bg-white/80 cursor-pointer shrink-0"
            title="Attach Photo, PDF, PPT, Word, Excel or Audio"
          >
            <Paperclip className="w-4 h-4" />
          </button>
          <input
            ref={quickFileRef}
            type="file"
            multiple
            accept="image/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,audio/*"
            onChange={(e) => {
              void handleSelectFiles(e.target.files, 'quick');
              e.target.value = '';
            }}
            className="hidden"
          />

          <input
            type="text"
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            placeholder={
              mode === 'student'
                ? `Message ${detectedClass} classmates or share notes/PDFs...`
                : `Message ${selectedClassRoom === 'all' ? 'General' : selectedClassRoom} room...`
            }
            className="glass-input flex-1 rounded-xl px-3.5 py-2.5 text-sm"
          />

          <button
            type="submit"
            disabled={sendingQuick || (!quickText.trim() && quickAtts.length === 0)}
            className="btn-theme-primary px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{sendingQuick ? 'Sending...' : 'Send'}</span>
          </button>
        </div>
      </form>

      {/* Clean Single-Row Filter Toolbar */}
      <div className="glass-card rounded-2xl p-3.5 border border-white/55 space-y-2.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          {/* Quick Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {QUICK_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setQuickTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition ${
                  quickTab === t.id
                    ? 'btn-theme-primary'
                    : 'text-slate-600 hover:bg-white/60 bg-white/30'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Search + Dropdowns */}
          <div className="flex flex-wrap items-center gap-2">
            {mode === 'admin' && !lockSchool && (
              <select
                value={selectedSchoolId}
                onChange={(e) => setSelectedSchoolId(e.target.value)}
                className="glass-input rounded-xl px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="all">All Schools</option>
                {adminSchools.map((s) => (
                  <option key={s.academy_id} value={s.academy_id}>
                    {s.academy_name} ({s.post_count})
                  </option>
                ))}
              </select>
            )}

            {mode !== 'student' && (
              <select
                value={selectedClassRoom}
                onChange={(e) => setSelectedClassRoom(e.target.value)}
                className="glass-input rounded-xl px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="all">All Classes</option>
                {classes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="glass-input rounded-xl px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="all">All Topics</option>
              {(Object.keys(CATEGORY_LABELS) as CommunityCategory[]).map((k) => (
                <option key={k} value={k}>
                  {CATEGORY_LABELS[k]}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search..."
                className="glass-input rounded-xl pl-8 pr-3 py-1.5 text-xs w-40 sm:w-48"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Posts Feed or Chat View */}
      {loading ? (
        <div className="glass-card rounded-2xl p-10 text-center text-xs text-slate-500">
          Loading class discussions...
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center space-y-2 border border-white/55">
          <BookOpen className="w-8 h-8 mx-auto text-[var(--theme-accent)] opacity-80" />
          <h3 className="text-sm font-bold text-slate-900">No Messages or Notes Yet</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Start a discussion, share handwritten notes, upload a PDF, or ask a question for your classmates and teachers.
          </p>
        </div>
      ) : layoutMode === 'chat' ? (
        <div className="glass-card rounded-2xl p-4 border border-white/55 space-y-3 max-h-[65vh] overflow-y-auto">
          {chatSortedPosts.map((p) => {
            const mine = p.author_user_id === currentActorId || p.author_id === currentActorId;
            return (
              <div key={p.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 space-y-1.5 ${
                    mine
                      ? 'bg-[var(--theme-accent)]/15 border border-[var(--theme-accent)]/25'
                      : 'bg-white/75 border border-white'
                  }`}
                >
                  <div className="text-[10px] text-slate-600 flex items-center gap-1.5">
                    <strong className="text-slate-900">{p.author_name}</strong>
                    <span>· {p.class_name}</span>
                    <span>· {formatRelativeTime(p.created_at)}</span>
                  </div>
                  {p.title && p.title !== CATEGORY_LABELS[p.category] && (
                    <p className="text-xs font-bold text-slate-900">{p.title}</p>
                  )}
                  {p.content && <p className="text-xs text-slate-800 whitespace-pre-wrap">{p.content}</p>}
                  {p.attachments && p.attachments.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {p.attachments.map((att) => renderAttachment(att, true))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3.5">{filteredPosts.map(renderPostCard)}</div>
      )}

      {/* Detailed Post / Poll Modal */}
      {showComposer && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handlePublishPost}
            className="glass-card rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 border border-white/60 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900">Create Study Post or Poll</h2>
              <button type="button" onClick={() => setShowComposer(false)} className="p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {mode === 'admin' && (
                <select
                  value={composeAcademyId}
                  onChange={(e) => setComposeAcademyId(e.target.value)}
                  className="glass-input rounded-xl px-3 py-2 text-xs font-semibold sm:col-span-2"
                >
                  {adminSchools.map((s) => (
                    <option key={s.academy_id} value={s.academy_id}>
                      {s.academy_name}
                    </option>
                  ))}
                </select>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Class Room</label>
                {mode === 'student' ? (
                  <div className="glass-input rounded-xl px-3 py-2 text-xs font-bold text-emerald-800">
                    {detectedClass} (Auto-Detected)
                  </div>
                ) : (
                  <select
                    value={composeClass}
                    onChange={(e) => setComposeClass(e.target.value)}
                    className="glass-input w-full rounded-xl px-3 py-2 text-xs font-semibold"
                  >
                    {classes.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Topic</label>
                <select
                  value={composeCategory}
                  onChange={(e) => setComposeCategory(e.target.value as CommunityCategory)}
                  className="glass-input w-full rounded-xl px-3 py-2 text-xs font-semibold"
                >
                  {(Object.keys(CATEGORY_LABELS) as CommunityCategory[]).map((k) => (
                    <option key={k} value={k}>
                      {CATEGORY_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <input
              type="text"
              value={composeTitle}
              onChange={(e) => setComposeTitle(e.target.value)}
              placeholder="Headline (e.g., Chapter 4 Physics Formula Sheet)"
              className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm font-semibold"
            />

            <textarea
              rows={4}
              value={composeContent}
              onChange={(e) => setComposeContent(e.target.value)}
              placeholder="Write notes, ask your class a question, or explain a solution..."
              className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm resize-none"
            />

            {/* Attachment & Poll Toolbar */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="glass-input px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>{readingFiles ? 'Reading...' : 'Add Photo / PDF / File'}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,audio/*"
                onChange={(e) => {
                  void handleSelectFiles(e.target.files, 'composer');
                  e.target.value = '';
                }}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => setShowLinkInput(!showLinkInput)}
                className="glass-input px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Add Link</span>
              </button>

              <button
                type="button"
                onClick={() => setShowPollBuilder(!showPollBuilder)}
                className="glass-input px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Add Poll</span>
              </button>
            </div>

            {showLinkInput && (
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={linkTitle}
                  onChange={(e) => setLinkTitle(e.target.value)}
                  placeholder="Link title"
                  className="glass-input rounded-xl px-3 py-1.5 text-xs flex-1"
                />
                <input
                  type="text"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://..."
                  className="glass-input rounded-xl px-3 py-1.5 text-xs flex-1"
                />
                <button
                  type="button"
                  onClick={handleAddExternalLink}
                  className="btn-theme-primary px-3 py-1.5 rounded-xl text-xs font-bold"
                >
                  Add
                </button>
              </div>
            )}

            {showPollBuilder && (
              <div className="rounded-xl bg-white/60 p-3 space-y-2 border border-white">
                <input
                  type="text"
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  placeholder="Poll question..."
                  className="glass-input w-full rounded-xl px-3 py-1.5 text-xs font-semibold"
                />
                {pollOptions.map((opt, idx) => (
                  <input
                    key={idx}
                    type="text"
                    value={opt}
                    onChange={(e) =>
                      setPollOptions((prev) => prev.map((x, i) => (i === idx ? e.target.value : x)))
                    }
                    placeholder={`Option ${idx + 1}`}
                    className="glass-input w-full rounded-xl px-3 py-1.5 text-xs"
                  />
                ))}
                {pollOptions.length < 4 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions((prev) => [...prev, ''])}
                    className="text-xs font-semibold text-[var(--theme-accent)]"
                  >
                    + Add Option
                  </button>
                )}
              </div>
            )}

            {composeAttachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {composeAttachments.map((att) => (
                  <span
                    key={att.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white text-xs border border-slate-200"
                  >
                    {att.name}
                    <button
                      type="button"
                      onClick={() => setComposeAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {(mode === 'teacher' || mode === 'admin') && (
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={composePin}
                  onChange={(e) => setComposePin(e.target.checked)}
                />
                <span>Pin post at top of class room</span>
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-white/50">
              <button
                type="button"
                onClick={() => setShowComposer(false)}
                className="glass-input px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingPost}
                className="btn-theme-primary px-5 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                {submittingPost ? 'Publishing...' : 'Publish'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Photo Lightbox */}
      {previewImage?.dataUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewImage(null)}
            className="self-end p-2 rounded-xl bg-white/15 text-white mb-2"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={previewImage.dataUrl}
            alt={previewImage.name}
            className="max-h-[80vh] max-w-full rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
          <p className="text-white/80 text-xs mt-2">{previewImage.name}</p>
        </div>
      )}

      {/* PDF Reader */}
      {previewPdf?.dataUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPreviewPdf(null)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b flex items-center justify-between text-xs font-bold">
              <span className="truncate flex items-center gap-2">
                <Eye className="w-4 h-4 text-rose-600" />
                {previewPdf.name}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadCommunityAttachment(previewPdf)}
                  className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200"
                >
                  Download
                </button>
                <button type="button" onClick={() => setPreviewPdf(null)} className="p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe title={previewPdf.name} src={previewPdf.dataUrl} className="w-full flex-1 border-0" />
          </div>
        </div>
      )}
    </div>
  );
};
