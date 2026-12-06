export type SchoolFeatureKey =
  | 'bulk_csv_import'
  | 'id_admit_cards'
  | 'ai_question_bank'
  | 'leave_ptm'
  | 'parent_weekly_report'
  | 'cbt_rank_analytics';

export interface SchoolFeatureCatalogItem {
  key: SchoolFeatureKey;
  label: string;
  shortLabel: string;
  description: string;
  audience: 'Teachers' | 'Students & Parents' | 'Both';
}

export const SCHOOL_FEATURES_CATALOG: SchoolFeatureCatalogItem[] = [
  {
    key: 'bulk_csv_import',
    label: 'Bulk CSV Student Import',
    shortLabel: 'Bulk CSV Import',
    description: 'Import hundreds of students at once via CSV with auto-generated Student IDs & passwords.',
    audience: 'Teachers',
  },
  {
    key: 'id_admit_cards',
    label: 'Printable Student ID & Exam Admit Cards',
    shortLabel: 'ID & Admit Cards',
    description: 'Generate PDF Student ID cards with QR verification and printable Exam Admit Cards.',
    audience: 'Both',
  },
  {
    key: 'ai_question_bank',
    label: 'Question Bank & AI Test Generator',
    shortLabel: 'AI Question Bank',
    description: 'Reusable chapter-wise MCQ Question Bank with AI-powered mock test question generation.',
    audience: 'Teachers',
  },
  {
    key: 'leave_ptm',
    label: 'Student Leave & PTM Management',
    shortLabel: 'Leave & PTM',
    description: 'Students submit leave applications; teachers approve/reject and schedule PTM meetings.',
    audience: 'Both',
  },
  {
    key: 'parent_weekly_report',
    label: 'Parent View & Weekly Progress Report',
    shortLabel: 'Parent Weekly Report',
    description: 'Read-only Parent summary view with attendance %, marks, rank & email/PDF dispatch.',
    audience: 'Students & Parents',
  },
  {
    key: 'cbt_rank_analytics',
    label: 'CBT Test Rank, Leaderboard & Weak-Topic Analysis',
    shortLabel: 'Rank & Weak Topics',
    description: 'Class leaderboard, topper comparison, percentile, and weak-chapter accuracy chart.',
    audience: 'Both',
  },
];

export const ALL_SCHOOL_FEATURE_KEYS: SchoolFeatureKey[] = SCHOOL_FEATURES_CATALOG.map((f) => f.key);

export function normalizeFeatureKeys(input: unknown): SchoolFeatureKey[] {
  if (!Array.isArray(input)) return [];
  const valid = new Set<string>(ALL_SCHOOL_FEATURE_KEYS);
  const unique = new Set<SchoolFeatureKey>();
  for (const item of input) {
    if (typeof item === 'string' && valid.has(item)) {
      unique.add(item as SchoolFeatureKey);
    }
  }
  return Array.from(unique);
}
