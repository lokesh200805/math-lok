import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Clock, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatRelativeDate } from '../lib/activity';
import {
  INSTANT_SEARCH_SUGGESTIONS,
  clearSearchHistory,
  getSearchHitRoute,
  loadRecentSearches,
  recordSearchQuery,
  runUniverseSearch,
  type UnifiedSearchHit,
} from '../lib/search';
import { SUPPORTED_FILE_EXTENSIONS, type SearchHistoryItem, type SearchScopeType } from '../types/database';

export const SearchPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [filterType, setFilterType] = useState<'all' | SearchScopeType>(
    (searchParams.get('scope') as 'all' | SearchScopeType) || 'all'
  );
  const [tagFilter, setTagFilter] = useState(searchParams.get('tag') ?? '');
  const [categoryFilter, setCategoryFilter] = useState(searchParams.get('cat') ?? '');
  const [fileTypeFilter, setFileTypeFilter] = useState(searchParams.get('ext') ?? '');
  const [results, setResults] = useState<UnifiedSearchHit[]>([]);
  const [recentSearches, setRecentSearches] = useState<SearchHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user) return;
    loadRecentSearches(user.id).then(setRecentSearches);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);

    const timer = setTimeout(() => {
      runUniverseSearch({
        userId: user.id,
        query,
        scope: filterType,
        tagFilter,
        categoryFilter,
        fileTypeFilter,
        limitPerType: 25,
      })
        .then((hits) => {
          if (active) setResults(hits);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [user, query, filterType, tagFilter, categoryFilter, fileTypeFilter]);

  const openRow = async (row: UnifiedSearchHit) => {
    if (user && query.trim()) {
      await recordSearchQuery(user.id, query, filterType).catch(() => {});
    }
    navigate(getSearchHitRoute(row));
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Search className="h-6 w-6 text-[#35D5F2]" />
          Smart Search
        </h1>
        <p className="text-xs sm:text-sm text-slate-400">
          Search across Stories, Files, Notes, Formulas, Mathematics Library, and Folders by title, category, tags, or file type
        </p>
      </div>

      <div className="math-card rounded-2xl p-4 space-y-3">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-[#35D5F2]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search anything in your Knowledge Universe..."
            className="w-full rounded-xl border border-[#35D5F2]/30 bg-slate-950/50 pl-12 pr-4 py-3 text-sm sm:text-base focus:border-[#35D5F2] focus:outline-none"
          />
        </div>

        <div className="grid sm:grid-cols-3 gap-2.5">
          <input
            type="text"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            placeholder="Filter by Category / Subject..."
            className="rounded-xl border border-[#35D5F2]/20 bg-slate-950/45 px-3 py-2 text-xs focus:outline-none"
          />
          <input
            type="text"
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            placeholder="Filter by Tag (e.g. sample)..."
            className="rounded-xl border border-[#35D5F2]/20 bg-slate-950/45 px-3 py-2 text-xs focus:outline-none"
          />
          <select
            value={fileTypeFilter}
            onChange={(e) => setFileTypeFilter(e.target.value)}
            className="rounded-xl border border-[#35D5F2]/20 bg-slate-950/75 px-3 py-2 text-xs focus:outline-none"
          >
            <option value="">All File Types</option>
            {SUPPORTED_FILE_EXTENSIONS.map((ext) => (
              <option key={ext} value={ext}>.{ext.toUpperCase()}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 font-mono">Suggestions:</span>
          {INSTANT_SEARCH_SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setQuery(s)}
              className="rounded-lg border border-[#35D5F2]/20 px-2.5 py-1 text-slate-300 hover:border-[#35D5F2] hover:text-[#35D5F2]"
            >
              {s}
            </button>
          ))}
        </div>

        {recentSearches.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 font-mono inline-flex items-center gap-1">
              <Clock className="h-3 w-3 text-[#D6B46A]" /> Recent:
            </span>
            {recentSearches.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setQuery(item.query);
                  setFilterType(item.scope);
                }}
                className="rounded-lg border border-[#D6B46A]/25 px-2.5 py-1 text-[#D6B46A] hover:bg-[#D6B46A]/10"
              >
                {item.query}
              </button>
            ))}
            <button
              type="button"
              onClick={async () => {
                if (!user) return;
                await clearSearchHistory(user.id);
                setRecentSearches([]);
              }}
              className="text-slate-400 hover:text-rose-400 inline-flex items-center gap-1 ml-1"
            >
              <Trash2 className="h-3 w-3" /> Clear
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5 pt-1">
          {(
            [
              ['all', 'All'],
              ['story', 'Stories'],
              ['file', 'Files'],
              ['note', 'Notes'],
              ['formula', 'Formulas'],
              ['math_entry', 'Math Library'],
              ['folder', 'Folders'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterType(key)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                filterType === key ? 'bg-[#2979FF] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="h-28 math-card rounded-2xl animate-pulse" />
      ) : results.length === 0 ? (
        <div className="math-card rounded-2xl p-10 text-center text-sm text-slate-400">
          No matching results found.
        </div>
      ) : (
        <div className="space-y-2.5">
          {results.map((row) => (
            <button
              key={`${row.type}-${row.id}`}
              type="button"
              onClick={() => openRow(row)}
              className="w-full math-card math-card-hover rounded-2xl p-4 flex items-center justify-between gap-3 text-left"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[#2979FF]/20 px-2 py-0.5 text-[10px] font-mono uppercase text-[#35D5F2]">
                    {row.type.replace('_', ' ')}
                  </span>
                  <span className="font-semibold text-sm truncate">{row.title}</span>
                  {row.tags.slice(0, 3).map((t) => (
                    <span key={t} className="text-[10px] text-[#D6B46A]">#{t}</span>
                  ))}
                </div>
                <p className="text-xs text-slate-400 mt-1 line-clamp-1">{row.subtitle}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0 text-xs font-mono text-slate-500">
                <span>{formatRelativeDate(row.updated_at)}</span>
                <ArrowRight className="h-4 w-4 text-[#35D5F2]" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
