import React, { useEffect, useState } from 'react';
import {
  Compass,
  CalendarCheck,
  Award,
  Moon,
  ShieldCheck,
  GraduationCap,
  Timer,
  BookOpen,
  X,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react';
import { usePreferences } from '../../context/PreferencesContext';

interface OnboardingTourModalProps {
  open: boolean;
  role: 'TEACHER' | 'STUDENT' | 'ADMIN';
  onClose: () => void;
}

interface TourStep {
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
  titleEn: string;
  titleHi: string;
  descEn: string;
  descHi: string;
  tipEn: string;
  tipHi: string;
}

const TEACHER_STEPS: TourStep[] = [
  {
    icon: CalendarCheck,
    accent: 'from-indigo-700 to-indigo-900',
    titleEn: '1. Classes, Attendance & Notes',
    titleHi: '1. कक्षाएं, उपस्थिति और नोट्स',
    descEn: 'Manage class-wise student rosters, mark daily attendance in one tap, and share study notes, PDFs, or audio lectures cleanly.',
    descHi: 'कक्षा के अनुसार छात्रों को जोड़ें, एक क्लिक में दैनिक उपस्थिति लगाएं और पीडीएफ व ऑडियो स्टडी नोट्स साझा करें।',
    tipEn: 'Works both online and offline seamlessly.',
    tipHi: 'यह ऑनलाइन और ऑफ़लाइन दोनों मोड में काम करता है।',
  },
  {
    icon: Award,
    accent: 'from-amber-600 to-rose-800',
    titleEn: '2. Streaks, Badges & Year Promotion',
    titleHi: '2. स्ट्रीक, बैज और वार्षिक प्रमोशन',
    descEn: 'Reward class toppers with verified badges and promote entire classes to the next academic year while archiving marks safely.',
    descHi: 'क्लास टॉपर छात्रों को बैज दें और साल के अंत में पूरी क्लास को अगली कक्षा में प्रमोट करें (पुराने अंक आर्काइव में सुरक्षित रहेंगे)।',
    tipEn: 'Students also get a visual class member directory.',
    tipHi: 'प्रत्येक क्लास के छात्रों को अपनी क्लास के सदस्यों की सूची दिखती है।',
  },
  {
    icon: Moon,
    accent: 'from-slate-800 to-indigo-950',
    titleEn: '3. Dark Mode, Hindi/English & Install App',
    titleHi: '3. डार्क मोड, हिंदी/अंग्रेजी और ऐप इंस्टॉल',
    descEn: 'Switch between Light & Dark Mode anytime, flip the entire UI between English and Hindi in one click, or install Academiq on your device.',
    descHi: 'आँखों की सुरक्षा के लिए डार्क मोड चुनें, एक क्लिक में हिंदी/अंग्रेजी बदलें और सीधे अपने फ़ोन या लैपटॉप पर ऐप इंस्टॉल करें।',
    tipEn: 'Use the top navigation icons anytime.',
    tipHi: 'ऊपर दिए गए नेविगेशन बटन से कभी भी बदलें।',
  },
  {
    icon: ShieldCheck,
    accent: 'from-emerald-700 to-emerald-950',
    titleEn: '4. Account Security & Help Center',
    titleHi: '4. अकाउंट सुरक्षा और सहायता केंद्र',
    descEn: 'Review your Last Login Time & Device History in Profile Settings, sign out from all devices in one click, or send feedback anytime.',
    descHi: 'प्रोफाइल सेटिंग्स में अंतिम लॉगिन समय व डिवाइस इतिहास देखें, एक क्लिक में सभी डिवाइस से लॉगआउट करें या सुझाव भेजें।',
    tipEn: 'Your school workspace is ready to go!',
    tipHi: 'आपका स्कूल पोर्टल अब पूरी तरह तैयार है!',
  },
];

const STUDENT_STEPS: TourStep[] = [
  {
    icon: BookOpen,
    accent: 'from-emerald-700 to-emerald-950',
    titleEn: '1. Daily Notes, Homework & CBT Tests',
    titleHi: '1. स्टडी नोट्स, होमवर्क और मॉक टेस्ट',
    descEn: 'Access your class notes, submit assignments on time, take timed online tests with instant results, and download report cards.',
    descHi: 'अपनी कक्षा के नोट्स पढ़ें, समय पर होमवर्क जमा करें, टाइमर वाले ऑनलाइन टेस्ट दें और रिपोर्ट कार्ड डाउनलोड करें।',
    tipEn: 'Everything is organized by your class and subject.',
    tipHi: 'सब कुछ आपकी कक्षा और विषय के अनुसार व्यवस्थित है।',
  },
  {
    icon: Timer,
    accent: 'from-indigo-700 to-indigo-950',
    titleEn: '2. Study Planner, Focus Timer & Badges',
    titleHi: '2. स्टडी प्लानर, फोकस टाइमर और बैज',
    descEn: 'Plan exam prep with your daily checklist + 25-min Pomodoro Focus Timer, build streaks, and track Class & School Badges.',
    descHi: 'परीक्षा की तारीख के अनुसार दैनिक प्लानर और 25-मिनट फोकस टाइमर से पढ़ाई करें तथा स्ट्रीक्स व बैज जीतें।',
    tipEn: 'Check Class Members to see your classmates.',
    tipHi: 'क्लास के छात्र सेक्शन में अपने सहपाठियों को देखें।',
  },
  {
    icon: Moon,
    accent: 'from-slate-800 to-indigo-950',
    titleEn: '3. Night Study Dark Mode, Hindi & Install',
    titleHi: '3. डार्क मोड, हिंदी और ऐप इंस्टॉल',
    descEn: 'Turn on Dark Mode for comfortable late-night study, switch UI language between English & Hindi, and install Academiq to your home screen.',
    descHi: 'रात में पढ़ने के लिए डार्क मोड चालू करें, हिंदी/अंग्रेजी भाषा चुनें और होम स्क्रीन पर ऐप इंस्टॉल करें।',
    tipEn: 'Available in the top header and My Profile.',
    tipHi: 'ऊपर हेडर और मेरी प्रोफाइल में उपलब्ध है।',
  },
  {
    icon: ShieldCheck,
    accent: 'from-amber-600 to-rose-800',
    titleEn: '4. Device Security & Smart Assistant',
    titleHi: '4. डिवाइस सुरक्षा और स्मार्ट चैटबॉट',
    descEn: 'Monitor your last login device inside My Profile, click "Logout All Devices" if needed, or ask our assistant anytime.',
    descHi: 'मेरी प्रोफाइल में अपना लॉगिन डिवाइस इतिहास देखें, जरूरत पड़ने पर सभी डिवाइस से लॉगआउट करें या सहायता चैटबॉट से पूछें।',
    tipEn: 'Happy learning on Academiq!',
    tipHi: 'आपकी पढ़ाई के लिए शुभकामनाएं!',
  },
];

const ADMIN_STEPS: TourStep[] = [
  {
    icon: ShieldCheck,
    accent: 'from-indigo-800 to-slate-950',
    titleEn: '1. Platform Schools & Feature Control',
    titleHi: '1. स्कूल प्रबंधन और फीचर नियंत्रण',
    descEn: 'Inspect every registered school, toggle module permissions, preview dashboards live, and check School Health & Inactive alerts.',
    descHi: 'सभी पंजीकृत स्कूलों की जाँच करें, मॉड्यूल एक्सेस नियंत्रित करें और स्कूल हेल्थ व निष्क्रियता अलर्ट देखें।',
    tipEn: 'Switch between Control Center and Teacher View anytime.',
    tipHi: 'कभी भी कंट्रोल सेंटर और शिक्षक व्यू में स्विच करें।',
  },
  {
    icon: GraduationCap,
    accent: 'from-emerald-700 to-emerald-950',
    titleEn: '2. Security Oversight & Force Logout',
    titleHi: '2. सभी यूज़र्स का लॉगिन और सुरक्षा इतिहास',
    descEn: 'View Last Login Time, IP & Device History across all users in real time and revoke compromised sessions in one click.',
    descHi: 'सभी शिक्षकों और छात्रों का अंतिम लॉगिन समय, डिवाइस और आईपी इतिहास देखें और किसी भी सेशन को तुरंत लॉगआउट करें।',
    tipEn: 'Check the Security & Activity tab inside Control Center.',
    tipHi: 'कंट्रोल सेंटर के Security & Activity टैब में उपलब्ध है।',
  },
  {
    icon: Moon,
    accent: 'from-slate-800 to-indigo-950',
    titleEn: '3. Bilingual UI, Dark Mode & Vault Backups',
    titleHi: '3. हिंदी/अंग्रेजी, डार्क मोड और बैकअप वॉल्ट',
    descEn: 'Toggle Dark Mode and Hindi/English UI globally, export encrypted .academiq backups, and install the console as a desktop/mobile PWA.',
    descHi: 'पूरा डैशबोर्ड डार्क मोड और हिंदी में बदलें, एन्क्रिप्टेड बैकअप लें और डेस्कटॉप/मोबाइल ऐप इंस्टॉल करें।',
    tipEn: 'Everything stays synchronized across online & offline modes.',
    tipHi: 'ऑनलाइन व ऑफ़लाइन दोनों मोड में सुरक्षित।',
  },
  {
    icon: Compass,
    accent: 'from-amber-600 to-rose-800',
    titleEn: '4. User Feedback & Bug Reports Inbox',
    titleHi: '4. यूज़र फीडबैक और बग रिपोर्ट इनबॉक्स',
    descEn: 'Review star ratings, bug reports, and feature requests sent by teachers and students, and mark them reviewed or resolved with notes.',
    descHi: 'शिक्षकों और छात्रों द्वारा भेजे गए बग रिपोर्ट व सुझाव देखें और उन पर स्टेटस व एडमिन नोट अपडेट करें।',
    tipEn: 'All set to lead the platform!',
    tipHi: 'कंट्रोल सेंटर संचालन के लिए तैयार है!',
  },
];

export const OnboardingTourModal: React.FC<OnboardingTourModalProps> = ({
  open,
  role,
  onClose,
}) => {
  const { language, t } = usePreferences();
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (open) setStepIdx(0);
  }, [open, role]);

  if (!open) return null;

  const steps = role === 'ADMIN' ? ADMIN_STEPS : role === 'TEACHER' ? TEACHER_STEPS : STUDENT_STEPS;
  const current = steps[stepIdx] || steps[0];
  const Icon = current.icon;
  const isLast = stepIdx === steps.length - 1;

  return (
    <div
      className="fixed inset-0 z-[72] flex items-center justify-center bg-slate-950/65 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md glass-modal rounded-3xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Step Hero Header */}
        <div className={`bg-gradient-to-br ${current.accent} p-6 text-white relative`}>
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            aria-label="Skip quick tour"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 border border-white/25 text-[11px] font-bold mb-4">
            <Compass className="w-3.5 h-3.5 text-amber-300" />
            <span>
              {t('tour.badge')} · {stepIdx + 1}/{steps.length}
            </span>
          </div>

          <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center mb-3">
            <Icon className="w-6 h-6 text-white" />
          </div>

          <h3 className="text-lg font-extrabold tracking-tight">
            {language === 'hi' ? current.titleHi : current.titleEn}
          </h3>
        </div>

        {/* Step Content */}
        <div className="p-6 space-y-5">
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            {language === 'hi' ? current.descHi : current.descEn}
          </p>

          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{language === 'hi' ? current.tipHi : current.tipEn}</span>
          </div>

          {/* Progress Dots */}
          <div className="flex items-center justify-center gap-1.5">
            {steps.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setStepIdx(idx)}
                aria-label={`Step ${idx + 1}`}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === stepIdx ? 'w-7 bg-indigo-700' : 'w-2 bg-slate-300'
                }`}
              />
            ))}
          </div>

          {/* Controls */}
          <div className="flex items-center justify-between gap-2 pt-1">
            {stepIdx === 0 ? (
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                {t('tour.skip')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{t('tour.back')}</span>
              </button>
            )}

            {isLast ? (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-sm cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{t('tour.finish')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStepIdx((s) => Math.min(steps.length - 1, s + 1))}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold shadow-sm cursor-pointer"
              >
                <span>{t('tour.next')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
