import React, { useState, useEffect, Suspense, lazy } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PreferencesProvider, usePreferences } from './context/PreferencesContext';
import { LoginView } from './components/Auth/LoginView';
import { ForcePasswordChangeModal } from './components/Auth/ForcePasswordChangeModal';
import { Navbar } from './components/Common/Navbar';
import { Sidebar } from './components/Common/Sidebar';
import { MobileBottomNav } from './components/Common/MobileBottomNav';
import { NotificationDrawer } from './components/Common/NotificationDrawer';
import { GlobalSearchModal } from './components/Common/GlobalSearchModal';
import { NetworkStatusIndicator } from './components/Common/NetworkStatusIndicator';
import { SupportChatWidget } from './components/Common/SupportChatWidget';
import { CookieConsentBanner } from './components/Common/CookieConsentBanner';
import { NotFoundPage } from './components/Common/NotFoundPage';
import { LegalHelpModal, LegalHelpTab } from './components/Common/LegalHelpModal';
import { FeedbackModal } from './components/Common/FeedbackModal';
import { OnboardingTourModal } from './components/Common/OnboardingTourModal';
import { isViewAllowedForRole, isSuperAdminUser } from './utils/rbac';
import {
  getRouteSeoMetadata,
  isKnownSeoRoute,
  normalizeSeoPath,
  resolvePublicOrigin,
} from './seo/metadata';

// Primary dashboards stay eager for instant first paint; secondary views load on-demand
import { TeacherDashboard } from './components/Teacher/TeacherDashboard';
import { StudentDashboard } from './components/Student/StudentDashboard';

const PlatformAdminConsole = lazy(() =>
  import('./components/Admin/PlatformAdminConsole').then((m) => ({ default: m.PlatformAdminConsole }))
);
const StudentCommunityHub = lazy(() =>
  import('./components/Common/StudentCommunityHub').then((m) => ({ default: m.StudentCommunityHub }))
);
const ClassGallery = lazy(() =>
  import('./components/Common/ClassGallery').then((m) => ({ default: m.ClassGallery }))
);
const StreaksBadgesHub = lazy(() =>
  import('./components/Common/StreaksBadgesHub').then((m) => ({ default: m.StreaksBadgesHub }))
);
const ClassMembersDirectory = lazy(() =>
  import('./components/Student/ClassMembersDirectory').then((m) => ({ default: m.ClassMembersDirectory }))
);
const AcademicPromotionConsole = lazy(() =>
  import('./components/Common/AcademicPromotionConsole').then((m) => ({ default: m.AcademicPromotionConsole }))
);
const StudyPlannerHub = lazy(() =>
  import('./components/Student/StudyPlannerHub').then((m) => ({ default: m.StudyPlannerHub }))
);
const SchoolProfileSection = lazy(() =>
  import('./components/Common/SchoolProfileSection').then((m) => ({ default: m.SchoolProfileSection }))
);
const LeaveAndPtmPanel = lazy(() =>
  import('./components/Common/LeaveAndPtmPanel').then((m) => ({ default: m.LeaveAndPtmPanel }))
);
const ParentReportHub = lazy(() =>
  import('./components/Common/ParentReportHub').then((m) => ({ default: m.ParentReportHub }))
);

// Lazy-loaded Teacher Views
const StudentManagement = lazy(() =>
  import('./components/Teacher/StudentManagement').then((m) => ({ default: m.StudentManagement }))
);
const ClassManagement = lazy(() =>
  import('./components/Teacher/ClassManagement').then((m) => ({ default: m.ClassManagement }))
);
const AttendanceTracker = lazy(() =>
  import('./components/Teacher/AttendanceTracker').then((m) => ({ default: m.AttendanceTracker }))
);
const NotesManager = lazy(() =>
  import('./components/Teacher/NotesManager').then((m) => ({ default: m.NotesManager }))
);
const TeacherDoubts = lazy(() =>
  import('./components/Teacher/TeacherDoubts').then((m) => ({ default: m.TeacherDoubts }))
);
const AssignmentManager = lazy(() =>
  import('./components/Teacher/AssignmentManager').then((m) => ({ default: m.AssignmentManager }))
);
const TestManager = lazy(() =>
  import('./components/Teacher/TestManager').then((m) => ({ default: m.TestManager }))
);
const MarksManager = lazy(() =>
  import('./components/Teacher/MarksManager').then((m) => ({ default: m.MarksManager }))
);
const AnnouncementManager = lazy(() =>
  import('./components/Teacher/AnnouncementManager').then((m) => ({ default: m.AnnouncementManager }))
);
const ReportsManager = lazy(() =>
  import('./components/Teacher/ReportsManager').then((m) => ({ default: m.ReportsManager }))
);
const TeacherProfileSettings = lazy(() =>
  import('./components/Teacher/TeacherProfileSettings').then((m) => ({ default: m.TeacherProfileSettings }))
);
const FacultyCollaboration = lazy(() =>
  import('./components/Teacher/FacultyCollaboration').then((m) => ({ default: m.FacultyCollaboration }))
);

