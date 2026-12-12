import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { isSuperAdminUser } from '../../utils/rbac';
import {
  LayoutDashboard,
  Users,
  Layers,
  CalendarCheck,
  BookOpen,
  FileCheck2,
  HelpCircle,
  Award,
  Megaphone,
  FileText,
  User,
  Settings,
  ShieldCheck,
  MessageSquare,
  MessagesSquare,
  Camera,
  Building2,
  Landmark,
  CalendarClock,
  FileSpreadsheet,
  Trophy,
  Timer,
  GraduationCap,
  X,
  Compass,
  MessageSquarePlus,
  Shield,
} from 'lucide-react';
import { usePreferences } from '../../context/PreferencesContext';

interface SidebarProps {
  currentView?: string;
  activeView?: string;
  onNavigate?: (view: string) => void;
  onSelectView?: (view: string) => void;
  onOpenFeedback?: () => void;
  onOpenLegalHelp?: (tab?: 'privacy' | 'terms' | 'help') => void;
  onReplayTour?: () => void;
  isOpen: boolean;
  onClose: () => void;
}

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentView,
  activeView,
  onNavigate,
  onSelectView,
  onOpenFeedback,
  onOpenLegalHelp,
  onReplayTour,
  isOpen,
  onClose,
}) => {
  const { user, teacher, student, role, hasFeature } = useAuth();
  const { t, language } = usePreferences();
  const current = currentView || activeView || 'dashboard';

  const handleSelect = (viewId: string) => {
    if (onNavigate) onNavigate(viewId);
    if (onSelectView) onSelectView(viewId);
    onClose();
  };

  const isTeacher =
    role === 'TEACHER' ||
    user?.role === 'TEACHER' ||
    role?.toLowerCase() === 'teacher' ||
    user?.role?.toLowerCase() === 'teacher';

  const canUseLeavePtm = hasFeature('leave_ptm');
  const canUseParentReport = hasFeature('parent_weekly_report');

  const teacherNavItems: NavItem[] = [
    { id: 'dashboard', label: t('menu.overview'), icon: LayoutDashboard },
    { id: 'students', label: t('menu.students'), icon: Users },
    { id: 'classes', label: t('menu.classes'), icon: Layers },
    { id: 'promotion', label: t('menu.promotion'), icon: GraduationCap },
    { id: 'attendance', label: t('menu.attendance'), icon: CalendarCheck },
    { id: 'notes', label: t('menu.materials'), icon: BookOpen },
    { id: 'doubts', label: t('menu.doubts'), icon: MessageSquare },
    { id: 'community', label: t('menu.community'), icon: MessagesSquare },
    { id: 'gallery', label: t('menu.gallery'), icon: Camera },
    { id: 'leaderboard', label: t('menu.leaderboard'), icon: Trophy },
    { id: 'assignments', label: t('menu.assignments'), icon: FileCheck2 },
    { id: 'tests', label: t('menu.tests'), icon: HelpCircle },
    { id: 'marks', label: t('menu.marks'), icon: Award },
    { id: 'announcements', label: t('menu.announcements'), icon: Megaphone },
    ...(canUseLeavePtm ? [{ id: 'leave-ptm', label: t('menu.leavePtm'), icon: CalendarClock }] : []),
    ...(canUseParentReport
      ? [{ id: 'parent-report', label: t('menu.parentReports'), icon: FileSpreadsheet }]
      : []),
    { id: 'reports', label: t('menu.reports'), icon: FileText },
    { id: 'school-profile', label: t('menu.schoolProfile'), icon: Landmark },
    { id: 'staff', label: t('menu.academy'), icon: Building2 },
    { id: 'profile', label: t('menu.profile'), icon: Settings },
  ];

  const studentNavItems: NavItem[] = [
    { id: 'dashboard', label: t('menu.overview'), icon: LayoutDashboard },
    { id: 'study-planner', label: t('menu.studyPlanner'), icon: Timer },
    { id: 'notes', label: t('menu.materials'), icon: BookOpen },
    { id: 'doubts', label: t('menu.doubts'), icon: MessageSquare },
    { id: 'community', label: t('menu.community'), icon: MessagesSquare },
    { id: 'gallery', label: t('menu.gallery'), icon: Camera },
    { id: 'leaderboard', label: t('menu.leaderboard'), icon: Trophy },
    { id: 'classmates', label: t('menu.classmates'), icon: Users },
    { id: 'tests', label: t('menu.tests'), icon: HelpCircle },
    { id: 'assignments', label: t('menu.assignments'), icon: FileCheck2 },
    { id: 'attendance', label: t('menu.attendance'), icon: CalendarCheck },
    { id: 'marks', label: t('menu.marks'), icon: Award },
    { id: 'announcements', label: t('menu.announcements'), icon: Megaphone },
    ...(canUseLeavePtm ? [{ id: 'leave-ptm', label: t('menu.leavePtm'), icon: CalendarClock }] : []),
    ...(canUseParentReport
      ? [{ id: 'parent-report', label: t('menu.parentReports'), icon: FileSpreadsheet }]
      : []),
    { id: 'school-profile', label: t('menu.schoolProfile'), icon: Landmark },
    { id: 'profile', label: t('menu.profile'), icon: User },
  ];

  const isSuperAdmin = isSuperAdminUser(user, teacher, student);
  const baseNavItems = isTeacher ? teacherNavItems : studentNavItems;
  const navItems: NavItem[] = isSuperAdmin
    ? [{ id: 'platform-admin', label: t('menu.admin'), icon: ShieldCheck }, ...baseNavItems]
    : baseNavItems;

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          id="sidebar-backdrop"
          onClick={onClose}
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-md z-40 lg:hidden"
        />
      )}

      {/* Sidebar container */}
      <aside
        id="app-sidebar"
        className={`fixed lg:static top-0 lg:top-16 bottom-0 left-0 z-50 lg:z-20 w-72 lg:w-64 glass-dark text-slate-200 border-r border-white/10 flex flex-col justify-between transition-transform duration-200 ease-in-out shrink-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Top: School Logo & Name + Mobile Close Button */}
        <div className="p-4 border-b border-white/10 bg-white/5 flex items-center justify-between">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <img
              src={(isTeacher ? teacher?.academy_logo : student?.academy_logo) || '/logo.png'}
              alt={
                isTeacher
                  ? teacher?.academy_name || teacher?.institution || 'School Logo'
                  : student?.academy_name || 'School Logo'
              }
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-contain bg-white/90 p-0.5 shrink-0 ring-1 ring-white/30 shadow-xs"
            />
            <div className="overflow-hidden">
              <span className="block text-xs font-bold text-white truncate">
                {isTeacher
                  ? teacher?.academy_name || teacher?.institution || 'Academiq Campus'
                  : student?.academy_name || 'Academiq Campus'}
              </span>
              <span className="block text-[11px] text-slate-300/80 truncate">
                {isTeacher
                  ? `Teacher: ${teacher?.teacher_id || 'teacher001'}`
                  : `${student?.class_name || 'Student'} · ID: ${student?.student_id || 'STU-001'}`}
              </span>
            </div>
          </div>

          <button
            id="close-sidebar-mobile-btn"
            type="button"
            onClick={onClose}
            className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Middle: Navigation Items */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1 scrollbar-thin">
          <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {isTeacher ? 'Faculty Workspace' : 'Student Portal'}
          </div>

          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = current === item.id;
            const isAdminItem = item.id === 'platform-admin';

            return (
              <button
                key={item.id}
                id={`sidebar-nav-${item.id}`}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all group cursor-pointer ${
                  isActive
                    ? isAdminItem
                      ? 'bg-emerald-500/85 text-white font-semibold shadow-lg shadow-emerald-950/40 border border-white/25 backdrop-blur-md'
                      : isTeacher
                      ? 'bg-indigo-500/85 text-white font-semibold shadow-lg shadow-indigo-950/40 border border-white/25 backdrop-blur-md'
                      : 'bg-emerald-500/85 text-white font-semibold shadow-lg shadow-emerald-950/40 border border-white/25 backdrop-blur-md'
                    : isAdminItem
                    ? 'bg-emerald-500/10 text-emerald-200 border border-emerald-400/25 hover:bg-emerald-500/20 hover:text-white'
                    : 'text-slate-300 hover:text-white hover:bg-white/10 active:bg-white/15'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive
                      ? 'text-white'
                      : isAdminItem
                      ? 'text-emerald-300'
                      : 'text-slate-400 group-hover:text-white'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Quick Help, Tour & Feedback Strip */}
        {(onOpenFeedback || onOpenLegalHelp || onReplayTour) && (
          <div className="px-3 py-2 border-t border-white/10 bg-white/5 flex flex-wrap gap-1.5">
            {onReplayTour && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onReplayTour();
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-slate-200 cursor-pointer"
              >
                <Compass className="w-3 h-3 text-amber-300" />
                <span>{language === 'hi' ? 'टूर' : 'Tour'}</span>
              </button>
            )}
            {onOpenFeedback && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFeedback();
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-slate-200 cursor-pointer"
              >
                <MessageSquarePlus className="w-3 h-3 text-emerald-300" />
                <span>{language === 'hi' ? 'फीडबैक' : 'Feedback'}</span>
              </button>
            )}
            {onOpenLegalHelp && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLegalHelp('privacy');
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-slate-200 cursor-pointer"
              >
                <Shield className="w-3 h-3 text-indigo-300" />
                <span>{language === 'hi' ? 'प्राइवेसी/सहायता' : 'Legal & FAQ'}</span>
              </button>
            )}
          </div>
        )}

        {/* Bottom: Credits & Contact requested by user */}
        <div className="p-3.5 border-t border-white/10 bg-white/5 text-[11px] text-slate-300 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-slate-200 font-medium">Build by <strong className="text-indigo-300">"Alok"</strong></span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/30 font-mono">Offline-Ready</span>
          </div>
          <div className="text-[10px] text-slate-400 truncate">
            "For More Details" - <a href="mailto:alokkumar02012@gmail.com" className="text-emerald-300 hover:underline">alokkumar02012@gmail.com</a>
          </div>
        </div>
      </aside>
    </>
  );
};
