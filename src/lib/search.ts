import { supabase } from './supabase';
import type { SearchHistoryItem, SearchScopeType } from '../types/database';

export interface UnifiedSearchHit {
  id: string;
  type: SearchScopeType;
  title: string;
  subtitle: string;
  categoryOrSubject?: string;
  extension?: string;
  folderScope?: 'files' | 'notes';
  tags: string[];
  updated_at: string;
}

export interface SearchQueryOptions {
  userId: string;
  query: string;
  scope?: 'all' | SearchScopeType;
  tagFilter?: string;
  categoryFilter?: string;
  fileTypeFilter?: string;
  limitPerType?: number;
}

export const INSTANT_SEARCH_SUGGESTIONS = [
  'Euler',
  'Calculus',
  'Integral',
  'Golden Ratio',
  'PDF',
  'Draft',
  'Proof',
  'sample',
];

export async function runUniverseSearch(opts: SearchQueryOptions): Promise<UnifiedSearchHit[]> {
  const {
    userId,
    query,
    scope = 'all',
    tagFilter = '',
    categoryFilter = '',
    fileTypeFilter = '',
    limitPerType = 12,
  } = opts;

  const trimmed = query.trim();
  const cleanTag = tagFilter.trim().replace(/^#/, '').toLowerCase();
  const cleanCat = categoryFilter.trim().toLowerCase();
  const cleanExt = fileTypeFilter.trim().replace(/^\./, '').toLowerCase();
  const pattern = trimmed ? `%${trimmed}%` : '%';

  const shouldRun = (target: SearchScopeType) => scope === 'all' || scope === target;

  const [storiesRes, filesRes, notesRes, formulasRes, mathRes, foldersRes] = await Promise.all([
    shouldRun('story') && !cleanExt
      ? supabase
          .from('stories')
          .select('id, title, description, category, tags, updated_at')
          .eq('user_id', userId)
          .is('deleted_at', null)
          .or(`title.ilike.${pattern},description.ilike.${pattern},content_text.ilike.${pattern},category.ilike.${pattern}`)
          .limit(limitPerType * 2)
      : Promise.resolve({ data: [] }),
    shouldRun('file') && !cleanCat
      ? supabase
          .from('files')
          .select('id, name, original_name, extension, tags, updated_at')
          .eq('user_id', userId)
          .is('deleted_at', null)
          .or(`name.ilike.${pattern},extension.ilike.${pattern},description.ilike.${pattern}`)
          .limit(limitPerType * 2)
      : Promise.resolve({ data: [] }),
    shouldRun('note') && !cleanExt
      ? supabase
          .from('notes')
          .select('id, title, content_markdown, template, tags, updated_at')
          .eq('user_id', userId)
          .is('deleted_at', null)
          .or(`title.ilike.${pattern},content_markdown.ilike.${pattern},template.ilike.${pattern}`)
          .limit(limitPerType * 2)
      : Promise.resolve({ data: [] }),
    shouldRun('formula') && !cleanExt
      ? supabase
          .from('formulas')
          .select('id, name, latex, explanation, subject, tags, updated_at')
          .eq('user_id', userId)
          .is('deleted_at', null)
          .or(`name.ilike.${pattern},latex.ilike.${pattern},explanation.ilike.${pattern},subject.ilike.${pattern}`)
          .limit(limitPerType * 2)
      : Promise.resolve({ data: [] }),
    shouldRun('math_entry') && !cleanExt
      ? supabase
          .from('math_entries')
          .select('id, title, subject, entry_type, statement_latex, proof_or_notes, tags, updated_at')
          .eq('user_id', userId)
          .is('deleted_at', null)
          .or(`title.ilike.${pattern},subject.ilike.${pattern},entry_type.ilike.${pattern},statement_latex.ilike.${pattern},proof_or_notes.ilike.${pattern}`)
          .limit(limitPerType * 2)
      : Promise.resolve({ data: [] }),
    shouldRun('folder') && !cleanExt && !cleanTag
      ? supabase
          .from('folders')
          .select('id, name, scope, updated_at')
          .eq('user_id', userId)
          .is('deleted_at', null)
          .ilike('name', pattern)
          .limit(limitPerType)
      : Promise.resolve({ data: [] }),
  ]);

  // Also include tag-matched rows if query is non-empty (e.g. searching "fibonacci" or "#fibonacci")
  const queryTagCandidate = trimmed.replace(/^#/, '').toLowerCase();
  let tagBonusStories: typeof storiesRes.data = [];
  let tagBonusFiles: typeof filesRes.data = [];
  let tagBonusNotes: typeof notesRes.data = [];
  let tagBonusFormulas: typeof formulasRes.data = [];
  let tagBonusMath: typeof mathRes.data = [];

  if (queryTagCandidate && !queryTagCandidate.includes(' ')) {
    const [ts, tf, tn, tfm, tm] = await Promise.all([
      shouldRun('story')
        ? supabase.from('stories').select('id, title, description, category, tags, updated_at').eq('user_id', userId).is('deleted_at', null).contains('tags', [queryTagCandidate]).limit(10)
        : Promise.resolve({ data: [] }),
      shouldRun('file')
        ? supabase.from('files').select('id, name, original_name, extension, tags, updated_at').eq('user_id', userId).is('deleted_at', null).contains('tags', [queryTagCandidate]).limit(10)
        : Promise.resolve({ data: [] }),
      shouldRun('note')
        ? supabase.from('notes').select('id, title, content_markdown, template, tags, updated_at').eq('user_id', userId).is('deleted_at', null).contains('tags', [queryTagCandidate]).limit(10)
        : Promise.resolve({ data: [] }),
      shouldRun('formula')
        ? supabase.from('formulas').select('id, name, latex, explanation, subject, tags, updated_at').eq('user_id', userId).is('deleted_at', null).contains('tags', [queryTagCandidate]).limit(10)
        : Promise.resolve({ data: [] }),
      shouldRun('math_entry')
        ? supabase.from('math_entries').select('id, title, subject, entry_type, statement_latex, proof_or_notes, tags, updated_at').eq('user_id', userId).is('deleted_at', null).contains('tags', [queryTagCandidate]).limit(10)
        : Promise.resolve({ data: [] }),
    ]);
    tagBonusStories = ts.data ?? [];
    tagBonusFiles = tf.data ?? [];
    tagBonusNotes = tn.data ?? [];
    tagBonusFormulas = tfm.data ?? [];
    tagBonusMath = tm.data ?? [];
  }

  const dedup = <T extends { id: string }>(arr: T[]): T[] => {
    const map = new Map<string, T>();
    for (const item of arr) map.set(item.id, item);
    return Array.from(map.values());
  };

  const stories = dedup([...(storiesRes.data ?? []), ...(tagBonusStories ?? [])]);
  const files = dedup([...(filesRes.data ?? []), ...(tagBonusFiles ?? [])]);
  const notes = dedup([...(notesRes.data ?? []), ...(tagBonusNotes ?? [])]);
  const formulas = dedup([...(formulasRes.data ?? []), ...(tagBonusFormulas ?? [])]);
  const math = dedup([...(mathRes.data ?? []), ...(tagBonusMath ?? [])]);
  const folders = foldersRes.data ?? [];

  const merged: UnifiedSearchHit[] = [
    ...stories.map((s) => ({
      id: s.id,
      type: 'story' as const,
      title: s.title,
      subtitle: `Story • ${s.category}${s.description ? ` — ${s.description}` : ''}`,
      categoryOrSubject: s.category,
      tags: s.tags ?? [],
      updated_at: s.updated_at,
    })),
    ...files.map((f) => ({
      id: f.id,
      type: 'file' as const,
      title: f.name,
      subtitle: `File • ${f.extension.toUpperCase()}`,
      extension: f.extension.toLowerCase(),
      tags: f.tags ?? [],
      updated_at: f.updated_at,
    })),
    ...notes.map((n) => ({
      id: n.id,
      type: 'note' as const,
      title: n.title,
      subtitle: `Note • ${n.template}`,
      categoryOrSubject: n.template,
      tags: n.tags ?? [],
      updated_at: n.updated_at,
    })),
    ...formulas.map((fm) => ({
      id: fm.id,
      type: 'formula' as const,
      title: fm.name,
      subtitle: `Formula • ${fm.subject}${fm.explanation ? ` — ${fm.explanation}` : ''}`,
      categoryOrSubject: fm.subject,
      tags: fm.tags ?? [],
      updated_at: fm.updated_at,
    })),
    ...math.map((m) => ({
      id: m.id,
      type: 'math_entry' as const,
      title: m.title,
      subtitle: `${m.subject} • ${m.entry_type}`,
      categoryOrSubject: m.subject,
      tags: m.tags ?? [],
      updated_at: m.updated_at,
    })),
    ...folders.map((fld) => ({
      id: fld.id,
      type: 'folder' as const,
      title: fld.name,
      subtitle: `Folder (${fld.scope === 'files' ? 'My Files' : 'My Notes'})`,
      folderScope: fld.scope as 'files' | 'notes',
      tags: [],
      updated_at: fld.updated_at,
    })),
  ];

  const filtered = merged.filter((item) => {
    if (cleanTag && !item.tags.some((t) => t.toLowerCase().includes(cleanTag))) return false;
    if (cleanCat && !(item.categoryOrSubject ?? '').toLowerCase().includes(cleanCat)) return false;
    if (cleanExt && item.extension !== cleanExt) return false;
    return true;
  });

  return filtered.sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
  );
}

export function getSearchHitRoute(hit: UnifiedSearchHit): string {
  if (hit.type === 'story') return `/stories?open=${hit.id}`;
  if (hit.type === 'file') return `/files?preview=${hit.id}`;
  if (hit.type === 'note') return `/notes?open=${hit.id}`;
  if (hit.type === 'formula') return `/formulas?q=${encodeURIComponent(hit.title)}`;
  if (hit.type === 'math_entry') return `/math-library?open=${hit.id}`;
  return hit.folderScope === 'notes'
    ? `/notes?folder=${hit.id}`
    : `/files?folder=${hit.id}`;
}

export async function loadRecentSearches(userId: string): Promise<SearchHistoryItem[]> {
  const { data } = await supabase
    .from('search_history')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(8);
  return (data ?? []) as SearchHistoryItem[];
}

export async function recordSearchQuery(
  userId: string,
  query: string,
  scope: 'all' | SearchScopeType = 'all'
): Promise<void> {
  const cleaned = query.trim();
  if (!cleaned) return;
  await supabase.from('search_history').insert({
    user_id: userId,
    query: cleaned.slice(0, 120),
    scope,
  });
}

export async function clearSearchHistory(userId: string): Promise<void> {
  await supabase.from('search_history').delete().eq('user_id', userId);
}
