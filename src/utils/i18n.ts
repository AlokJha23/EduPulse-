export type AppLanguage = 'en' | 'hi';
export type AppTheme = 'light' | 'dark';

export const TRANSLATIONS: Record<string, { en: string; hi: string }> = {
  // Common / Header / Actions
  'app.name': { en: 'Academiq', hi: 'एकेडमिक (Academiq)' },
  'app.subtitle': { en: 'Education Suite', hi: 'एजुकेशन सूट' },
  'nav.searchPlaceholder': {
    en: 'Search students, notes, tests, or notices...',
    hi: 'छात्र, नोट्स, टेस्ट या सूचना खोजें...',
  },
  'nav.switchToTeacher': { en: 'Teacher View', hi: 'शिक्षक व्यू' },
  'nav.switchToAdmin': { en: 'Control Center', hi: 'एडमिन कंट्रोल' },
  'nav.signOut': { en: 'Sign Out', hi: 'साइन आउट' },
  'nav.accountSettings': { en: 'Account Settings', hi: 'अकाउंट सेटिंग्स' },
  'nav.darkMode': { en: 'Dark Mode', hi: 'डार्क मोड' },
  'nav.lightMode': { en: 'Light Mode', hi: 'लाइट मोड' },
  'nav.languageLabel': { en: 'Language', hi: 'भाषा' },
  'nav.installApp': { en: 'Install App', hi: 'ऐप इंस्टॉल करें' },
  'nav.installed': { en: 'App Installed', hi: 'ऐप इंस्टॉल है' },
  'nav.quickTour': { en: '4-Step Quick Tour', hi: '4-स्टेप क्विक टूर' },
  'nav.sendFeedback': { en: 'Send Feedback / Bug', hi: 'फीडबैक / बग रिपोर्ट' },
  'nav.privacyTermsHelp': { en: 'Privacy, Terms & Help', hi: 'प्राइवेसी, शर्तें और सहायता' },

  // Navigation Items (Sidebar & Mobile Nav)
  'menu.overview': { en: 'Overview', hi: 'ओवरव्यू' },
  'menu.students': { en: 'Students', hi: 'छात्र सूची' },
  'menu.classes': { en: 'Classes & Batches', hi: 'कक्षा और बैच' },
  'menu.promotion': { en: 'Year Promotion', hi: 'साल प्रमोशन' },
  'menu.attendance': { en: 'Attendance', hi: 'दैनिक उपस्थिति' },
  'menu.materials': { en: 'Study Notes', hi: 'स्टडी नोट्स' },
  'menu.doubts': { en: 'Doubt Resolution', hi: 'डाउट समाधान' },
  'menu.community': { en: 'Class Community', hi: 'क्लास कम्युनिटी' },
  'menu.gallery': { en: 'Photo Gallery', hi: 'फोटो गैलरी' },
  'menu.leaderboard': { en: 'Streaks & Badges', hi: 'स्ट्रीक और बैज' },
  'menu.classmates': { en: 'Class Members', hi: 'क्लास के छात्र' },
  'menu.assignments': { en: 'Assignments', hi: 'असाइनमेंट' },
  'menu.tests': { en: 'Mock Tests', hi: 'मॉक टेस्ट' },
  'menu.marks': { en: 'Marks & Results', hi: 'अंक और रिजल्ट' },
  'menu.studyPlanner': { en: 'Study Planner', hi: 'स्टडी प्लानर' },
  'menu.announcements': { en: 'Notices', hi: 'सूचनाएं' },
  'menu.leavePtm': { en: 'Leave & PTM', hi: 'छुट्टी और पीटीएम' },
  'menu.parentReports': { en: 'Parent Reports', hi: 'पैरेंट रिपोर्ट' },
  'menu.reports': { en: 'Reports', hi: 'रिपोर्ट और कार्ड' },
  'menu.schoolProfile': { en: 'School Profile', hi: 'स्कूल प्रोफाइल' },
  'menu.academy': { en: 'Faculty Hub', hi: 'फैकल्टी हब' },
  'menu.profile': { en: 'My Profile', hi: 'मेरी प्रोफाइल' },
  'menu.admin': { en: 'Admin Control Center', hi: 'एडमिन कंट्रोल सेंटर' },

  // Teacher & Student Dashboard Overview
  'dash.teacherBadge': { en: 'Faculty Control Hub', hi: 'शिक्षक नियंत्रण केंद्र' },
  'dash.studentBadge': { en: 'Student Learning Portal', hi: 'छात्र शिक्षण पोर्टल' },
  'dash.welcomeBack': { en: 'Welcome back', hi: 'वापसी पर स्वागत है' },
  'dash.teacherSummary': {
    en: 'Manage daily attendance, study notes, CBT exams, and student growth from one dashboard.',
    hi: 'एक ही डैशबोर्ड से दैनिक उपस्थिति, स्टडी नोट्स, ऑनलाइन टेस्ट और छात्रों की प्रगति प्रबंधित करें।',
  },
  'dash.studentSummary': {
    en: 'Track your daily attendance, study planner, mock tests, streaks, and report cards.',
    hi: 'अपनी दैनिक उपस्थिति, स्टडी प्लानर, मॉक टेस्ट, स्ट्रीक्स और रिपोर्ट कार्ड यहाँ देखें।',
  },
  'dash.totalStudents': { en: 'Total Students', hi: 'कुल छात्र' },
  'dash.attendanceToday': { en: "Today's Attendance", hi: 'आज की उपस्थिति' },
  'dash.studyMaterials': { en: 'Study Materials', hi: 'स्टडी मटेरियल' },
  'dash.activeTests': { en: 'Online Tests', hi: 'ऑनलाइन टेस्ट' },
  'dash.pendingTasks': { en: 'Pending Homework', hi: 'बकाया होमवर्क' },
  'dash.overallScore': { en: 'Average Score', hi: 'औसत अंक' },
  'dash.quickActions': { en: 'Quick Actions', hi: 'त्वरित कार्य' },
  'dash.takeAttendance': { en: 'Mark Attendance', hi: 'उपस्थिति लगाएं' },
  'dash.uploadNotes': { en: 'Share Study Note', hi: 'नोट्स अपलोड करें' },
  'dash.createTest': { en: 'Create Mock Test', hi: 'नया टेस्ट बनाएं' },
  'dash.openPlanner': { en: 'Open Study Planner', hi: 'स्टडी प्लानर खोलें' },

  // Account Security & Activity History
  'sec.title': { en: 'Account Security & Device Activity', hi: 'अकाउंट सुरक्षा और डिवाइस इतिहास' },
  'sec.subtitle': {
    en: 'Monitor when and where your account was accessed, and sign out from other devices.',
    hi: 'देखें कि आपका अकाउंट कब और किस डिवाइस पर लॉग इन हुआ, और सभी डिवाइस से साइन आउट करें।',
  },
  'sec.lastLogin': { en: 'Last Login Time', hi: 'अंतिम लॉगिन समय' },
  'sec.currentSession': { en: 'Current Session', hi: 'वर्तमान सेशन' },
  'sec.active': { en: 'Active', hi: 'सक्रिय' },
  'sec.signedOut': { en: 'Signed Out', hi: 'साइन आउट' },
  'sec.logoutAll': { en: 'Logout All Devices', hi: 'सभी डिवाइस से लॉगआउट करें' },
  'sec.logoutAllConfirmTitle': {
    en: 'Sign out from every device?',
    hi: 'क्या सभी डिवाइस से साइन आउट करें?',
  },
  'sec.logoutAllConfirmDesc': {
    en: 'This immediately invalidates active sessions on all phones, tablets, and browsers. You will need to sign in again.',
    hi: 'इससे सभी फ़ोन, टैबलेट और ब्राउज़र पर सक्रिय लॉगिन सेशन तुरंत समाप्त हो जाएंगे। आपको दोबारा साइन इन करना होगा।',
  },
  'sec.confirmSignOutAll': { en: 'Yes, Logout All Devices', hi: 'हाँ, सभी से लॉगआउट करें' },
  'sec.cancel': { en: 'Cancel', hi: 'रद्द करें' },
  'sec.noHistory': {
    en: 'No previous login records found yet. New sign-ins appear here automatically.',
    hi: 'अभी तक कोई पिछला लॉगिन रिकॉर्ड नहीं मिला। नए साइन-इन यहाँ अपने आप दिखेंगे।',
  },

  // Preferences Card
  'pref.title': { en: 'App Preferences & Experience', hi: 'ऐप पसंद और सेटिंग्स' },
  'pref.subtitle': {
    en: 'Customize Dark Mode for night study, switch between English & Hindi, install the app, or send feedback.',
    hi: 'रात में पढ़ाई के लिए डार्क मोड चुनें, हिंदी/अंग्रेजी भाषा बदलें, ऐप इंस्टॉल करें या सुझाव भेजें।',
  },

  // Legal & Help Modal
  'legal.privacy': { en: 'Privacy Policy', hi: 'प्राइवेसी पॉलिसी' },
  'legal.terms': { en: 'Terms of Service', hi: 'सेवा की शर्तें' },
  'legal.help': { en: 'Help & FAQ', hi: 'सहायता और प्रश्न' },

  // Feedback Modal
  'fb.title': { en: 'Send Feedback or Report a Bug', hi: 'सुझाव भेजें या समस्या रिपोर्ट करें' },
  'fb.subtitle': {
    en: 'Your message helps improve Academiq for teachers, students, and schools.',
    hi: 'आपका सुझाव शिक्षकों, छात्रों और स्कूलों के लिए ऐप को बेहतर बनाने में मदद करता है।',
  },
  'fb.category': { en: 'Feedback Type', hi: 'श्रेणी चुनें' },
  'fb.bug': { en: 'Report a Bug', hi: 'बग / त्रुटि रिपोर्ट' },
  'fb.feature': { en: 'Feature Request', hi: 'नया फीचर सुझाव' },
  'fb.uiTheme': { en: 'Design / Dark Mode', hi: 'डिज़ाइन / डार्क मोड' },
  'fb.general': { en: 'General Feedback', hi: 'सामान्य सुझाव' },
  'fb.rating': { en: 'Overall Experience', hi: 'आपका अनुभव' },
  'fb.subject': { en: 'Subject / Short Title', hi: 'विषय / संक्षिप्त शीर्षक' },
  'fb.message': { en: 'Details', hi: 'विस्तार से लिखें' },
  'fb.submit': { en: 'Submit Feedback', hi: 'फीडबैक भेजें' },

  // Onboarding Tour
  'tour.badge': { en: '4-Step Quick Guide', hi: '4-स्टेप त्वरित गाइड' },
  'tour.skip': { en: 'Skip Tour', hi: 'छोड़ें' },
  'tour.back': { en: 'Previous', hi: 'पिछला' },
  'tour.next': { en: 'Next Step', hi: 'अगला कदम' },
  'tour.finish': { en: 'Start Using Academiq', hi: 'शुरू करें' },

  // Footer
  'footer.privacy': { en: 'Privacy Policy', hi: 'प्राइवेसी पॉलिसी' },
  'footer.terms': { en: 'Terms', hi: 'शर्तें' },
  'footer.helpFaq': { en: 'Help & FAQ', hi: 'सहायता' },
  'footer.feedback': { en: 'Send Feedback', hi: 'फीडबैक भेजें' },
  'footer.tour': { en: 'Quick Tour', hi: 'क्विक टूर' },
};

export function translate(lang: AppLanguage, key: string, fallback?: string): string {
  const entry = TRANSLATIONS[key];
  if (!entry) return fallback ?? key;
  return entry[lang] || entry.en || fallback || key;
}
