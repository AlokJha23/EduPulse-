import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../services/api';
import { ClassmateMember, StudentBadgeAward } from '../../types';
import {
  CalendarCheck,
  CheckCircle2,
  Crown,
  Flame,
  Search,
  Star,
  Target,
  Trophy,
  Users,
} from 'lucide-react';

function MemberAvatar({ name, photo }: { name: string; photo?: string }) {
  const [imgErr, setImgErr] = useState(false);
  const initials = (name || 'S')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  if (photo && !imgErr) {
    return (
      <img
        src={photo}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgErr(true)}
        className="w-14 h-14 rounded-2xl object-cover border border-white/70 shadow-xs shrink-0 bg-white/90"
      />
    );
  }
  return (
    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-900/15 to-rose-900/15 border border-white/60 text-slate-800 font-extrabold text-sm flex items-center justify-center shrink-0">
      {initials || 'ST'}
    </div>
  );
}

function BadgeGlyph({
  icon,
  className = 'w-3.5 h-3.5',
}: {
  icon?: StudentBadgeAward['badge_icon'] | string;
  className?: string;
}) {
  switch (icon) {
    case 'crown':
    case 'class_topper':
      return <Crown className={className} />;
    case 'calendar':
    case 'attendance_90':
      return <CalendarCheck className={className} />;
    case 'check':
    case 'timely_homework':
      return <CheckCircle2 className={className} />;
    case 'target':
    case 'test_accuracy':
      return <Target className={className} />;
    case 'flame':
    case 'daily_streak':
      return <Flame className={className} />;
    case 'trophy':
      return <Trophy className={className} />;
    default:
      return <Star className={className} />;
  }
}

export const ClassMembersDirectory: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [detectedClass, setDetectedClass] = useState('Your Class');
  const [academyName, setAcademyName] = useState('Academiq Campus');
  const [currentStudentId, setCurrentStudentId] = useState('');
  const [members, setMembers] = useState<ClassmateMember[]>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const res = await api.student.getClassmates();
        if (!active) return;
        setDetectedClass(res?.detected_class || 'Your Class');
        setAcademyName(res?.academy_name || 'Academiq Campus');
        setCurrentStudentId(res?.current_student_id || '');
        setMembers(Array.isArray(res?.classmates) ? res.classmates : []);
      } catch (err: any) {
        if (active) setErrorMsg(err?.message || 'Unable to load class members.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.section || '').toLowerCase().includes(q) ||
        (m.batch_name || '').toLowerCase().includes(q)
    );
  }, [members, search]);

  if (loading) {
    return (
      <div className="glass-card rounded-2xl p-8 text-center text-sm text-slate-600">
        Loading your class members...
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      <div className="glass-card rounded-2xl p-5 border border-white/55 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <Users className="w-5 h-5 text-emerald-700" />
            <span>{detectedClass} — All Class Members</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            {academyName} · Strictly {detectedClass} students ({members.length} members)
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search in ${detectedClass}...`}
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/80 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl px-4 py-3 bg-rose-50/90 border border-rose-200 text-rose-900 text-xs font-semibold">
          {errorMsg}
        </div>
      )}

      {filteredMembers.length === 0 ? (
        <div className="glass-card rounded-2xl p-8 text-center text-xs text-slate-500 border border-white/55">
          {search.trim()
            ? `No classmates matching "${search}" in ${detectedClass}.`
            : `No active classmates found in ${detectedClass} yet.`}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMembers.map((member) => {
            const isMe = member.id === currentStudentId;
            const hasBadges = Array.isArray(member.badges) && member.badges.length > 0;
            return (
              <div
                key={member.id}
                className={`glass-card rounded-2xl p-4 border transition-colors ${
                  isMe ? 'border-emerald-400/70 bg-emerald-500/5' : 'border-white/55'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <MemberAvatar name={member.name} photo={member.profile_photo} />
                  <div className="min-w-0 flex-1">
                    <h2 className="text-sm font-extrabold text-slate-900 truncate">
                      {member.name}
                      {isMe ? ' (You)' : ''}
                    </h2>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {member.class_name}
                      {member.section ? ` · Section ${member.section}` : ''}
                      {member.batch_name ? ` · ${member.batch_name}` : ''}
                    </p>
                  </div>
                </div>

                {/* Render earned badges ONLY if the student actually holds any; otherwise nothing */}
                {hasBadges && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200/60 space-y-1">
                    {member.badges.map((badge) => (
                      <div
                        key={badge.id}
                        title={badge.reason}
                        className="flex items-center gap-1.5 text-xs font-semibold text-amber-800"
                      >
                        <BadgeGlyph
                          icon={badge.badge_icon || badge.badge_key}
                          className="w-3.5 h-3.5 shrink-0"
                        />
                        <span className="truncate">{badge.badge_title}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
