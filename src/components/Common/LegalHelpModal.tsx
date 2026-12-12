import React, { useEffect, useState } from 'react';
import {
  Shield,
  FileText,
  HelpCircle,
  X,
  ChevronDown,
  ChevronUp,
  Compass,
  MessageSquarePlus,
  Lock,
  Database,
  Smartphone,
} from 'lucide-react';
import { usePreferences } from '../../context/PreferencesContext';

export type LegalHelpTab = 'privacy' | 'terms' | 'help';

interface LegalHelpModalProps {
  open: boolean;
  initialTab?: LegalHelpTab;
  onClose: () => void;
  onStartTour?: () => void;
  onOpenFeedback?: () => void;
}

const FAQ_ITEMS = [
  {
    qEn: 'Does Academiq work offline or when unpublished?',
    qHi: 'क्या Academiq बिना इंटरनेट या ऐप अनपब्लिश होने पर भी चलता है?',
    aEn: 'Yes. Attendance, marks, study planner, badges, community posts, and offline storage automatically sync in IndexedDB & localStorage so teachers and students can continue working seamlessly offline.',
    aHi: 'हाँ। उपस्थिति, मार्क्स, स्टडी प्लानर, बैज, क्लास कम्युनिटी और नोट्स IndexedDB व लोकल स्टोरेज में सुरक्षित रहते हैं, जिससे ऐप बिना API या ऑफ़लाइन होने पर भी काम करता है।',
  },
  {
    qEn: 'How do I log out if I signed in on another phone or computer?',
    qHi: 'अगर किसी दूसरे फ़ोन या कंप्यूटर पर लॉगिन रह गया है तो लॉगआउट कैसे करें?',
    aEn: 'Open Profile Settings -> Account Security & Device Activity and click "Logout All Devices". Every active session on all browsers and phones will immediately revoke.',
    aHi: 'प्रोफाइल सेटिंग्स -> अकाउंट सुरक्षा और डिवाइस इतिहास में जाकर "सभी डिवाइस से लॉगआउट करें" बटन दबाएं। इससे अन्य सभी डिवाइस के सेशन तुरंत बंद हो जाएंगे।',
  },
  {
    qEn: 'How do I install Academiq on Android, iPhone, or Laptop?',
    qHi: 'Android, iPhone या लैपटॉप पर Academiq ऐप कैसे इंस्टॉल करें?',
    aEn: 'Tap "Install App" in the top bar or open Profile Settings -> Install App. On Android, use 1-click install or Chrome ⋮ -> "Install app". On iPhone/iPad Safari, tap Share (□↑) -> "Add to Home Screen".',
    aHi: 'ऊपर "ऐप इंस्टॉल करें" दबाएं या प्रोफाइल सेटिंग्स में Android और iPhone के अलग-अलग सेक्शन देखें। Android में 1-क्लिक या Chrome ⋮ -> "Install app" चुनें, और iPhone Safari में Share -> "Add to Home Screen" चुनें।',
  },
  {
    qEn: 'How can teachers award class badges or promote students to the next class?',
    qHi: 'शिक्षक क्लास बैज कैसे दें या साल के अंत में छात्रों को अगली क्लास में कैसे प्रमोट करें?',
    aEn: 'Teachers can open "Streaks & Badges" to assign weekly/monthly class toppers, and use "Year Promotion" at session end to promote classes while archiving marks & attendance safely.',
    aHi: 'शिक्षक "स्ट्रीक और बैज" सेक्शन से क्लास टॉपर बैज चुन सकते हैं और साल के अंत में "साल प्रमोशन" से पूरी क्लास प्रमोट कर सकते हैं (पुराने मार्क्स आर्काइव में सुरक्षित रहेंगे)।',
  },
  {
    qEn: 'How do I switch between Dark Mode and Hindi / English?',
    qHi: 'डार्क मोड और हिंदी/अंग्रेजी भाषा कैसे बदलें?',
    aEn: 'Use the Sun/Moon icon and EN/हिं button in the top navigation bar, footer, or Profile Settings anytime.',
    aHi: 'ऊपर नेविगेशन बार, फ़ुटर या प्रोफाइल सेटिंग्स में दिए गए Sun/Moon और EN/हिं बटन से कभी भी थीम व भाषा बदल सकते हैं।',
  },
];