// Lazy-loaded Student Views
const StudentNotesLibrary = lazy(() =>
  import('./components/Student/StudentNotesLibrary').then((m) => ({ default: m.StudentNotesLibrary }))
);
const StudentDoubts = lazy(() =>
  import('./components/Student/StudentDoubts').then((m) => ({ default: m.StudentDoubts }))
);
const StudentAssignments = lazy(() =>
  import('./components/Student/StudentAssignments').then((m) => ({ default: m.StudentAssignments }))
);
const StudentTests = lazy(() =>
  import('./components/Student/StudentTests').then((m) => ({ default: m.StudentTests }))
);
const StudentAttendance = lazy(() =>
  import('./components/Student/StudentAttendance').then((m) => ({ default: m.StudentAttendance }))
);
const StudentMarks = lazy(() =>
  import('./components/Student/StudentMarks').then((m) => ({ default: m.StudentMarks }))
);
const StudentAnnouncements = lazy(() =>
  import('./components/Student/StudentAnnouncements').then((m) => ({ default: m.StudentAnnouncements }))
);
const StudentProfile = lazy(() =>
  import('./components/Student/StudentProfile').then((m) => ({ default: m.StudentProfile }))
);

const ViewLoadingFallback: React.FC = () => (
  <div className="glass-card rounded-2xl p-8 text-center text-sm font-medium text-slate-600">
    Loading workspace module...
  </div>
);

function isKnownAppPath(pathname: string): boolean {
  return isKnownSeoRoute(pathname);
}

const VIEW_TO_SEO_PATH: Record<string, string> = {
  dashboard: '/',
  tests: '/tests',
  notes: '/notes',
  community: '/community',
  gallery: '/gallery',
};

