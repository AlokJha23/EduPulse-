import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Heart,
  Image as ImageIcon,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../services/api';
import { GalleryAlbumCategory, GalleryPhoto } from '../../types';
import { readImageFileAsDataUrl } from '../../utils/imageUpload';

interface ClassGalleryProps {
  role: 'TEACHER' | 'STUDENT' | 'ADMIN';
  currentUserId: string;
  currentTeacherId?: string;
  initialSchoolId?: string;
  lockSchool?: boolean;
}

const ALBUM_CATEGORIES: Array<{ id: 'all' | GalleryAlbumCategory; label: string }> = [
  { id: 'all', label: 'All Albums' },
  { id: 'classroom', label: 'Classroom' },
  { id: 'events', label: 'School Events' },
  { id: 'sports', label: 'Sports' },
  { id: 'science', label: 'Science & Labs' },
  { id: 'excursion', label: 'Excursions' },
  { id: 'achievements', label: 'Awards' },
];

const CATEGORY_LABEL_MAP: Record<string, string> = {
  classroom: 'Classroom',
  events: 'School Events',
  sports: 'Sports',
  science: 'Science & Labs',
  excursion: 'Excursions',
  achievements: 'Awards',
};

export const ClassGallery: React.FC<ClassGalleryProps> = ({
  role,
  currentUserId,
  currentTeacherId,
  initialSchoolId,
  lockSchool = false,
}) => {
  const isTeacher = role === 'TEACHER';
  const isAdmin = role === 'ADMIN';
  const isStaffEditor = isTeacher || isAdmin;

  const [loading, setLoading] = useState(true);
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  const [academyName, setAcademyName] = useState('Academiq Campus');
  const [detectedClass, setDetectedClass] = useState('');
  const [classes, setClasses] = useState<string[]>([]);
  const [adminSchools, setAdminSchools] = useState<
    Array<{ academy_id: string; academy_name: string; academy_code: string; photo_count: number }>
  >([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(initialSchoolId || 'all');
  const [uploadSchoolId, setUploadSchoolId] = useState<string>(initialSchoolId || '');
  const [selectedClass, setSelectedClass] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<'all' | GalleryAlbumCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [canUpload, setCanUpload] = useState(false);
  const [canManagePermissions, setCanManagePermissions] = useState(false);
  const [authorizedTeachers, setAuthorizedTeachers] = useState<Array<{ id: string; name: string; subject: string }>>([]);

  // Upload modal state
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadClass, setUploadClass] = useState('General');
  const [uploadCategory, setUploadCategory] = useState<GalleryAlbumCategory>('classroom');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploadEventDate, setUploadEventDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [uploadFeatured, setUploadFeatured] = useState(false);
  const [pendingImages, setPendingImages] = useState<Array<{ image_url: string; name: string }>>([]);
  const [uploading, setUploading] = useState(false);

  // Access management modal state (Head Teacher / Admin)
  const [showAccessModal, setShowAccessModal] = useState(false);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [togglingStaffId, setTogglingStaffId] = useState<string | null>(null);

  // Lightbox slideshow
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadGallery = async (clsOverride?: string, catOverride?: 'all' | GalleryAlbumCategory) => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const cls = clsOverride ?? selectedClass;
      const cat = catOverride ?? selectedCategory;
      const params = {
        academy_id: isAdmin && selectedSchoolId !== 'all' ? selectedSchoolId : undefined,
        class_name: cls !== 'all' ? cls : undefined,
        category: cat !== 'all' ? cat : undefined,
        search: searchQuery.trim() || undefined,
      };
      const data = isAdmin
        ? await api.superAdmin.getGallery(params)
        : isTeacher
        ? await api.teacher.getGallery(params)
        : await api.student.getGallery(params);

      if (isAdmin) {
        const schoolsList = Array.isArray(data?.schools) ? data.schools : [];
        setAdminSchools(schoolsList);
        if (!uploadSchoolId) {
          if (initialSchoolId) setUploadSchoolId(initialSchoolId);
          else if (schoolsList.length > 0) setUploadSchoolId(schoolsList[0].academy_id);
        }
        setAcademyName(
          initialSchoolId
            ? schoolsList.find((s: any) => s.academy_id === initialSchoolId)?.academy_name || 'School Gallery'
            : 'All Registered Schools'
        );
      } else {
        setAcademyName(data?.academy_name || 'Academiq Campus');
      }

      setDetectedClass(data?.detected_class || '');
      setClasses(Array.isArray(data?.classes) ? data.classes : []);
      setPhotos(Array.isArray(data?.photos) ? data.photos : []);
      setCanUpload(isAdmin ? true : Boolean(data?.can_upload));
      setCanManagePermissions(isAdmin ? false : Boolean(data?.can_manage_permissions));
      setAuthorizedTeachers(Array.isArray(data?.authorized_teachers) ? data.authorized_teachers : []);
      if (data?.classes?.length && uploadClass === 'General' && selectedClass !== 'all') {
        setUploadClass(selectedClass);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to load school photo gallery.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGallery();
  }, [selectedClass, selectedCategory, selectedSchoolId, initialSchoolId]);

  // Keyboard navigation in lightbox
  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      if (e.key === 'ArrowRight') {
        setLightboxIdx((prev) => (prev === null ? null : (prev + 1) % Math.max(1, photos.length)));
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIdx((prev) => (prev === null ? null : (prev - 1 + photos.length) % Math.max(1, photos.length)));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, photos.length]);

  const showToast = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 3500);
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    const files: File[] = [];
    if (fileList) {
      for (let i = 0; i < Math.min(10, fileList.length); i++) {
        const f = fileList.item(i);
        if (f) files.push(f);
      }
    }
    if (files.length === 0) return;
    setErrorMessage(null);
    try {
      const processed: Array<{ image_url: string; name: string }> = [];
      for (const file of files) {
        const dataUrl = await readImageFileAsDataUrl(file, 1400);
        processed.push({
          image_url: dataUrl,
          name: file.name.replace(/\.[^.]+$/, ''),
        });
      }
      setPendingImages((prev) => [...prev, ...processed].slice(0, 12));
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not process one or more selected images.');
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pendingImages.length === 0) {
      setErrorMessage('Please select at least one photo to upload.');
      return;
    }
    const targetSchoolId = isAdmin
      ? selectedSchoolId !== 'all'
        ? selectedSchoolId
        : uploadSchoolId || adminSchools[0]?.academy_id || ''
      : undefined;
    if (isAdmin && !targetSchoolId) {
      setErrorMessage('Please select a registered school first.');
      return;
    }

    setUploading(true);
    setErrorMessage(null);
    try {
      const payload = {
        academy_id: targetSchoolId,
        class_name: uploadClass || 'General',
        category: uploadCategory,
        title: uploadTitle.trim(),
        caption: uploadCaption.trim(),
        event_date: uploadEventDate,
        is_featured: uploadFeatured,
        photos: pendingImages.map((img, i) => ({
          image_url: img.image_url,
          title: uploadTitle.trim()
            ? pendingImages.length > 1
              ? `${uploadTitle.trim()} (${i + 1})`
              : uploadTitle.trim()
            : img.name || `${uploadClass} Moment`,
        })),
      };
      if (isAdmin) {
        await api.superAdmin.uploadGalleryPhoto(payload);
      } else {
        await api.teacher.uploadGalleryPhoto(payload);
      }
      setShowUploadModal(false);
      setPendingImages([]);
      setUploadTitle('');
      setUploadCaption('');
      setUploadFeatured(false);
      showToast(`${pendingImages.length} photo${pendingImages.length > 1 ? 's' : ''} added to ${uploadClass} Gallery.`);
      await loadGallery();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Photo upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleLike = async (photo: GalleryPhoto, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (isAdmin) return;
    try {
      const res = isTeacher
        ? await api.teacher.toggleGalleryLike(photo.id)
        : await api.student.toggleGalleryLike(photo.id);
      setPhotos((prev) =>
        prev.map((p) => (p.id === photo.id ? { ...p, liked_by: res.liked_by || [] } : p))
      );
    } catch {
      // ignore transient error
    }
  };

  const handleToggleFeature = async (photo: GalleryPhoto, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isTeacher) return;
    try {
      const updated = await api.teacher.toggleGalleryFeature(photo.id, !photo.is_featured);
      setPhotos((prev) => prev.map((p) => (p.id === photo.id ? updated : p)));
      showToast(updated.is_featured ? 'Photo highlighted at top of album.' : 'Removed highlight.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to update highlight.');
    }
  };

  const handleDelete = async (photo: GalleryPhoto, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      if (isAdmin) {
        await api.superAdmin.deleteGalleryPhoto(photo.id);
      } else {
        await api.teacher.deleteGalleryPhoto(photo.id);
      }
      setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
      if (lightboxIdx !== null) setLightboxIdx(null);
      showToast('Photo removed from gallery.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to delete photo.');
    }
  };

  const handleDownload = (photo: GalleryPhoto, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const link = document.createElement('a');
    link.href = photo.image_url;
    link.download = `${(photo.title || 'school-photo').replace(/[^a-z0-9-_]+/gi, '_')}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const openAccessModal = async () => {
    setShowAccessModal(true);
    setLoadingStaff(true);
    try {
      const data = await api.teacher.getStaff();
      setStaffList(Array.isArray(data?.faculty) ? data.faculty : []);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to load faculty list.');
    } finally {
      setLoadingStaff(false);
    }
  };

  const toggleTeacherAccess = async (member: any) => {
    setTogglingStaffId(member.id);
    try {
      const nextVal = !member.can_upload_gallery;
      const res = await api.teacher.setStaffGalleryPermission(member.id, nextVal);
      setStaffList((prev) =>
        prev.map((m) => (m.id === member.id ? { ...m, can_upload_gallery: res.can_upload_gallery } : m))
      );
      showToast(res.message || 'Gallery upload access updated.');
      await loadGallery();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to update teacher upload permission.');
    } finally {
      setTogglingStaffId(null);
    }
  };

  const activeLightboxPhoto = lightboxIdx !== null ? photos[lightboxIdx] : null;

  const visibleClassTabs = useMemo(() => {
    if (!isStaffEditor) {
      return [
        { id: 'all', label: detectedClass ? `${detectedClass} + Events` : 'All Photos' },
        ...(detectedClass ? [{ id: detectedClass, label: detectedClass }] : []),
        { id: 'General', label: 'School Events' },
      ];
    }
    const base = classes.length > 0 ? classes : ['General', ...Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`)];
    return [
      { id: 'all', label: 'All Classes' },
      ...base.map((c) => ({ id: c, label: c === 'General' ? 'School Events' : c })),
    ];
  }, [isStaffEditor, classes, detectedClass]);

  return (
    <div className="space-y-6">
      {/* Clean Editorial Header */}
      <div className="glass-card rounded-2xl p-6 border border-white/50 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-wider text-[var(--theme-accent)]">
            <Camera className="w-4 h-4" />
            <span>{academyName}</span>
            <span aria-hidden="true">·</span>
            <span>{isStaffEditor ? 'Class Albums' : detectedClass || 'Class Gallery'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--theme-text-primary)] tracking-tight">
            School &amp; Class Photo Gallery
          </h1>
          <p className="text-sm text-[var(--theme-text-muted)] max-w-2xl">
            {isAdmin
              ? 'View and manage per-class photo albums across all registered schools.'
              : isTeacher
              ? canUpload
                ? 'Share classroom memories, science fairs, sports days, and awards by class. Students automatically view their own class album and general school events.'
                : 'Browse school memories across classes. Photo uploads are restricted to Head Teacher & authorized faculty.'
              : `Memories and event albums for ${detectedClass || 'your class'} and campus-wide celebrations, curated by your teachers.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isTeacher && canManagePermissions && (
            <button
              type="button"
              onClick={openAccessModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold glass-input hover:bg-white/70 transition cursor-pointer"
            >
              <Users className="w-4 h-4 text-[var(--theme-accent)]" />
              <span>Upload Access</span>
            </button>
          )}
          {isStaffEditor && canUpload && (
            <button
              type="button"
              onClick={() => {
                if (selectedClass !== 'all') setUploadClass(selectedClass);
                setShowUploadModal(true);
              }}
              className="btn-theme-primary inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Upload Photos</span>
            </button>
          )}
          {isTeacher && !canUpload && (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold text-[var(--theme-text-muted)] bg-white/40 border border-white/60">
              <Lock className="w-3.5 h-3.5" />
              <span>View Only · Authorized Teachers Upload</span>
            </div>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {(statusMessage || errorMessage) && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium flex items-center justify-between ${
            errorMessage
              ? 'bg-rose-500/10 text-rose-800 border border-rose-500/20'
              : 'bg-emerald-500/10 text-emerald-800 border border-emerald-500/20'
          }`}
        >
          <span>{errorMessage || statusMessage}</span>
          <button
            type="button"
            onClick={() => {
              setErrorMessage(null);
              setStatusMessage(null);
            }}
            className="p-1 opacity-70 hover:opacity-100"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Compact Filter Bar: Class Tabs + Category Dropdown + Search */}
      <div className="glass-card rounded-2xl p-4 border border-white/50 space-y-3">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          {/* Class Filter Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
            {visibleClassTabs.map((cls) => {
              const active = selectedClass === cls.id;
              return (
                <button
                  key={cls.id}
                  type="button"
                  onClick={() => setSelectedClass(cls.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    active
                      ? 'btn-theme-primary shadow-sm'
                      : 'text-[var(--theme-text-secondary)] hover:bg-white/60 bg-white/30'
                  }`}
                >
                  {cls.label}
                </button>
              );
            })}
          </div>

          {/* Search & Album Category */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAdmin && !lockSchool && (
              <select
                aria-label="Filter by school"
                value={selectedSchoolId}
                onChange={(e) => setSelectedSchoolId(e.target.value)}
                className="glass-input rounded-xl px-3 py-2 text-xs font-semibold"
              >
                <option value="all">All Schools</option>
                {adminSchools.map((s) => (
                  <option key={s.academy_id} value={s.academy_id}>
                    {s.academy_name} ({s.photo_count})
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Filter by album category"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as any)}
              className="glass-input rounded-xl px-3 py-2 text-xs font-semibold"
            >
              {ALBUM_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadGallery();
              }}
              className="relative"
            >
              <Search className="w-3.5 h-3.5 text-[var(--theme-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search album or teacher..."
                className="glass-input rounded-xl pl-8 pr-3 py-2 text-xs w-44 sm:w-52"
              />
            </form>
          </div>
        </div>

        {/* Unboxed summary metadata */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/40 text-xs text-[var(--theme-text-muted)]">
          <div className="flex flex-wrap items-center gap-2 tabular-nums">
            <span className="font-semibold text-[var(--theme-text-primary)]">{photos.length} Photos</span>
            <span>·</span>
            <span>{selectedClass === 'all' ? (isStaffEditor ? 'All Classes' : `${detectedClass || 'Class'} & Events`) : selectedClass}</span>
            {authorizedTeachers.length > 0 && isTeacher && (
              <>
                <span>·</span>
                <span>
                  Authorized uploaders: {authorizedTeachers.map((t) => t.name).slice(0, 3).join(', ')}
                  {authorizedTeachers.length > 3 ? ` +${authorizedTeachers.length - 3}` : ''}
                </span>
              </>
            )}
          </div>
          <span>Click any photo to view fullscreen</span>
        </div>
      </div>

      {/* Gallery Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="glass-card rounded-2xl overflow-hidden border border-white/50 animate-pulse">
              <div className="aspect-[4/3] bg-white/30" />
              <div className="p-4 space-y-2">
                <div className="h-4 w-2/3 bg-white/40 rounded" />
                <div className="h-3 w-1/2 bg-white/30 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : photos.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 border border-white/50 text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--theme-accent)]/10 flex items-center justify-center text-[var(--theme-accent)]">
            <ImageIcon className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-bold text-[var(--theme-text-primary)]">No Photos in This Album Yet</h3>
          <p className="text-sm text-[var(--theme-text-muted)] max-w-md mx-auto">
            {isStaffEditor && canUpload
              ? 'Upload classroom highlights, annual day moments, science fair demos, or class group photos for students to enjoy.'
              : 'Your authorized class teachers have not uploaded photos for this filter yet.'}
          </p>
          {isStaffEditor && canUpload && (
            <button
              type="button"
              onClick={() => setShowUploadModal(true)}
              className="btn-theme-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold mt-2 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Upload First Photo</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {photos.map((photo, index) => {
            const likedByMe = Array.isArray(photo.liked_by) && photo.liked_by.includes(currentUserId);
            const canDeleteThis =
              isAdmin ||
              (isTeacher &&
                (canManagePermissions || (currentTeacherId && photo.uploader_id === currentTeacherId)));

            return (
              <article
                key={photo.id}
                onClick={() => setLightboxIdx(index)}
                className="group glass-card rounded-2xl overflow-hidden border border-white/50 hover:shadow-xl transition cursor-pointer flex flex-col"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-black/5">
                  <img
                    src={photo.image_url}
                    alt={`${photo.title || 'School moment'} — ${photo.class_name}`}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-500"
                  />

                  {photo.is_featured && (
                    <span className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/65 text-amber-300 text-[11px] font-bold backdrop-blur-sm">
                      <Sparkles className="w-3 h-3" />
                      Featured
                    </span>
                  )}

                  {/* Quick Hover Actions */}
                  <div className="absolute top-3 right-3 flex items-center gap-1.5 opacity-95 sm:opacity-0 sm:group-hover:opacity-100 transition">
                    <button
                      type="button"
                      onClick={(e) => handleDownload(photo, e)}
                      className="p-2 rounded-lg bg-black/60 text-white hover:bg-black/80 backdrop-blur-sm"
                      title="Download photo"
                      aria-label="Download photo"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    {isTeacher && canUpload && (
                      <button
                        type="button"
                        onClick={(e) => handleToggleFeature(photo, e)}
                        className={`p-2 rounded-lg backdrop-blur-sm ${
                          photo.is_featured
                            ? 'bg-amber-500 text-white'
                            : 'bg-black/60 text-white hover:bg-black/80'
                        }`}
                        title={photo.is_featured ? 'Remove highlight' : 'Feature photo'}
                        aria-label="Toggle featured photo"
                      >
                        <Star className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {canDeleteThis && (
                      <button
                        type="button"
                        onClick={(e) => handleDelete(photo, e)}
                        className="p-2 rounded-lg bg-rose-600/85 text-white hover:bg-rose-700 backdrop-blur-sm"
                        title="Delete photo"
                        aria-label="Delete photo"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-semibold text-[var(--theme-accent)] flex items-center gap-1.5 mb-1">
                      <span>{photo.class_name === 'General' ? 'School Events' : photo.class_name}</span>
                      <span>·</span>
                      <span>{CATEGORY_LABEL_MAP[photo.category] || 'Album'}</span>
                      <span>·</span>
                      <span className="tabular-nums">{photo.event_date || photo.created_at?.slice(0, 10)}</span>
                    </div>
                    <h3 className="font-bold text-[var(--theme-text-primary)] line-clamp-1">
                      {photo.title || 'School Memory'}
                    </h3>
                    {photo.caption && (
                      <p className="text-xs text-[var(--theme-text-muted)] mt-1 line-clamp-2">
                        {photo.caption}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2.5 border-t border-white/40 text-xs text-[var(--theme-text-muted)]">
                    <span className="truncate">By {photo.uploader_name}</span>
                    <button
                      type="button"
                      onClick={(e) => handleLike(photo, e)}
                      className={`inline-flex items-center gap-1.5 font-semibold tabular-nums px-2 py-1 rounded-lg transition cursor-pointer ${
                        likedByMe
                          ? 'text-rose-600 bg-rose-500/10'
                          : 'text-[var(--theme-text-muted)] hover:bg-white/50'
                      }`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${likedByMe ? 'fill-current' : ''}`} />
                      <span>{photo.liked_by?.length || 0}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Upload Photos Modal (Authorized Teachers & Admin Only) */}
      {showUploadModal && isStaffEditor && canUpload && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleUploadSubmit}
            className="glass-card rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 border border-white/60 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-[var(--theme-text-primary)]">
                  Upload Class Gallery Photos
                </h2>
                <p className="text-xs text-[var(--theme-text-muted)]">
                  Photos compress automatically and work online &amp; offline.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="p-1.5 rounded-lg hover:bg-white/50"
                aria-label="Close upload modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isAdmin && !lockSchool && (
              <div>
                <label className="block text-xs font-bold text-[var(--theme-text-secondary)] mb-1">
                  Target School
                </label>
                <select
                  value={uploadSchoolId}
                  onChange={(e) => setUploadSchoolId(e.target.value)}
                  className="glass-input w-full rounded-xl px-3 py-2 text-sm"
                >
                  {adminSchools.map((s) => (
                    <option key={s.academy_id} value={s.academy_id}>
                      {s.academy_name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-[var(--theme-text-secondary)] mb-1">
                  Target Class
                </label>
                <select
                  value={uploadClass}
                  onChange={(e) => setUploadClass(e.target.value)}
                  className="glass-input w-full rounded-xl px-3 py-2 text-sm"
                >
                  {(classes.length > 0 ? classes : ['General', ...Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`)]).map((c) => (
                    <option key={c} value={c}>
                      {c === 'General' ? 'School Events (All Classes)' : c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--theme-text-secondary)] mb-1">
                  Album Type
                </label>
                <select
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value as GalleryAlbumCategory)}
                  className="glass-input w-full rounded-xl px-3 py-2 text-sm"
                >
                  {ALBUM_CATEGORIES.filter((c) => c.id !== 'all').map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--theme-text-secondary)] mb-1">
                  Event Date
                </label>
                <input
                  type="date"
                  value={uploadEventDate}
                  onChange={(e) => setUploadEventDate(e.target.value)}
                  className="glass-input w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--theme-text-secondary)] mb-1">
                Album Title
              </label>
              <input
                type="text"
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="e.g., Science Exhibition Demo or Sports Day Finals"
                className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--theme-text-secondary)] mb-1">
                Short Caption (Optional)
              </label>
              <textarea
                rows={2}
                value={uploadCaption}
                onChange={(e) => setUploadCaption(e.target.value)}
                placeholder="Brief note about the activity or students..."
                className="glass-input w-full rounded-xl px-3.5 py-2 text-sm resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--theme-text-secondary)] mb-1.5">
                Select Photos (up to 12 at once)
              </label>
              <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-[var(--theme-accent)]/35 rounded-2xl p-6 cursor-pointer hover:bg-white/40 transition">
                <Upload className="w-6 h-6 text-[var(--theme-accent)]" />
                <span className="text-sm font-semibold text-[var(--theme-text-primary)]">
                  Choose PNG, JPG or WebP photos
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleFileSelect}
                  className="hidden"
                />
              </label>

              {pendingImages.length > 0 && (
                <div className="grid grid-cols-4 gap-2.5 mt-3">
                  {pendingImages.map((img, i) => (
                    <div key={i} className="relative aspect-square rounded-xl overflow-hidden border border-white/60">
                      <img src={img.image_url} alt={img.name} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setPendingImages((prev) => prev.filter((_, idx) => idx !== i))}
                        className="absolute top-1 right-1 p-1 rounded-full bg-black/70 text-white"
                        aria-label="Remove selected photo"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--theme-text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={uploadFeatured}
                onChange={(e) => setUploadFeatured(e.target.checked)}
                className="rounded"
              />
              <span>Pin as Featured Highlight at top of album</span>
            </label>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/40">
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="px-4 py-2 rounded-xl text-sm font-semibold glass-input cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploading || pendingImages.length === 0}
                className="btn-theme-primary px-5 py-2 rounded-xl text-sm font-bold disabled:opacity-50 cursor-pointer"
              >
                {uploading ? 'Uploading...' : `Publish ${pendingImages.length || ''} Photo${pendingImages.length === 1 ? '' : 's'}`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Head Teacher / Admin Faculty Gallery Upload Access Modal */}
      {showAccessModal && canManagePermissions && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card rounded-2xl w-full max-w-lg max-h-[85vh] overflow-y-auto p-6 border border-white/60 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-[var(--theme-accent)]" />
                <div>
                  <h2 className="text-lg font-extrabold text-[var(--theme-text-primary)]">
                    Gallery Upload Permissions
                  </h2>
                  <p className="text-xs text-[var(--theme-text-muted)]">
                    Choose which co-teachers can upload photos to class albums. Head Teachers always have access.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAccessModal(false)}
                className="p-1.5 rounded-lg hover:bg-white/50"
                aria-label="Close permissions modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingStaff ? (
              <p className="text-sm text-[var(--theme-text-muted)] py-6 text-center">Loading faculty list...</p>
            ) : staffList.length === 0 ? (
              <p className="text-sm text-[var(--theme-text-muted)] py-6 text-center">No faculty members found.</p>
            ) : (
              <div className="divide-y divide-white/40">
                {staffList.map((member) => {
                  const isHead = member.is_owner || member.role_in_academy === 'HEAD_TEACHER';
                  const allowed = Boolean(member.can_upload_gallery || isHead);
                  return (
                    <div key={member.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--theme-text-primary)] truncate">
                          {member.name}
                          {member.is_current_user ? ' (You)' : ''}
                        </p>
                        <p className="text-xs text-[var(--theme-text-muted)] truncate">
                          {member.subject || 'Faculty'} · {isHead ? 'Head Teacher (Always Enabled)' : 'Co-Teacher'}
                        </p>
                      </div>

                      {isHead ? (
                        <span className="text-xs font-bold text-emerald-700 shrink-0">Always Allowed</span>
                      ) : (
                        <button
                          type="button"
                          disabled={togglingStaffId === member.id}
                          onClick={() => toggleTeacherAccess(member)}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition shrink-0 cursor-pointer ${
                            allowed
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'glass-input text-[var(--theme-text-secondary)] hover:bg-white/70'
                          }`}
                        >
                          {togglingStaffId === member.id
                            ? 'Saving...'
                            : allowed
                            ? 'Can Upload ✓'
                            : 'Allow Upload'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Fullscreen Slideshow Lightbox */}
      {activeLightboxPhoto && lightboxIdx !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col justify-between p-4 sm:p-6"
          onClick={() => setLightboxIdx(null)}
        >
          <div className="flex items-center justify-between text-white" onClick={(e) => e.stopPropagation()}>
            <div className="min-w-0">
              <div className="text-xs text-white/70">
                {activeLightboxPhoto.class_name === 'General' ? 'School Events' : activeLightboxPhoto.class_name} ·{' '}
                {CATEGORY_LABEL_MAP[activeLightboxPhoto.category] || 'Album'} ·{' '}
                {activeLightboxPhoto.event_date || activeLightboxPhoto.created_at?.slice(0, 10)}
              </div>
              <h3 className="text-base sm:text-lg font-bold truncate">{activeLightboxPhoto.title}</h3>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={(e) => handleLike(activeLightboxPhoto, e)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white cursor-pointer"
              >
                <Heart
                  className={`w-4 h-4 ${
                    activeLightboxPhoto.liked_by?.includes(currentUserId) ? 'fill-rose-500 text-rose-500' : ''
                  }`}
                />
                <span className="tabular-nums">{activeLightboxPhoto.liked_by?.length || 0}</span>
              </button>
              <button
                type="button"
                onClick={(e) => handleDownload(activeLightboxPhoto, e)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                aria-label="Download photo"
              >
                <Download className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                aria-label="Close lightbox"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="relative flex-1 flex items-center justify-center my-4 min-h-0" onClick={(e) => e.stopPropagation()}>
            {photos.length > 1 && (
              <button
                type="button"
                onClick={() => setLightboxIdx((lightboxIdx - 1 + photos.length) % photos.length)}
                className="absolute left-2 sm:left-4 p-2.5 rounded-full bg-black/50 hover:bg-black/80 text-white cursor-pointer"
                aria-label="Previous photo"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}
            <img
              src={activeLightboxPhoto.image_url}
              alt={activeLightboxPhoto.title}
              referrerPolicy="no-referrer"
              className="max-h-full max-w-full rounded-xl object-contain shadow-2xl"
            />
            {photos.length > 1 && (
              <button
                type="button"
                onClick={() => setLightboxIdx((lightboxIdx + 1) % photos.length)}
                className="absolute right-2 sm:right-4 p-2.5 rounded-full bg-black/50 hover:bg-black/80 text-white cursor-pointer"
                aria-label="Next photo"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}
          </div>

          <div className="text-center text-white/80 text-xs sm:text-sm max-w-2xl mx-auto" onClick={(e) => e.stopPropagation()}>
            {activeLightboxPhoto.caption && <p className="mb-1">{activeLightboxPhoto.caption}</p>}
            <p className="text-white/50 text-xs tabular-nums">
              Uploaded by {activeLightboxPhoto.uploader_name} · Photo {lightboxIdx + 1} of {photos.length}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
