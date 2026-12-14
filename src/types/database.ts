export type ThemeMode = 'dark' | 'light';
export type FontSizeOption = 'small' | 'medium' | 'large';

export const STORY_CATEGORIES = [
  'Horror',
  'Mystery',
  'Thriller',
  'Romance',
  'Comedy',
  'Motivational',
  'Historical',
  'Fiction',
  'Personal',
  'Other',
] as const;

export type StoryCategory = (typeof STORY_CATEGORIES)[number];

export const NOTE_TEMPLATES = [
  'General Notes',
  'Mathematics Notes',
  'Lecture Notes',
  'Personal Ideas',
  'YouTube Video Ideas',
  'Research Notes',
  'Important Information',
] as const;

export type NoteTemplate = (typeof NOTE_TEMPLATES)[number];

export const MATH_SUBJECTS = [
  'Algebra',
  'Real Analysis',
  'Calculus',
  'Linear Algebra',
  'Differential Equations',
  'Coordinate Geometry',
  'Trigonometry',
  'Number Theory',
  'Set Theory',
  'Probability',
  'Statistics',
  'Abstract Algebra',
  'Topology',
  'Mathematical Logic',
] as const;

export type MathSubject = (typeof MATH_SUBJECTS)[number];

export const MATH_ENTRY_TYPES = [
  'Theorem',
  'Definition',
  'Proof',
  'Mathematical Problem',
  'Solution',
  'Important Concept',
] as const;

export type MathEntryType = (typeof MATH_ENTRY_TYPES)[number];

export const SUPPORTED_FILE_EXTENSIONS = [
  'pdf',
  'doc',
  'docx',
  'ppt',
  'pptx',
  'xls',
  'xlsx',
  'txt',
  'csv',
  'jpg',
  'jpeg',
  'png',
  'webp',
  'zip',
] as const;

export type SupportedExtension = (typeof SUPPORTED_FILE_EXTENSIONS)[number];

export type EntityType = 'story' | 'file' | 'note' | 'formula' | 'math_entry';
export type SearchScopeType = EntityType | 'folder';
export type StorageProviderKind = 'r2' | 'b2' | 'supabase';
export type MultiCloudAllocationMode =
  | 'multi_cloud_r2_b2'
  | 'r2_only'
  | 'b2_only'
  | 'supabase_fallback';

