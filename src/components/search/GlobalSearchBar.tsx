import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Clock,
  FileText,
  Filter,
  Folder,
  FolderOpen,
  FunctionSquare,
  Search,
  Sigma,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  INSTANT_SEARCH_SUGGESTIONS,
  clearSearchHistory,
  getSearchHitRoute,
  loadRecentSearches,
  recordSearchQuery,
  runUniverseSearch,
  type UnifiedSearchHit,
} from '../../lib/search';
import { SUPPORTED_FILE_EXTENSIONS, type SearchHistoryItem, type SearchScopeType } from '../../types/database';

interface GlobalSearchBarProps {
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

const SCOPE_TABS: Array<{ key: 'all' | SearchScopeType; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'story', label: 'Stories' },
  { key: 'file', label: 'Files' },
  { key: 'note', label: 'Notes' },
  { key: 'formula', label: 'Formulas' },
  { key: 'math_entry', label: 'Math' },
  { key: 'folder', label: 'Folders' },
];

export const GlobalSearchBar: React.FC<GlobalSearchBarProps> = ({ inputRef }) => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const localInputRef = useRef<HTMLInputElement | null>(null);
  const activeInputRef = inputRef ?? localInputRef;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'all' | SearchScopeType>('all');
  const [showFilters, setShowFilters] = useState(false);
  const [tagFilter, setTagFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [fileTypeFilter, setFileTypeFilter] = useState('');
  const [results, setResults] = useState<UnifiedSearchHit[]>([]);
  const [recentSearches, setRecentSearches] = useState<SearchHistoryItem[]>([]);
  const [searching, setSearching] = useState(false);

  const refreshHistory = useCallback(async () => {
    if (!user) return;
    const list = await loadRecentSearches(user.id);
    // Deduplicate recent query strings
    const seen = new Set<string>();
    setRecentSearches(
      list.filter((item) => {
        const key = item.query.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
    );
  }, [user]);

  useEffect(() => {
    if (open) {
      refreshHistory();
    }
  }, [open, refreshHistory]);

  // Close on outside click or Escape
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
        setTimeout(() => activeInputRef.current?.focus(), 20);
      } else if (e.key === 'Escape') {
        setOpen(false);
        activeInputRef.current?.blur();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeInputRef]);

  // Live debounced search as user types
  useEffect(() => {
    if (!user || !open) return;
    const hasCriteria = Boolean(
      query.trim() || tagFilter.trim() || categoryFilter.trim() || fileTypeFilter.trim() || scope !== 'all'
    );
    if (!hasCriteria) {
      setResults([]);
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const hits = await runUniverseSearch({
          userId: user.id,
          query,
          scope,
          tagFilter,
          categoryFilter,
          fileTypeFilter,
          limitPerType: 8,
        });
        if (active) setResults(hits.slice(0, 24));
      } finally {
        if (active) setSearching(false);
      }
    }, 160);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [user, open, query, scope, tagFilter, categoryFilter, fileTypeFilter]);

  const handleSelectHit = async (hit: UnifiedSearchHit) => {
    setOpen(false);
    if (user && query.trim()) {
      recordSearchQuery(user.id, query, scope).catch(() => {});
    }
    navigate(getSearchHitRoute(hit));
  };

  const handleSubmitFullSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (user && query.trim()) {
      await recordSearchQuery(user.id, query, scope).catch(() => {});
    }
    setOpen(false);
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (scope !== 'all') params.set('scope', scope);
    if (tagFilter.trim()) params.set('tag', tagFilter.trim());
    if (categoryFilter.trim()) params.set('cat', categoryFilter.trim());
    if (fileTypeFilter.trim()) params.set('ext', fileTypeFilter.trim());
    navigate(`/search?${params.toString()}`);
  };

  const renderIcon = (type: SearchScopeType) => {
    if (type === 'story') return <BookOpen className="h-4 w-4 text-[#35D5F2]" />;
    if (type === 'file') return <FolderOpen className="h-4 w-4 text-[#2979FF]" />;
    if (type === 'note') return <FileText className="h-4 w-4 text-emerald-400" />;
    if (type === 'formula') return <FunctionSquare className="h-4 w-4 text-[#D6B46A]" />;
    if (type === 'math_entry') return <Sigma className="h-4 w-4 text-violet-400" />;
    return <Folder className="h-4 w-4 text-[#D6B46A]" />;
  };

  const hasActiveFilter = Boolean(tagFilter || categoryFilter || fileTypeFilter || scope !== 'all');

  return (
    <div ref={containerRef} className="relative w-full">
      <form
        onSubmit={handleSubmitFullSearch}
        className={`flex items-center gap-2 rounded-2xl border px-3 py-1.5 sm:py-2 transition-all duration-200 bg-[#071426]/85 ${
          open
            ? 'border-[#35D5F2] ring-2 ring-[#2979FF]/35 shadow-lg shadow-[#2979FF]/20'
            : 'border-[#35D5F2]/30 hover:border-[#35D5F2]/60'
        }`}
      >
        <Search className="h-4 w-4 text-[#35D5F2] shrink-0" />
        <input
          ref={activeInputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          placeholder="Search stories, files, notes, formulas, math, folders..."
          aria-label="Global Search"
          className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none"
        />

        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              activeInputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="rounded-md p-1 text-slate-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setShowFilters((s) => !s);
          }}
          title="Toggle search filters"
          className={`rounded-lg p-1.5 transition ${
            showFilters || hasActiveFilter
              ? 'bg-[#2979FF]/25 text-[#35D5F2]'
              : 'text-slate-400 hover:text-[#35D5F2]'
          }`}
        >
          <Filter className="h-3.5 w-3.5" />
        </button>

        <kbd className="hidden lg:inline-flex items-center rounded-md bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-mono text-slate-300 border border-[#35D5F2]/25">
          Ctrl+K
        </kbd>
      </form>

      {/* Dropdown Popover */}
      {open && (
        <div className="absolute left-0 right-0 top-full mt-2 z-50 rounded-2xl border border-[#35D5F2]/35 bg-[#071426]/95 backdrop-blur-xl shadow-2xl overflow-hidden">
          {/* Scope Filter Chips */}
          <div className="flex items-center gap-1 overflow-x-auto px-3 py-2 border-b border-[#35D5F2]/15 bg-[#0B1F36]/75 text-[11px]">
            {SCOPE_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setScope(tab.key)}
                className={`shrink-0 rounded-lg px-2.5 py-1 font-medium transition ${
                  scope === tab.key
                    ? 'bg-[#2979FF] text-white'
                    : 'text-slate-300 hover:bg-slate-800/60'
                }`}
              >
                {tab.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate(`/search${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''}`);
              }}
              className="ml-auto shrink-0 text-[#35D5F2] hover:underline font-medium pl-2"
            >
              Advanced View →
            </button>
          </div>

          {/* Optional Attribute Filters (Tag / Category / File Type) */}
          {showFilters && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 px-3 py-2.5 border-b border-[#35D5F2]/15 bg-slate-950/60 text-xs">
              <input
                type="text"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                placeholder="Category / Subject..."
                className="rounded-lg border border-[#35D5F2]/20 bg-[#071426] px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none"
              />
              <input
                type="text"
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                placeholder="Tag (e.g. sample)..."
                className="rounded-lg border border-[#35D5F2]/20 bg-[#071426] px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none"
              />
              <select
                value={fileTypeFilter}
                onChange={(e) => setFileTypeFilter(e.target.value)}
                className="rounded-lg border border-[#35D5F2]/20 bg-[#071426] px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none"
              >
                <option value="">Any File Type</option>
                {SUPPORTED_FILE_EXTENSIONS.map((ext) => (
                  <option key={ext} value={ext}>.{ext.toUpperCase()}</option>
                ))}
              </select>
            </div>
          )}

          {/* Body: Live Results OR Suggestions & Recent History */}
          <div className="max-h-[60dvh] overflow-y-auto p-3 space-y-3">
            {query.trim() || hasActiveFilter ? (
              <div>
                <div className="px-1 pb-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  {searching ? 'Searching knowledge universe...' : `Results (${results.length})`}
                </div>
                {results.length === 0 && !searching ? (
                  <div className="px-3 py-5 text-center text-xs text-slate-400">
                    No matching items found. Try another keyword, tag, or scope.
                  </div>
                ) : (
                  <div className="space-y-1">
                    {results.map((hit) => (
                      <button
                        key={`${hit.type}-${hit.id}`}
                        type="button"
                        onClick={() => handleSelectHit(hit)}
                        className="w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-[#2979FF]/20 transition"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="rounded-lg bg-[#0B1F36] p-1.5 border border-[#35D5F2]/20 shrink-0">
                            {renderIcon(hit.type)}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-medium text-slate-100 truncate">
                              {hit.title}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">{hit.subtitle}</div>
                          </div>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 text-[#35D5F2] shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* Recently Searched */}
                {recentSearches.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between px-1 pb-1.5">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Clock className="h-3 w-3 text-[#D6B46A]" />
                        Recent Searches
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) return;
                          await clearSearchHistory(user.id);
                          setRecentSearches([]);
                        }}
                        className="text-[10px] text-slate-400 hover:text-rose-400 inline-flex items-center gap-1"
                      >
                        <Trash2 className="h-3 w-3" /> Clear
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {recentSearches.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setQuery(item.query);
                            setScope(item.scope);
                          }}
                          className="rounded-xl border border-[#35D5F2]/20 bg-[#0B1F36]/70 px-2.5 py-1 text-xs text-slate-200 hover:border-[#35D5F2] hover:text-[#35D5F2] transition"
                        >
                          {item.query}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Instant Suggestions */}
                <div>
                  <div className="px-1 pb-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1">
                    <Sparkles className="h-3 w-3 text-[#35D5F2]" />
                    Instant Suggestions
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {INSTANT_SEARCH_SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setQuery(s)}
                        className="rounded-xl border border-[#2979FF]/30 bg-[#2979FF]/10 px-2.5 py-1 text-xs text-[#35D5F2] hover:bg-[#2979FF]/25 transition"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
