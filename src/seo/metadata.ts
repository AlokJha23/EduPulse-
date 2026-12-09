export interface RouteSeoMetadata {
  path: string;
  title: string;
  description: string; // 120–160 chars optimal for Google Search
  ogDescription: string; // <= 125 chars optimal for WhatsApp/X/Discord mobile previews
  keywords: string;
  imagePath: string;
  imageAlt: string;
  robots?: string;
  ogType?: 'website' | 'article';
  defaultRole?: 'TEACHER' | 'STUDENT';
  defaultView?: string;
  eyebrow?: string;
  isNotFound?: boolean;
}

export const DEFAULT_SITE_NAME = 'Academiq';
export const DEFAULT_LOCALE = 'en_IN';
export const DEFAULT_THEME_COLOR = '#8e3862';
export const DEFAULT_PUBLIC_APP_URL =
  'https://ais-pre-ttisyaukc7ozkiwa2gtkra-40782943949.asia-southeast1.run.app';

export const SEO_ROUTES: RouteSeoMetadata[] = [
  {
    path: '/',
    title: 'Academiq – School, Teacher & Student Learning Suite',
    description:
      'All-in-one school, teacher, and student platform for classes, daily attendance, study notes, CBT mock tests, marks, and offline-ready learning.',
    ogDescription:
      'Manage classes, attendance, study notes, CBT mock tests, and peer learning in one workspace.',
    keywords:
      'Academiq, school management system, teacher student portal, CBT mock test platform, attendance tracker, study notes library, student learning suite',
    imagePath: '/social-preview.jpg',
    imageAlt: 'Academiq – School, Teacher and Student Learning Suite',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    ogType: 'website',
    eyebrow: 'Academic Suite',
  },
  {
    path: '/teachers',
    title: 'Academiq for Teachers & Schools – Classroom Portal',
    description:
      'Manage student rosters, daily attendance, homework assignments, CBT tests, mark sheets, announcements, and school branding effortlessly.',
    ogDescription:
      'Faculty workspace for attendance, CBT test creation, homework, marksheets, and school reports.',
    keywords:
      'teacher portal, school ERP, attendance management, marksheet generator, faculty workspace, Academiq teachers',
    imagePath: '/social-teachers.jpg',
    imageAlt: 'Academiq for Teachers and Schools – Classroom Management Portal',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    ogType: 'website',
    defaultRole: 'TEACHER',
    eyebrow: 'Faculty Portal',
  },
  {
    path: '/students',
    title: 'Academiq Student Portal – Notes, Tests & Progress',
    description:
      'Access class study notes, submit assignments, attempt timed CBT mock tests, view attendance, check marks, and collaborate with classmates.',
    ogDescription:
      'Student portal for study notes, timed mock tests, attendance tracking, marks, and peer help.',
    keywords:
      'student portal, study notes download, online mock tests, attendance report, student dashboard, Academiq students',
    imagePath: '/social-students.jpg',
    imageAlt: 'Academiq Student Portal – Notes, CBT Mock Tests and Progress',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    ogType: 'website',
    defaultRole: 'STUDENT',
    eyebrow: 'Student Portal',
  },
  {
    path: '/tests',
    title: 'Academiq CBT Mock Tests – Timed Exams & Scorecards',
    description:
      'Attempt computer-based mock tests with live countdown timers, question palettes, instant scorecards, and detailed performance breakdowns.',
    ogDescription:
      'Timed computer-based mock tests with instant scorecards, accuracy analytics, and rank reports.',
    keywords:
      'CBT mock tests, online exam simulator, timed practice tests, instant scorecard, competitive exam practice, Academiq',
    imagePath: '/social-tests.jpg',
    imageAlt: 'Academiq CBT Mock Tests – Timed Exams and Instant Scorecards',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    ogType: 'website',
    defaultRole: 'STUDENT',
    defaultView: 'tests',
    eyebrow: 'CBT Mock Tests',
  },
  {
    path: '/notes',
    title: 'Academiq Notes & Doubts – Offline Study Library',
    description:
      'Access teacher-curated PDFs, lecture notes, annotated diagrams, and ask subject doubts with fast offline access for students and faculty.',
    ogDescription:
      'Curated PDF study notes, class resources, and teacher-verified doubt resolution for students.',
    keywords:
      'study notes library, class PDFs, offline learning notes, student doubt resolution, Academiq library',
    imagePath: '/social-notes.jpg',
    imageAlt: 'Academiq Study Notes Library and Academic Doubt Resolution',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    ogType: 'website',
    defaultRole: 'STUDENT',
    defaultView: 'notes',
    eyebrow: 'Notes Library',
  },
  {
    path: '/community',
    title: 'Academiq Community Hub – Class Peer Study & Notes',
    description:
      'Class-specific peer learning rooms where students share notes, PDFs, and study tips under full teacher and administrator visibility.',
    ogDescription:
      'Class-isolated peer community for notes, PDFs, and academic Q&A with faculty oversight.',
    keywords:
      'student study community, class group chat, peer notes sharing, moderated student forum, Academiq community',
    imagePath: '/social-community.jpg',
    imageAlt: 'Academiq Class Community Hub for Peer Study and Notes',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    ogType: 'website',
    defaultRole: 'STUDENT',
    defaultView: 'community',
    eyebrow: 'Class Community',
  },
  {
    path: '/gallery',
    title: 'Academiq School Gallery – Class Events & Moments',
    description:
      'Browse class-specific school event albums, science exhibitions, sports days, and classroom moments curated by authorized teachers.',
    ogDescription:
      'Class-organized school photo gallery and event memories curated by authorized faculty.',
    keywords:
      'school photo gallery, class photo albums, school events pictures, annual day photos, Academiq gallery',
    imagePath: '/social-preview.jpg',
    imageAlt: 'Academiq School and Class Photo Gallery',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    ogType: 'website',
    defaultRole: 'STUDENT',
    defaultView: 'gallery',
    eyebrow: 'School Gallery',
  },
];