export interface Profile {
  id: string;
  display_name: string;
  bio: string;
  avatar_path: string | null;
  theme: ThemeMode;
  accent_color: string;
  font_size: FontSizeOption;
  storage_provider: string;
  storage_plan: 'free' | 'pro';
  storage_quota_bytes: number;
  target_quota_bytes: number;
  last_backup_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProviderQuotaStatus {
  provider: StorageProviderKind;
  label: string;
  configured: boolean;
  connected: boolean;
  missingEnv: string[];
  bucketName: string;
  quotaBytes: number;
  configuredLimitBytes: number;
  usedBytes: number;
  remainingBytes: number;
  fileCount: number;
  error?: string;
}

export interface FileTypeCategoryStats {
  bytes: number;
  count: number;
}

export interface StorageSummary {
  provider: string;
  plan: 'free' | 'pro';
  allocationMode: MultiCloudAllocationMode;
  apiReachable: boolean;
  quotaBytes: number;
  targetQuotaBytes: number;
  combinedExternalQuotaBytes: number;
  combinedExternalTargetBytes: number;
  maxFileBytes: number;
  usedBytes: number;
  remainingBytes: number;
  allProvidersUsedBytes: number;
  activeFilesBytes: number;
  trashedFilesBytes: number;
  backupsBytes: number;
  coversBytes: number;
  totalFileCount: number;
  activeFileCount: number;
  trashedFileCount: number;
  usagePercent: number;
  statusLevel: 'healthy' | 'warning' | 'critical' | 'full';
  byCategory: {
    documents: FileTypeCategoryStats;
    spreadsheets: FileTypeCategoryStats;
    images: FileTypeCategoryStats;
    archives: FileTypeCategoryStats;
    other: FileTypeCategoryStats;
  };
  r2: ProviderQuotaStatus;
  b2: ProviderQuotaStatus;
  supabase: {
    provider: 'supabase';
    label: string;
    plan: 'free' | 'pro';
    configured: boolean;
    connected: boolean;
    quotaBytes: number;
    targetQuotaBytes: number;
    maxFileBytes: number;
    usedBytes: number;
    remainingBytes: number;
    fileCount: number;
  };
}

export interface SearchHistoryItem {
  id: string;
  user_id: string;
  query: string;
  scope: 'all' | SearchScopeType;
  created_at: string;
}

export interface Folder {
  id: string;
  user_id: string;
  scope: 'files' | 'notes';
  name: string;
  parent_id: string | null;
  color: string;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Story {
  id: string;
  user_id: string;
  title: string;
  description: string;
  content_html: string;
  content_text: string;
  category: StoryCategory;
  status: 'draft' | 'published';
  cover_path: string | null;
  cover_provider?: StorageProviderKind;
  tags: string[];
  word_count: number;
  reading_time_min: number;
  is_favourite: boolean;
  last_opened_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface VaultFile {
  id: string;
  user_id: string;
  folder_id: string | null;
  name: string;
  original_name: string;
  storage_path: string;
  storage_provider?: StorageProviderKind;
  storage_bucket?: string;
  object_etag?: string | null;
  mime_type: string;
  extension: string;
  size_bytes: number;
  description: string;
  tags: string[];
  is_favourite: boolean;
  last_opened_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Note {
  id: string;
  user_id: string;
  folder_id: string | null;
  title: string;
  content_markdown: string;
  template: NoteTemplate;
  tags: string[];
  is_pinned: boolean;
  is_archived: boolean;
  is_favourite: boolean;
  last_opened_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MathEntry {
  id: string;
  user_id: string;
  subject: MathSubject;
  entry_type: MathEntryType;
  title: string;
  statement_latex: string;
  proof_or_notes: string;
  tags: string[];
  is_favourite: boolean;
  last_opened_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Formula {
  id: string;
  user_id: string;
  name: string;
  latex: string;
  explanation: string;
  subject: string;
  variables: Array<{ symbol: string; meaning: string }>;
  tags: string[];
  is_favourite: boolean;
  last_opened_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlotItem {
  id: string;
  expression: string;
  color: string;
  visible: boolean;
  showDerivative?: boolean;
}

export interface StrokePoint {
  x: number;
  y: number;
}

export interface CanvasShape {
  id: string;
  tool: 'pen' | 'highlighter' | 'eraser' | 'line' | 'arrow' | 'circle' | 'rect' | 'triangle' | 'text';
  color: string;
  width: number;
  points: StrokePoint[];
  text?: string;
}

export interface WorkspaceSession {
  id: string;
  user_id: string;
  title: string;
  equation_latex: string;
  plots: PlotItem[];
  drawing_data: { strokes: CanvasShape[] };
  whiteboard_data: { strokes: CanvasShape[] };
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ItemVersion {
  id: string;
  user_id: string;
  item_type: 'story' | 'note';
  item_id: string;
  version_number: number;
  title: string;
  content: string;
  snapshot: Record<string, unknown>;
  created_at: string;
}

export interface KnowledgeLink {
  id: string;
  user_id: string;
  source_type: EntityType;
  source_id: string;
  target_type: EntityType;
  target_id: string;
  relation_label: string;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  user_id: string;
  action: 'created' | 'updated' | 'viewed' | 'uploaded' | 'deleted' | 'restored' | 'exported' | 'backed_up';
  entity_type: EntityType | 'workspace' | 'system';
  entity_id: string | null;
  entity_title: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface BackupRecord {
  id: string;
  user_id: string;
  storage_path: string;
  storage_provider?: StorageProviderKind;
  storage_bucket?: string;
  size_bytes: number;
  item_counts: Record<string, number>;
  checksum: string;
  verified: boolean;
  created_at: string;
}

export const NOTE_TEMPLATE_CONTENT: Record<NoteTemplate, string> = {
  'General Notes': '# Topic Title\n\nWrite your thoughts here. Inline math like $e^{i\\pi} + 1 = 0$ and block math are supported:\n\n$$\n\\int_0^1 x^2\\,dx = \\frac{1}{3}\n$$',
  'Mathematics Notes': '# Theorem / Concept\n\n## Statement\n$$\n\\forall \\varepsilon > 0,\\ \\exists \\delta > 0 \\text{ such that } |x - a| < \\delta \\implies |f(x) - L| < \\varepsilon\n$$\n\n## Intuition & Steps\n- Key assumption:\n- Proof sketch:\n',
  'Lecture Notes': '# Lecture Summary\n\n**Course:** \n**Date:** \n\n## Key Takeaways\n1. \n2. \n\n## Derivations\n$$\n\\frac{d}{dx}\\left(e^{ax}\\right) = a e^{ax}\n$$\n\n## Questions to Revisit\n- ',
  'Personal Ideas': '# Core Idea\n\n## Why It Matters\n\n## Next Experiments\n- [ ] Prototype\n- [ ] Test edge cases\n',
  'YouTube Video Ideas': '# Video Title Concept\n\n**Hook (0:00 - 0:30):** \n**Thumbnail Concept:** \n\n## Script Outline\n1. Problem Setup\n2. Visual Intuition\n3. Mathematical Proof / Demo\n4. Takeaways\n',
  'Research Notes': '# Paper / Research Topic\n\n**Reference:** \n\n## Abstract & Hypothesis\n\n## Methodology & Equations\n$$\n\\mathcal{L}(\\theta) = -\\sum_i y_i \\log \\hat{y}_i\n$$\n\n## Open Questions\n- ',
  'Important Information': '# Critical Reference\n\n> Keep key identifiers, checklist rules, and verified facts structured here.\n\n- **Detail 1:** \n- **Detail 2:** \n',
};

export const DAILY_INSPIRATIONS = [
  {
    quote: 'Mathematics is the queen of the sciences, and arithmetic is the queen of mathematics.',
    author: 'Carl Friedrich Gauss',
    formula: '\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}',
    fact: 'Gauss reportedly summed the integers 1 to 100 in seconds as a schoolboy by pairing opposite ends to get 50 pairs of 101.',
  },
  {
    quote: 'Pure mathematics is, in its way, the poetry of logical ideas.',
    author: 'Albert Einstein',
    formula: 'G_{\\mu\\nu} + \\Lambda g_{\\mu\\nu} = \\frac{8\\pi G}{c^4} T_{\\mu\\nu}',
    fact: 'Riemannian differential geometry, developed decades earlier as pure mathematics, became the exact language of General Relativity.',
  },
  {
    quote: 'An equation for me has no meaning unless it expresses a thought of God.',
    author: 'Srinivasa Ramanujan',
    formula: '\\frac{1}{\\pi} = \\frac{2\\sqrt{2}}{9801} \\sum_{k=0}^{\\infty} \\frac{(4k)!(1103 + 26390k)}{(k!)^4 396^{4k}}',
    fact: 'Ramanujan’s hypergeometric series converges at roughly 8 additional decimal digits of π per term.',
  },
  {
    quote: 'Read Euler, read Euler, he is the master of us all.',
    author: 'Pierre-Simon Laplace',
    formula: '\\zeta(2) = \\sum_{n=1}^{\\infty} \\frac{1}{n^2} = \\frac{\\pi^2}{6}',
    fact: 'Euler solved the Basel problem at age 28, establishing a deep bridge between prime numbers and π.',
  },
  {
    quote: 'In mathematics the art of proposing a question must be held of higher value than solving it.',
    author: 'Georg Cantor',
    formula: '|\\mathcal{P}(S)| = 2^{|S|} > |S|',
    fact: 'Cantor proved there is an infinite hierarchy of infinities — the real numbers are strictly uncountably larger than the integers.',
  },
  {
    quote: 'The Golden Ratio is nature’s efficient packing coordinate across phyllotaxis and spirals.',
    author: 'Fibonacci Harmonic Principle',
    formula: '\\lim_{n \\to \\infty} \\frac{F_{n+1}}{F_n} = \\varphi = \\frac{1+\\sqrt{5}}{2}',
    fact: 'Sunflower seeds and pine cones arrange in consecutive Fibonacci spirals to maximize sunlight and packing density.',
  },
  {
    quote: 'What we know is not much. What we do not know is immense.',
    author: 'Pierre-Simon Laplace',
    formula: '\\nabla \\cdot \\mathbf{E} = \\frac{\\rho}{\\varepsilon_0}',
    fact: 'Vector calculus unified electricity, magnetism, and light into four compact differential equations.',
  },
];
