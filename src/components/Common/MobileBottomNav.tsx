import React from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  LayoutDashboard,
  FileCheck2,
  HelpCircle,
  CalendarCheck,
  Users,
  Award,
  Menu,
  ShieldCheck,
  MessagesSquare,
} from 'lucide-react';
import { isSuperAdminUser } from '../../utils/rbac';
import { usePreferences } from '../../context/PreferencesContext';

interface MobileBottomNavProps {
  currentView?: string;
  activeView?: string;
  onNavigate?: (view: string) => void;
  onSelectView?: (view: string) => void;
  onOpenSidebar?: () => void;
  onToggleSidebar?: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentView,
  activeView,
  onNavigate,
  onSelectView,
  onOpenSidebar,
  onToggleSidebar,
}) => {
  const { user, teacher, student, role } = useAuth();
  const { t, language } = usePreferences();
  const active = currentView || activeView || 'dashboard';
  const isSuperAdmin = isSuperAdminUser(user, teacher, student);

  const handleSelect = (viewId: string) => {
    if (onNavigate) onNavigate(viewId);
    if (onSelectView) onSelectView(viewId);
  };

  const handleOpenMenu = () => {
    if (onOpenSidebar) onOpenSidebar();
    if (onToggleSidebar) onToggleSidebar();
  };

  const isTeacher =
    role === 'TEACHER' ||
    user?.role === 'TEACHER' ||
    role?.toLowerCase() === 'teacher' ||
    user?.role?.toLowerCase() === 'teacher';

  if (isTeacher) {
    return (
      <nav
        id="teacher-mobile-bottom-nav"
        aria-label="Teacher Mobile Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 glass-nav border-t px-1 py-1.5 flex items-center justify-around select-none"
      >
        <button
          id="btn-mobile-overview"
          type="button"
          onClick={() => handleSelect('dashboard')}
          className={`flex-1 flex flex-col items-center py-1.5 px-1 rounded-xl text-[10px] transition-all cursor-pointer ${
            active === 'dashboard'
              ? 'text-indigo-600 font-bold bg-indigo-50/70 scale-105'
              : 'text-slate-500 hover:text-slate-900 active:scale-95'
          }`}
        >
          <LayoutDashboard className="w-5 h-5 mb-0.5" />
          <span>{t('menu.overview')}</span>
        </button>

        <button
          id="btn-mobile-students"
          type="button"
          onClick={() => handleSelect('students')}
          className={`flex-1 flex flex-col items-center py-1.5 px-1 rounded-xl text-[10px] transition-all cursor-pointer ${
            active === 'students'
              ? 'text-indigo-600 font-bold bg-indigo-50/70 scale-105'
              : 'text-slate-500 hover:text-slate-900 active:scale-95'
          }`}
        >
          <Users className="w-5 h-5 mb-0.5" />
          <span>{t('menu.students')}</span>
        </button>

        <button
          id="btn-mobile-attendance"
          type="button"
          onClick={() => handleSelect('attendance')}
          className={`flex-1 flex flex-col items-center py-1.5 px-1 rounded-xl text-[10px] transition-all cursor-pointer ${
            active === 'attendance'
              ? 'text-indigo-600 font-bold bg-indigo-50/70 scale-105'
              : 'text-slate-500 hover:text-slate-900 active:scale-95'
          }`}
        >
          <CalendarCheck className="w-5 h-5 mb-0.5" />
          <span>{t('menu.attendance')}</span>
        </button>

        {isSuperAdmin ? (
          <button
            id="btn-mobile-platform-admin"
            type="button"
            onClick={() => handleSelect('platform-admin')}
            className={`flex-1 flex flex-col items-center py-1.5 px-1 rounded-xl text-[10px] transition-all cursor-pointer ${
              active === 'platform-admin'
                ? 'text-emerald-700 font-bold bg-emerald-50 scale-105'
                : 'text-emerald-700 font-semibold hover:bg-emerald-50/70 active:scale-95'
            }`}
          >
            <ShieldCheck className="w-5 h-5 mb-0.5 text-emerald-600" />
            <span>{language === 'hi' ? 'एडमिन' : 'Admin'}</span>
          </button>
        ) : (
          <button
            id="btn-mobile-community"
            type="button"
            onClick={() => handleSelect('community')}
            className={`flex-1 flex flex-col items-center py-1.5 px-1 rounded-xl text-[10px] transition-all cursor-pointer ${
              active === 'community'
                ? 'text-indigo-600 font-bold bg-indigo-50/70 scale-105'
                : 'text-slate-500 hover:text-slate-900 active:scale-95'
            }`}
          >
            <MessagesSquare className="w-5 h-5 mb-0.5" />
            <span>{language === 'hi' ? 'चैट' : 'Class Chat'}</span>
          </button>
        )}

        <button
          id="btn-mobile-all-tools"
          type="button"
          onClick={handleOpenMenu}
          className="flex-1 flex flex-col items-center py-1.5 px-1 rounded-xl text-[10px] font-medium text-slate-600 hover:text-indigo-600 active:scale-95 transition-all cursor-pointer"
        >
          <Menu className="w-5 h-5 mb-0.5 text-indigo-500" />
          <span className="font-semibold text-slate-800">{language === 'hi' ? 'मेनू' : 'All Tools'}</span>
        </button>
      </nav>
    );
  }

  // Student mobile bottom nav
  return (
    <nav
      id="student-mobile-bottom-nav"
      aria-label="Student Mobile Navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-30 glass-nav border-t px-1 py-1.5 flex items-center justify-around select-none"
    >
      <button
        id="btn-student-mobile-home"
        type="button"
        onClick={() => handleSelect('dashboard')}
        className={`flex-1 flex flex-col items-center py-1.5 px-1 rounded-xl text-[10px] transition-all cursor-pointer ${
          active === 'dashboard'
            ? 'text-emerald-600 font-bold bg-emerald-50/70 scale-105'
            : 'text-slate-500 hover:text-slate-900 active:scale-95'
        }`}
      >
        <LayoutDashboard className="w-5 h-5 mb-0.5" />
        <span>{t('menu.overview')}</span>
      </button>

      <button
        id="btn-student-mobile-community"
        type="button"
        onClick={() => handleSelect('community')}
        className={`flex-1 flex flex-col items-center py-1.5 px-1 rounded-xl text-[10px] transition-all cursor-pointer ${
          active === 'community'
            ? 'text-emerald-600 font-bold bg-emerald-50/70 scale-105'
            : 'text-slate-500 hover:text-slate-900 active:scale-95'
        }`}
      >
        <MessagesSquare className="w-5 h-5 mb-0.5" />
        <span>{language === 'hi' ? 'कम्युनिटी' : 'Community'}</span>
      </button>

      <button
        id="btn-student-mobile-assignments"
        type="button"
        onClick={() => handleSelect('assignments')}
        className={`flex-1 flex flex-col items-center py-1.5 px-1 rounded-xl text-[10px] transition-all cursor-pointer ${
          active === 'assignments'
            ? 'text-emerald-600 font-bold bg-emerald-50/70 scale-105'
            : 'text-slate-500 hover:text-slate-900 active:scale-95'
        }`}
      >
        <FileCheck2 className="w-5 h-5 mb-0.5" />
        <span>{t('menu.assignments')}</span>
      </button>

      {isSuperAdmin ? (
        <button
          id="btn-student-mobile-platform-admin"
          type="button"
          onClick={() => handleSelect('platform-admin')}
          className={`flex-1 flex flex-col items-center py-1.5 px-1 rounded-xl text-[10px] transition-all cursor-pointer ${
            active === 'platform-admin'
              ? 'text-emerald-700 font-bold bg-emerald-50 scale-105'
              : 'text-emerald-700 font-semibold hover:bg-emerald-50/70 active:scale-95'
          }`}
        >
          <ShieldCheck className="w-5 h-5 mb-0.5 text-emerald-600" />
          <span>{language === 'hi' ? 'एडमिन' : 'Admin'}</span>
        </button>
      ) : (
        <button
          id="btn-student-mobile-tests"
          type="button"
          onClick={() => handleSelect('tests')}
          className={`flex-1 flex flex-col items-center py-1.5 px-1 rounded-xl text-[10px] transition-all cursor-pointer ${
            active === 'tests'
              ? 'text-emerald-600 font-bold bg-emerald-50/70 scale-105'
              : 'text-slate-500 hover:text-slate-900 active:scale-95'
          }`}
        >
          <HelpCircle className="w-5 h-5 mb-0.5" />
          <span>{t('menu.tests')}</span>
        </button>
      )}

      <button
        id="btn-student-mobile-all-tools"
        type="button"
        onClick={handleOpenMenu}
        className="flex-1 flex flex-col items-center py-1.5 px-1 rounded-xl text-[10px] font-medium text-slate-600 hover:text-emerald-600 active:scale-95 transition-all cursor-pointer"
      >
        <Menu className="w-5 h-5 mb-0.5 text-emerald-500" />
        <span className="font-semibold text-slate-800">{language === 'hi' ? 'मेनू' : 'All Tools'}</span>
      </button>
    </nav>
  );
};