const AppContent: React.FC = () => {
  const { user, teacher, student, role, isLoading, mustChangePassword, setMustChangePassword, hasFeature } = useAuth();
  const { t, isDark, toggleTheme, language, toggleLanguage } = usePreferences();
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const initialRouteMeta = getRouteSeoMetadata(
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [currentView, setCurrentView] = useState<string>(initialRouteMeta.defaultView || 'dashboard');
  const [initialDetailId, setInitialDetailId] = useState<string | undefined>(undefined);

  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [legalHelpModal, setLegalHelpModal] = useState<{ open: boolean; tab: LegalHelpTab }>({
    open: false,
    tab: 'privacy',
  });
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);

  const isNotFound = !isKnownAppPath(pathname);

  const openLegalHelp = (tab: LegalHelpTab = 'privacy') => {
    setLegalHelpModal({ open: true, tab });
  };

  // Auto-open 4-step Onboarding Quick Tour once for first-time authenticated users
  useEffect(() => {
    if (!user || isLoading || mustChangePassword || isNotFound) return;
    const tourKey = `academiq_tour_done_${user.id}`;
    try {
      if (!localStorage.getItem(tourKey)) {
        setTourOpen(true);
      }
    } catch {
      // ignore
    }
  }, [user, isLoading, mustChangePassword, isNotFound]);

  const handleCloseTour = () => {
    setTourOpen(false);
    if (user?.id) {
      try {
        localStorage.setItem(`academiq_tour_done_${user.id}`, '1');
      } catch {
        // ignore
      }
    }
  };

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleReturnHomeFrom404 = () => {
    window.history.pushState({}, '', '/');
    setPathname('/');
  };

  const isFeatureAllowedForView = (view: string) => {
    if (view === 'leave-ptm') return hasFeature('leave_ptm');
    if (view === 'parent-report') return hasFeature('parent_weekly_report');
    return true;
  };

  const handleNavigate = (view: string, detailId?: string) => {
    const effectiveRole = role || user?.role;
    if (
      !isViewAllowedForRole(effectiveRole, view, user?.email, teacher?.email, student?.email) ||
      !isFeatureAllowedForView(view)
    ) {
      console.warn(`[RBAC] Access denied: Role "${effectiveRole}" cannot access view "${view}". Falling back to dashboard.`);
      setCurrentView('dashboard');
      setInitialDetailId(undefined);
      return;
    }
    setCurrentView(view);
    setInitialDetailId(detailId);

    if (typeof window !== 'undefined' && !isNotFound) {
      const targetPath = VIEW_TO_SEO_PATH[view] || '/';
      if (normalizeSeoPath(window.location.pathname) !== targetPath) {
        window.history.replaceState({}, '', targetPath);
        setPathname(targetPath);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Keep view in sync with role & feature allocation changes
  useEffect(() => {
    if (user) {
      const effectiveRole = role || user.role;
      if (
        !isViewAllowedForRole(effectiveRole, currentView, user.email, teacher?.email, student?.email) ||
        !isFeatureAllowedForView(currentView)
      ) {
        setCurrentView('dashboard');
      }
    }
  }, [user, teacher, student, role, currentView, hasFeature]);

  // Dynamically sync browser title, SEO meta descriptions, canonical URL & OpenGraph/Twitter tags
  useEffect(() => {
    const routeMeta = getRouteSeoMetadata(pathname);
    const schoolName = teacher?.academy_name || teacher?.institution || student?.academy_name;
    const computedTitle =
      isNotFound || !schoolName
        ? routeMeta.title
        : `${schoolName} – ${routeMeta.eyebrow || 'Academiq Learning Suite'}`;

    document.title = computedTitle;

    if (typeof window !== 'undefined') {
      const setMetaTag = (attr: 'name' | 'property', key: string, content: string) => {
        let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
        if (!el) {
          el = document.createElement('meta');
          el.setAttribute(attr, key);
          document.head.appendChild(el);
        }
        el.content = content;
      };

      const origin = resolvePublicOrigin(window.location.origin);
      const canonicalPath = routeMeta.isNotFound ? pathname : routeMeta.path;
      const canonicalUrl = `${origin}${canonicalPath}`;
      const absSocialImg = `${origin}${routeMeta.imagePath}`;

      let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!canonicalLink) {
        canonicalLink = document.createElement('link');
        canonicalLink.rel = 'canonical';
        document.head.appendChild(canonicalLink);
      }
      canonicalLink.href = canonicalUrl;

      setMetaTag('name', 'description', routeMeta.description);
      setMetaTag('name', 'robots', routeMeta.robots || 'index, follow');
      setMetaTag('property', 'og:title', computedTitle);
      setMetaTag('property', 'og:description', routeMeta.ogDescription);
      setMetaTag('property', 'og:url', canonicalUrl);
      setMetaTag('property', 'og:image', absSocialImg);
      setMetaTag('property', 'og:image:secure_url', absSocialImg);
      setMetaTag('property', 'og:image:alt', routeMeta.imageAlt);
      setMetaTag('name', 'twitter:title', computedTitle);
      setMetaTag('name', 'twitter:description', routeMeta.ogDescription);
      setMetaTag('name', 'twitter:image', absSocialImg);
      setMetaTag('name', 'twitter:image:alt', routeMeta.imageAlt);
    }
  }, [isNotFound, pathname, teacher?.academy_name, teacher?.institution, student?.academy_name]);

  if (isNotFound) {
    return (
      <>
        <NotFoundPage requestedPath={pathname} onGoHome={handleReturnHomeFrom404} />
        <CookieConsentBanner />
      </>
    );
  }

  if (isLoading) {
    return (
      <div className="min-h-screen glass-ambient-dark relative overflow-hidden flex flex-col items-center justify-between p-6 text-white selection:bg-indigo-500 selection:text-white">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="glass-orb absolute -top-28 -left-24 w-96 h-96 rounded-full bg-rose-400/25 blur-3xl" />
          <div className="glass-orb-delayed absolute top-1/3 -right-28 w-96 h-96 rounded-full bg-emerald-400/22 blur-3xl" />
          <div className="glass-orb absolute -bottom-24 left-1/3 w-80 h-80 rounded-full bg-amber-300/18 blur-3xl" />
        </div>

        <div className="w-full" />

        <div className="relative z-10 glass-dark-card rounded-3xl px-8 py-9 flex flex-col items-center text-center max-w-md w-full mx-auto space-y-5 animate-in fade-in zoom-in-95 duration-300">
          <div className="relative">
            <img
              src="/logo.png"
              alt="Academiq Logo"
              referrerPolicy="no-referrer"
              className="w-20 h-20 rounded-2xl object-cover shadow-2xl shadow-indigo-500/40 ring-2 ring-white/30 bg-white/95 p-0.5"
            />
          </div>

          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Academiq
            </h1>
            <p className="text-xs font-medium text-slate-200">
              Academic &amp; Online Mock Test Excellence Suite
            </p>
          </div>

          <div className="w-full max-w-xs py-1">
            <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-r from-indigo-300 via-amber-200 to-emerald-300 rounded-full animate-pulse w-3/4 mx-auto" />
            </div>
          </div>

          <div className="pt-4 border-t border-white/15 w-full space-y-2">
            <div className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/10 border border-white/20 text-xs font-medium text-slate-100 backdrop-blur-md">
              <span>Build by <strong className="text-indigo-300 font-bold">"Alok"</strong></span>
            </div>
            <div className="text-xs text-slate-200 flex flex-col sm:flex-row items-center justify-center gap-1.5">
              <span>"For More Details" -</span>
              <a
                href="mailto:alokkumar02012@gmail.com"
                className="text-emerald-300 hover:text-emerald-200 font-mono font-medium underline underline-offset-2 transition-colors"
              >
                "alokkumar02012@gmail.com"
              </a>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-[11px] text-slate-300 font-medium pb-2">
          Academiq Workspace · Offline Capable Architecture
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LoginView initialRole={getRouteSeoMetadata(pathname).defaultRole} />
        <SupportChatWidget />
        <CookieConsentBanner />
      </>
    );
  }

  const isTeacher =
    role === 'TEACHER' ||
    user.role === 'TEACHER' ||
    role?.toLowerCase() === 'teacher' ||
    user.role?.toLowerCase() === 'teacher';

  const isStudent =
    role === 'STUDENT' ||
    user.role === 'STUDENT' ||
    role?.toLowerCase() === 'student' ||
    user.role?.toLowerCase() === 'student';

  return (
    <div className="academiq-glass-shell min-h-screen relative flex flex-col antialiased text-slate-900 overflow-x-hidden selection:bg-indigo-500 selection:text-white">
      {/* Atmospheric Fixed Glassmorphism Backdrop & Glowing Orbs */}
      <div className="fixed inset-0 -z-10 glass-ambient-canvas pointer-events-none overflow-hidden">
        <div className="glass-orb absolute -top-32 -left-24 w-[440px] h-[440px] rounded-full bg-rose-300/24 blur-3xl" />
        <div className="glass-orb-delayed absolute top-1/4 -right-28 w-[420px] h-[420px] rounded-full bg-amber-200/25 blur-3xl" />
        <div className="glass-orb absolute -bottom-32 left-1/3 w-[460px] h-[460px] rounded-full bg-emerald-300/20 blur-3xl" />
      </div>

      {/* Optional Forced Password Change Modal */}
      {mustChangePassword && (
        <ForcePasswordChangeModal onClose={() => setMustChangePassword(false)} />
      )}

      {/* Top Global Navbar */}
      <Navbar
        onOpenNotifications={() => setIsNotificationsOpen(true)}
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenSchoolProfile={() => handleNavigate('school-profile')}
        onOpenAdminConsole={() => handleNavigate('platform-admin')}
        onOpenFeedback={() => setFeedbackModalOpen(true)}
        onOpenLegalHelp={(tab) => openLegalHelp(tab || 'help')}
        onReplayTour={() => setTourOpen(true)}
        onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
        isSidebarOpen={isSidebarOpen}
        activeView={currentView}
      />

      <div className="flex-1 flex overflow-hidden">
        {/* Desktop & Mobile Slide-over Sidebar */}
        <Sidebar
          currentView={currentView}
          activeView={currentView}
          onNavigate={handleNavigate}
          onSelectView={handleNavigate}
          onOpenFeedback={() => setFeedbackModalOpen(true)}
          onOpenLegalHelp={(tab) => openLegalHelp(tab || 'privacy')}
          onReplayTour={() => setTourOpen(true)}
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
        />

        {/* Main Content Area */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 pb-24 md:pb-8 max-w-7xl mx-auto w-full">
          <Suspense fallback={<ViewLoadingFallback />}>
            {isTeacher && (
              <>
                {currentView === 'dashboard' && <TeacherDashboard onNavigate={handleNavigate} />}
                {currentView === 'students' && (
                  <StudentManagement initialDetailStudentId={initialDetailId} />
                )}
                {currentView === 'classes' && <ClassManagement onNavigate={handleNavigate} />}
                {currentView === 'promotion' && <AcademicPromotionConsole mode="teacher" />}
                {currentView === 'attendance' && <AttendanceTracker />}
                {currentView === 'notes' && (
                  <NotesManager initialDetailMaterialId={initialDetailId} />
                )}
                {currentView === 'doubts' && (
                  <TeacherDoubts initialDetailDoubtId={initialDetailId} />
                )}
                {currentView === 'community' && <StudentCommunityHub mode="teacher" />}
                {currentView === 'gallery' && (
                  <ClassGallery
                    role="TEACHER"
                    currentUserId={user.id}
                    currentTeacherId={teacher?.id}
                  />
                )}
                {currentView === 'leaderboard' && <StreaksBadgesHub mode="teacher" />}
                {currentView === 'assignments' && (
                  <AssignmentManager initialDetailAssignmentId={initialDetailId} />
                )}
                {currentView === 'tests' && <TestManager />}
                {currentView === 'marks' && <MarksManager />}
                {currentView === 'announcements' && (
                  <AnnouncementManager initialDetailAnnouncementId={initialDetailId} />
                )}
                {currentView === 'leave-ptm' && hasFeature('leave_ptm') && (
                  <LeaveAndPtmPanel mode="teacher" />
                )}
                {currentView === 'parent-report' && hasFeature('parent_weekly_report') && (
                  <ParentReportHub mode="teacher" />
                )}
                {currentView === 'reports' && <ReportsManager />}
                {currentView === 'school-profile' && <SchoolProfileSection mode="teacher" />}
                {currentView === 'staff' && <FacultyCollaboration />}
                {currentView === 'profile' && (
                  <TeacherProfileSettings
                    onOpenLegalHelp={(tab) => openLegalHelp(tab || 'help')}
                    onOpenFeedback={() => setFeedbackModalOpen(true)}
                    onReplayTour={() => setTourOpen(true)}
                  />
                )}
                {currentView === 'platform-admin' && isSuperAdminUser(user, teacher, student) && (
                  <PlatformAdminConsole initialSection={initialDetailId} />
                )}
              </>
            )}

            {isStudent && (
              <>
                {currentView === 'dashboard' && <StudentDashboard onNavigate={handleNavigate} />}
                {currentView === 'study-planner' && <StudyPlannerHub />}
                {currentView === 'notes' && (
                  <StudentNotesLibrary initialDetailMaterialId={initialDetailId} />
                )}
                {currentView === 'doubts' && (
                  <StudentDoubts initialDetailDoubtId={initialDetailId} />
                )}
                {currentView === 'community' && <StudentCommunityHub mode="student" />}
                {currentView === 'gallery' && (
                  <ClassGallery role="STUDENT" currentUserId={user.id} />
                )}
                {currentView === 'leaderboard' && <StreaksBadgesHub mode="student" />}
                {currentView === 'classmates' && <ClassMembersDirectory />}
                {currentView === 'assignments' && (
                  <StudentAssignments initialDetailAssignmentId={initialDetailId} />
                )}
                {currentView === 'tests' && (
                  <StudentTests initialDetailTestId={initialDetailId} />
                )}
                {currentView === 'attendance' && <StudentAttendance />}
                {currentView === 'marks' && <StudentMarks />}
                {currentView === 'announcements' && (
                  <StudentAnnouncements initialDetailAnnouncementId={initialDetailId} />
                )}
                {currentView === 'leave-ptm' && hasFeature('leave_ptm') && (
                  <LeaveAndPtmPanel mode="student" />
                )}
                {currentView === 'parent-report' && hasFeature('parent_weekly_report') && (
                  <ParentReportHub mode="student" />
                )}
                {currentView === 'school-profile' && <SchoolProfileSection mode="student" />}
                {currentView === 'profile' && (
                  <StudentProfile
                    onOpenLegalHelp={(tab) => openLegalHelp(tab || 'help')}
                    onOpenFeedback={() => setFeedbackModalOpen(true)}
                    onReplayTour={() => setTourOpen(true)}
                  />
                )}
                {currentView === 'platform-admin' && isSuperAdminUser(user, teacher, student) && (
                  <PlatformAdminConsole />
                )}
              </>
            )}
          </Suspense>

          {/* Compact Legal, Feedback, Tour & Quick Preferences Footer */}
          <footer className="mt-10 pt-4 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 print:hidden">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => openLegalHelp('privacy')}
                className="hover:text-indigo-700 underline underline-offset-2 cursor-pointer"
              >
                {t('footer.privacy')}
              </button>
              <button
                type="button"
                onClick={() => openLegalHelp('terms')}
                className="hover:text-indigo-700 underline underline-offset-2 cursor-pointer"
              >
                {t('footer.terms')}
              </button>
              <button
                type="button"
                onClick={() => openLegalHelp('help')}
                className="hover:text-indigo-700 underline underline-offset-2 cursor-pointer"
              >
                {t('footer.helpFaq')}
              </button>
              <button
                type="button"
                onClick={() => setFeedbackModalOpen(true)}
                className="hover:text-emerald-700 font-semibold underline underline-offset-2 cursor-pointer"
              >
                {t('footer.feedback')}
              </button>
              <button
                type="button"
                onClick={() => setTourOpen(true)}
                className="hover:text-indigo-700 underline underline-offset-2 cursor-pointer"
              >
                {t('footer.tour')}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleLanguage}
                className="px-2 py-0.5 rounded-md border border-slate-200 hover:border-indigo-300 font-semibold cursor-pointer"
              >
                {language === 'hi' ? 'EN / हिं' : 'EN / हिं'}
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                className="px-2 py-0.5 rounded-md border border-slate-200 hover:border-indigo-300 font-semibold cursor-pointer"
              >
                {isDark ? t('nav.lightMode') : t('nav.darkMode')}
              </button>
            </div>
          </footer>
        </main>
      </div>

      {/* Mobile Bottom Bar for touch-friendly navigation */}
      <MobileBottomNav
        currentView={currentView}
        activeView={currentView}
        onNavigate={handleNavigate}
        onSelectView={handleNavigate}
        onOpenSidebar={() => setIsSidebarOpen(true)}
        onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
      />

      {/* Global Search Dialog Modal */}
      {isSearchOpen && (
        <GlobalSearchModal
          isOpen={isSearchOpen}
          onClose={() => setIsSearchOpen(false)}
          onNavigate={handleNavigate}
        />
      )}

      {/* Notification Drawer Modal */}
      {isNotificationsOpen && (
        <NotificationDrawer
          isOpen={isNotificationsOpen}
          onClose={() => setIsNotificationsOpen(false)}
          onNavigate={handleNavigate}
        />
      )}
      <NetworkStatusIndicator />
      <SupportChatWidget />
      <CookieConsentBanner hasBottomNav />

      <LegalHelpModal
        open={legalHelpModal.open}
        initialTab={legalHelpModal.tab}
        onClose={() => setLegalHelpModal((prev) => ({ ...prev, open: false }))}
        onStartTour={() => setTourOpen(true)}
        onOpenFeedback={() => setFeedbackModalOpen(true)}
      />

      <FeedbackModal
        open={feedbackModalOpen}
        currentView={currentView}
        onClose={() => setFeedbackModalOpen(false)}
      />

      <OnboardingTourModal
        open={tourOpen}
        role={
          isSuperAdminUser(user, teacher, student)
            ? 'ADMIN'
            : isTeacher
            ? 'TEACHER'
            : 'STUDENT'
        }
        onClose={handleCloseTour}
      />
    </div>
  );
};

export default function App() {
  return (
    <PreferencesProvider>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </PreferencesProvider>
  );
}