export const NOT_FOUND_ROUTE_META: RouteSeoMetadata = {
  path: '/404',
  title: '404 – Page Not Found | Academiq',
  description:
    'The requested Academiq page could not be found. Return to the main learning portal for teachers, students, classes, and mock tests.',
  ogDescription:
    'Page not found on Academiq. Return to your school, teacher, and student learning workspace.',
  keywords: 'Academiq, 404, page not found',
  imagePath: '/social-preview.jpg',
  imageAlt: 'Academiq – School, Teacher and Student Learning Suite',
  robots: 'noindex, follow',
  ogType: 'website',
  isNotFound: true,
};

export function normalizeSeoPath(pathname: string): string {
  const withoutQuery = (pathname || '/').split('?')[0].split('#')[0];
  const trimmed = withoutQuery.replace(/\/+$/, '');
  if (!trimmed || trimmed === '/index.html') return '/';
  return trimmed.toLowerCase();
}

export function isKnownSeoRoute(pathname: string): boolean {
  const normalized = normalizeSeoPath(pathname);
  return SEO_ROUTES.some((route) => route.path === normalized);
}

export function getRouteSeoMetadata(pathname: string): RouteSeoMetadata {
  const normalized = normalizeSeoPath(pathname);
  const matched = SEO_ROUTES.find((route) => route.path === normalized);
  return matched || NOT_FOUND_ROUTE_META;
}

export function resolvePublicOrigin(candidateOrigin?: string): string {
  const envUrl =
    (typeof process !== 'undefined' && process.env && (process.env.APP_URL || process.env.VITE_APP_URL)) ||
    '';

  const normalizeOrigin = (rawOrigin: string): { origin: string; isLocal: boolean } | null => {
    const clean = rawOrigin.trim().replace(/\/+$/, '');
    if (!clean) return null;
    try {
      const parsed = new URL(clean.startsWith('http') ? clean : `https://${clean}`);
      const host = parsed.hostname.toLowerCase();
      const isLocal =
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '0.0.0.0' ||
        host.endsWith('.local');
      if (!isLocal && parsed.protocol === 'http:') {
        parsed.protocol = 'https:';
      }
      return { origin: `${parsed.protocol}//${parsed.host}`, isLocal };
    } catch {
      return null;
    }
  };

  const parsedCandidate = candidateOrigin ? normalizeOrigin(candidateOrigin) : null;
  if (parsedCandidate && !parsedCandidate.isLocal) {
    return parsedCandidate.origin;
  }

  const parsedEnv = envUrl ? normalizeOrigin(envUrl) : null;
  if (parsedCandidate && parsedCandidate.isLocal) {
    return parsedCandidate.origin;
  }

  return parsedEnv?.origin || DEFAULT_PUBLIC_APP_URL;
}