export const LegalHelpModal: React.FC<LegalHelpModalProps> = ({
  open,
  initialTab = 'privacy',
  onClose,
  onStartTour,
  onOpenFeedback,
}) => {
  const { language, t } = usePreferences();
  const [activeTab, setActiveTab] = useState<LegalHelpTab>(initialTab);
  const [openFaq, setOpenFaq] = useState<number>(0);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-slate-950/65 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col glass-modal rounded-3xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-800 to-indigo-950 px-5 py-4 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
              <Shield className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold">{t('nav.privacyTermsHelp')}</h2>
              <p className="text-[11px] text-indigo-200">
                {language === 'hi'
                  ? 'Academiq डेटा सुरक्षा, नियम और उपयोग सहायता केंद्र'
                  : 'Academiq Data Protection, Institutional Terms & Support Center'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 px-5 pt-3.5 pb-2 border-b border-slate-200 shrink-0 overflow-x-auto">
          {[
            { id: 'privacy' as const, label: t('legal.privacy'), icon: Shield },
            { id: 'terms' as const, label: t('legal.terms'), icon: FileText },
            { id: 'help' as const, label: t('legal.help'), icon: HelpCircle },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer shrink-0 ${
                  active
                    ? 'bg-indigo-700 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs text-slate-700 leading-relaxed">
          {activeTab === 'privacy' && (
            <div className="space-y-3.5">
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900">
                <p className="font-bold flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  <span>
                    {language === 'hi'
                      ? 'स्कूल-वार आइसोलेशन और गोपनीयता गारंटी'
                      : 'School-Level Tenant Isolation & Data Privacy'}
                  </span>
                </p>
                <p className="mt-1 text-[11px]">
                  {language === 'hi'
                    ? 'प्रत्येक स्कूल के छात्र, अंक, उपस्थिति और बैज केवल उसी स्कूल के भीतर सुरक्षित रहते हैं।'
                    : 'Each school’s student rosters, attendance logs, test results, and community posts are strictly isolated inside its own campus boundary.'}
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-indigo-600" />
                  <span>
                    {language === 'hi'
                      ? '1. हम कौन-सा डेटा सुरक्षित रखते हैं'
                      : '1. Information Stored & Academic Records'}
                  </span>
                </h4>
                <p>
                  {language === 'hi'
                    ? 'केवल आवश्यक शैक्षणिक विवरण (नाम, रोल नंबर, कक्षा, उपस्थिति, असाइनमेंट, टेस्ट स्कोर और स्टडी प्लानर डेटा) सेव किए जाते हैं। सुरक्षा हेतु आपके लॉगिन समय और डिवाइस/ब्राउज़र का संक्षिप्त विवरण अकाउंट सुरक्षा इतिहास में दिखता है।'
                    : 'Only essential academic records (name, roll number, class, attendance, assignments, test results, and personal study planner tasks) are stored. For account protection, sign-in timestamps and basic device/browser summaries are recorded in your Security Activity log.'}
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-indigo-600" />
                  <span>
                    {language === 'hi'
                      ? '2. लोकल स्टोरेज, IndexedDB और ऑफ़लाइन कैश'
                      : '2. Browser Storage, IndexedDB & Offline Sync'}
                  </span>
                </h4>
                <p>
                  {language === 'hi'
                    ? 'Academiq बिना विज्ञापन ट्रैकर के काम करता है। ऑफ़लाइन विश्वसनीयता, थीम (Dark/Light) और भाषा (EN/हिं) पसंद सहेजने के लिए ब्राउज़र IndexedDB व localStorage का उपयोग किया जाता है।'
                    : 'Academiq uses zero third-party ad trackers. Browser IndexedDB and localStorage are used solely to keep your login session, theme/language preferences, and offline school records synchronized.'}
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-slate-900">
                  {language === 'hi' ? '3. आपका नियंत्रण' : '3. Your Security Controls'}
                </h4>
                <p>
                  {language === 'hi'
                    ? 'आप किसी भी समय प्रोफाइल सेटिंग्स से पासवर्ड बदल सकते हैं या "Logout All Devices" द्वारा सभी सक्रिय सेशन तुरंत समाप्त कर सकते हैं।'
                    : 'You can change your password anytime or use "Logout All Devices" in Profile Settings to immediately revoke every active token across all phones and computers.'}
                </p>
              </div>
            </div>
          )}

          {activeTab === 'terms' && (
            <div className="space-y-3.5">
              <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900">
                <p className="font-bold">
                  {language === 'hi'
                    ? 'संस्थागत उपयोग की शर्तें'
                    : 'Institutional & Academic Use Guidelines'}
                </p>
                <p className="mt-1 text-[11px]">
                  {language === 'hi'
                    ? 'यह पोर्टल केवल पंजीकृत विद्यालयों, शिक्षकों और अधिकृत छात्रों के शैक्षणिक उपयोग के लिए है।'
                    : 'Academiq is designed strictly for educational management, classroom instruction, and authorized faculty/student collaboration.'}
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-slate-900">
                  {language === 'hi' ? '1. अकाउंट सुरक्षा व पासवर्ड जिम्मेदारी' : '1. Account Credentials & Integrity'}
                </h4>
                <p>
                  {language === 'hi'
                    ? 'छात्र अकाउंट शिक्षकों द्वारा जारी किए जाते हैं। कृपया अपना अस्थायी पासवर्ड पहले लॉगिन के बाद बदल लें और अपनी लॉगिन जानकारी किसी अन्य के साथ साझा न करें।'
                    : 'Student accounts are provisioned by authorized school faculty. Users should update temporary passwords immediately and keep login credentials confidential.'}
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-slate-900">
                  {language === 'hi' ? '2. ऑनलाइन टेस्ट व कम्युनिटी आचरण' : '2. Examination & Community Conduct'}
                </h4>
                <p>
                  {language === 'hi'
                    ? 'ऑनलाइन मॉक टेस्ट के दौरान ईमानदारी बनाए रखें और क्लास कम्युनिटी चैट में केवल पढ़ाई से जुड़े सम्मानजनक संदेश व नोट्स साझा करें।'
                    : 'Students must uphold academic honesty during CBT assessments and maintain respectful, study-focused communication inside Class Community discussions.'}
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-slate-900">
                  {language === 'hi' ? '3. वार्षिक प्रमोशन व आर्काइव डेटा' : '3. Academic Records & Year Promotion'}
                </h4>
                <p>
                  {language === 'hi'
                    ? 'साल के अंत में स्कूल एडमिन/प्रिंसिपल द्वारा कक्षा प्रमोशन करने पर पिछले सत्र के अंक व उपस्थिति आर्काइव रिकॉर्ड में सुरक्षित रहते हैं।'
                    : 'When school administrators run Academic Year Promotion, previous session marks, attendance, and badges are archived cleanly for future report verification.'}
                </p>
              </div>
            </div>
          )}

          {activeTab === 'help' && (
            <div className="space-y-3">
              <div className="space-y-2">
                {FAQ_ITEMS.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left font-bold text-slate-900 cursor-pointer"
                      >
                        <span>{language === 'hi' ? item.qHi : item.qEn}</span>
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4 shrink-0 text-indigo-600" />
                        ) : (
                          <ChevronDown className="w-4 h-4 shrink-0 text-slate-400" />
                        )}
                      </button>
                      {isOpen && (
                        <div className="px-3.5 pb-3 pt-1 text-xs text-slate-600 border-t border-slate-200/70">
                          {language === 'hi' ? item.aHi : item.aEn}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {(onStartTour || onOpenFeedback) && (
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {onStartTour && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onStartTour();
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Compass className="w-3.5 h-3.5" />
                      <span>{t('nav.quickTour')}</span>
                    </button>
                  )}
                  {onOpenFeedback && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenFeedback();
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      <span>{t('nav.sendFeedback')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
