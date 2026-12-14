import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  Compass,
  FileText,
  FolderOpen,
  FunctionSquare,
  GitBranch,
  HardDrive,
  Plus,
  RefreshCw,
  Sparkles,
  Star,
  Upload,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useStorage } from '../context/StorageContext';
import { formatBytes, formatRelativeDate } from '../lib/activity';
import { DAILY_INSPIRATIONS, type ActivityLog, type Story, type VaultFile, type Note } from '../types/database';
import { Polyhedron3D } from '../components/math/Polyhedron3D';
import { KatexBlock } from '../components/math/KatexRenderer';
import { StorageMeterCard } from '../components/storage/StorageMeterCard';

interface DashboardStats {
  stories: number;
  files: number;
  notes: number;
  formulas: number;
  favourites: number;
}

interface RecentItem {
  id: string;
  type: 'story' | 'file' | 'note';
  title: string;
  subtitle: string;
  timestamp: string;
}

export const DashboardPage: React.FC = () => {
  const { user, profile } = useAuth();
  const { summary: storageSummary, loading: storageLoading, refreshStorage } = useStorage();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<DashboardStats>({
    stories: 0,
    files: 0,
    notes: 0,
    formulas: 0,
    favourites: 0,
  });
  const [recentlyAdded, setRecentlyAdded] = useState<RecentItem[]>([]);
  const [continueReading, setContinueReading] = useState<RecentItem[]>([]);
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [inspirationOffset, setInspirationOffset] = useState(0);

  useEffect(() => {
    if (!user) return;
    let active = true;

    const loadDashboard = async () => {
      setLoading(true);
      try {
        const [storiesRes, filesRes, notesRes, formulasRes, mathRes, activityRes] = await Promise.all([
          supabase
            .from('stories')
            .select('id, title, category, word_count, is_favourite, last_opened_at, created_at, updated_at')
            .eq('user_id', user.id)
            .is('deleted_at', null)
            .order('created_at', { ascending: false }),
          supabase
            .from('files')
            .select('id, name, extension, size_bytes, is_favourite, last_opened_at, created_at, deleted_at')
            .eq('user_id', user.id)
            .is('deleted_at', null)
            .order('created_at', { ascending: false }),
          supabase
            .from('notes')
            .select('id, title, template, is_favourite, last_opened_at, created_at, updated_at')
            .eq('user_id', user.id)
            .is('deleted_at', null)
            .order('created_at', { ascending: false }),
          supabase
            .from('formulas')
            .select('id, is_favourite')
            .eq('user_id', user.id)
            .is('deleted_at', null),
          supabase
            .from('math_entries')
            .select('id, is_favourite')
            .eq('user_id', user.id)
            .is('deleted_at', null),
          supabase
            .from('activity_logs')
            .select('*')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(8),
        ]);

        if (!active) return;

        const stories = (storiesRes.data ?? []) as Array<Pick<Story, 'id' | 'title' | 'category' | 'word_count' | 'is_favourite' | 'last_opened_at' | 'created_at' | 'updated_at'>>;
        const activeFiles = (filesRes.data ?? []) as Array<Pick<VaultFile, 'id' | 'name' | 'extension' | 'size_bytes' | 'is_favourite' | 'last_opened_at' | 'created_at' | 'deleted_at'>>;
        const notes = (notesRes.data ?? []) as Array<Pick<Note, 'id' | 'title' | 'template' | 'is_favourite' | 'last_opened_at' | 'created_at' | 'updated_at'>>;
        const formulas = formulasRes.data ?? [];
        const mathEntries = mathRes.data ?? [];

        const favCount =
          stories.filter((s) => s.is_favourite).length +
          activeFiles.filter((f) => f.is_favourite).length +
          notes.filter((n) => n.is_favourite).length +
          formulas.filter((fm) => fm.is_favourite).length +
          mathEntries.filter((me) => me.is_favourite).length;

        setStats({
          stories: stories.length,
          files: activeFiles.length,
          notes: notes.length,
          formulas: formulas.length,
          favourites: favCount,
        });

        const addedMerged: RecentItem[] = [
          ...stories.slice(0, 4).map((s) => ({
            id: s.id,
            type: 'story' as const,
            title: s.title,
            subtitle: `${s.category} • ${s.word_count} words`,
            timestamp: s.created_at,
          })),
          ...activeFiles.slice(0, 4).map((f) => ({
            id: f.id,
            type: 'file' as const,
            title: f.name,
            subtitle: `${f.extension.toUpperCase()} • ${formatBytes(f.size_bytes)}`,
            timestamp: f.created_at,
          })),
          ...notes.slice(0, 4).map((n) => ({
            id: n.id,
            type: 'note' as const,
            title: n.title,
            subtitle: n.template,
            timestamp: n.created_at,
          })),
        ]
          .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
          .slice(0, 6);

        setRecentlyAdded(addedMerged);

        const readingMerged: RecentItem[] = [
          ...stories
            .filter((s) => s.last_opened_at)
            .map((s) => ({
              id: s.id,
              type: 'story' as const,
              title: s.title,
              subtitle: `Story • ${s.category}`,
              timestamp: s.last_opened_at!,
            })),
          ...activeFiles
            .filter((f) => f.last_opened_at)
            .map((f) => ({
              id: f.id,
              type: 'file' as const,
              title: f.name,
              subtitle: `Document • ${f.extension.toUpperCase()}`,
              timestamp: f.last_opened_at!,
            })),
          ...notes
            .filter((n) => n.last_opened_at)
            .map((n) => ({
              id: n.id,
              type: 'note' as const,
              title: n.title,
              subtitle: `Note • ${n.template}`,
              timestamp: n.last_opened_at!,
            })),
        ]
          .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
          .slice(0, 5);

        setContinueReading(readingMerged);
        setActivities((activityRes.data ?? []) as ActivityLog[]);
        refreshStorage();
      } finally {
        if (active) setLoading(false);
      }
    };

    loadDashboard();
    return () => {
      active = false;
    };
  }, [user]);

  const now = new Date();
  const hour = now.getHours();
  const greeting =
    hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
  const formattedDate = now.toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const dayOfYear = Math.floor(
    (now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86400000
  );
  const inspiration =
    DAILY_INSPIRATIONS[(dayOfYear + inspirationOffset) % DAILY_INSPIRATIONS.length];

  const openItem = (item: RecentItem) => {
    if (item.type === 'story') navigate(`/stories?open=${item.id}`);
    else if (item.type === 'file') navigate(`/files?preview=${item.id}`);
    else navigate(`/notes?open=${item.id}`);
  };

  return (
    <div className="space-y-6">
      {/* Top Hero Banner */}
      <section className="math-card rounded-3xl p-5 sm:p-7 border border-[#35D5F2]/25 relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#35D5F2]/30 bg-[#2979FF]/15 px-3 py-1 text-[11px] font-mono text-[#35D5F2]">
              <Sparkles className="h-3.5 w-3.5 text-[#D6B46A]" />
              <span>{formattedDate}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight">
              MATH LOK <span className="text-[#D6B46A]">∞</span>
            </h1>
            <p className="text-sm sm:text-base text-slate-300">
              {greeting}, <span className="font-semibold text-[#35D5F2]">{profile?.display_name ?? 'Explorer'}</span> — Welcome to Your Knowledge Universe.
            </p>
          </div>

          {/* Quick Actions Grid */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate('/stories?new=1')}
              className="flex items-center gap-1.5 rounded-xl bg-[#2979FF] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-blue-500 transition shadow-lg shadow-blue-500/20"
            >
              <Plus className="h-4 w-4" />
              Create New Story
            </button>
            <button
              type="button"
              onClick={() => navigate('/files?upload=1')}
              className="flex items-center gap-1.5 rounded-xl border border-[#35D5F2]/35 bg-[#35D5F2]/10 px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#35D5F2] hover:bg-[#35D5F2]/20 transition"
            >
              <Upload className="h-4 w-4" />
              Upload File
            </button>
            <button
              type="button"
              onClick={() => navigate('/notes?new=1')}
              className="flex items-center gap-1.5 rounded-xl border border-[#35D5F2]/25 px-3.5 py-2 text-xs sm:text-sm font-medium hover:bg-slate-800/40 transition"
            >
              <FileText className="h-4 w-4 text-[#35D5F2]" />
              Create Note
            </button>
            <button
              type="button"
              onClick={() => navigate('/formulas?new=1')}
              className="flex items-center gap-1.5 rounded-xl border border-[#D6B46A]/35 bg-[#D6B46A]/10 px-3.5 py-2 text-xs sm:text-sm font-medium text-[#D6B46A] hover:bg-[#D6B46A]/20 transition"
            >
              <FunctionSquare className="h-4 w-4" />
              Save Formula
            </button>
            <button
              type="button"
              onClick={() => navigate('/workspace')}
              className="flex items-center gap-1.5 rounded-xl border border-slate-600/40 px-3.5 py-2 text-xs sm:text-sm font-medium hover:border-[#35D5F2]/40 transition"
            >
              <Compass className="h-4 w-4 text-[#D6B46A]" />
              Open Workspace
            </button>
          </div>
        </div>
      </section>

      {/* 6 Statistics Cards */}
      <section className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
        {[
          {
            label: 'Total Stories',
            value: stats.stories,
            icon: BookOpen,
            accent: 'text-[#35D5F2]',
            to: '/stories',
          },
          {
            label: 'Total Files',
            value: stats.files,
            icon: FolderOpen,
            accent: 'text-[#2979FF]',
            to: '/files',
          },
          {
            label: 'Total Notes',
            value: stats.notes,
            icon: FileText,
            accent: 'text-emerald-400',
            to: '/notes',
          },
          {
            label: 'Math Formulas',
            value: stats.formulas,
            icon: FunctionSquare,
            accent: 'text-[#D6B46A]',
            to: '/formulas',
          },
          {
            label: 'Favourite Items',
            value: stats.favourites,
            icon: Star,
            accent: 'text-amber-400',
            to: '/favourites',
          },
          {
            label: 'Storage Used',
            value: formatBytes(storageSummary.usedBytes),
            icon: HardDrive,
            accent: 'text-violet-400',
            to: '/settings',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => navigate(card.to)}
              className="math-card math-card-hover rounded-2xl p-4 text-left flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-xs text-slate-400 font-medium">{card.label}</span>
                <Icon className={`h-4 w-4 ${card.accent}`} />
              </div>
              <div className="font-display text-2xl font-bold tracking-tight">
                {loading ? <span className="inline-block h-7 w-14 rounded bg-slate-700/40 animate-pulse" /> : card.value}
              </div>
            </button>
          );
        })}
      </section>

      {/* Cloud Storage Meter on Dashboard */}
      <StorageMeterCard
        summary={storageSummary}
        compact
        refreshing={storageLoading}
        onRefresh={() => refreshStorage()}
        onManageClick={() => navigate('/settings')}
      />

      {/* Middle Row: 3D Visualization + Daily Inspiration */}
      <section className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 math-card rounded-2xl p-5">
          <Polyhedron3D />
        </div>

        <div className="lg:col-span-7 math-card rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-xs font-mono uppercase tracking-wider text-[#D6B46A]">
                Daily Mathematical Inspiration
              </span>
              <blockquote className="mt-2 font-display text-lg sm:text-xl font-medium leading-snug">
                “{inspiration.quote}”
              </blockquote>
              <p className="mt-1 text-xs text-slate-400">— {inspiration.author}</p>
            </div>
            <button
              type="button"
              onClick={() => setInspirationOffset((o) => o + 1)}
              title="Next mathematical insight"
              className="rounded-xl border border-[#D6B46A]/30 p-2 text-[#D6B46A] hover:bg-[#D6B46A]/15 transition shrink-0"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>

          <div className="rounded-xl border border-[#35D5F2]/20 bg-slate-950/45 px-4 py-3 overflow-x-auto">
            <KatexBlock latex={inspiration.formula} displayMode />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-300">
            <p className="leading-relaxed text-slate-400">{inspiration.fact}</p>
            <button
              type="button"
              onClick={() => navigate('/graph')}
              className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-[#35D5F2]/30 px-3 py-1.5 font-medium text-[#35D5F2] hover:bg-[#35D5F2]/15 transition"
            >
              <GitBranch className="h-3.5 w-3.5" />
              Explore Knowledge Graph
            </button>
          </div>
        </div>
      </section>

      {/* Bottom Row: Recently Added + Continue Reading + Knowledge Activity */}
      <section className="grid lg:grid-cols-3 gap-5">
        {/* A. Recently Added */}
        <div className="math-card rounded-2xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold">Recently Added</h2>
            <span className="text-xs font-mono text-[#35D5F2]">Latest</span>
          </div>
          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 rounded-xl bg-slate-800/40 animate-pulse" />
              ))}
            </div>
          ) : recentlyAdded.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">
              Your universe awaits — create a story, note, or upload a file!
            </p>
          ) : (
            <div className="space-y-2">
              {recentlyAdded.map((item) => (
                <button
                  key={`${item.type}-${item.id}`}
                  type="button"
                  onClick={() => openItem(item)}
                  className="w-full flex items-center justify-between gap-3 rounded-xl border border-transparent hover:border-[#35D5F2]/25 hover:bg-slate-900/40 px-3 py-2.5 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{item.title}</div>
                    <div className="text-xs text-slate-400 truncate">{item.subtitle}</div>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500 shrink-0">
                    {formatRelativeDate(item.timestamp)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* B. Continue Reading */}
        <div className="math-card rounded-2xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold">Continue Reading</h2>
            <button
              type="button"
              onClick={() => navigate('/recent')}
              className="text-xs text-[#35D5F2] hover:underline flex items-center gap-0.5"
            >
              All <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>
          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 rounded-xl bg-slate-800/40 animate-pulse" />
              ))}
            </div>
          ) : continueReading.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">
              Open any story, PDF, or note to resume reading right from here.
            </p>
          ) : (
            <div className="space-y-2">
              {continueReading.map((item) => (
                <button
                  key={`read-${item.type}-${item.id}`}
                  type="button"
                  onClick={() => openItem(item)}
                  className="w-full flex items-center justify-between gap-3 rounded-xl border border-[#35D5F2]/10 bg-slate-900/25 hover:border-[#35D5F2]/35 px-3 py-2.5 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{item.title}</div>
                    <div className="text-xs text-slate-400 truncate">{item.subtitle}</div>
                  </div>
                  <span className="text-[11px] font-mono text-[#D6B46A] shrink-0">
                    {formatRelativeDate(item.timestamp)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* D. Knowledge Activity */}
        <div className="math-card rounded-2xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#35D5F2]" />
              Knowledge Activity
            </h2>
            <button
              type="button"
              onClick={() => navigate('/timeline')}
              className="text-xs text-[#35D5F2] hover:underline flex items-center gap-0.5"
            >
              Timeline <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>
          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-10 rounded-xl bg-slate-800/40 animate-pulse" />
              ))}
            </div>
          ) : activities.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">
              Every creation, upload, edit, and export appears on your timeline.
            </p>
          ) : (
            <div className="space-y-3 border-l border-[#35D5F2]/25 pl-3.5 ml-1">
              {activities.map((act) => (
                <div key={act.id} className="relative">
                  <span className="absolute -left-[19px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#35D5F2] ring-4 ring-[#071426]" />
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-medium truncate">
                      <span className="capitalize text-[#D6B46A]">{act.action}</span>{' '}
                      {act.entity_title}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 shrink-0">
                      {formatRelativeDate(act.created_at)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 capitalize">
                    {act.entity_type.replace('_', ' ')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
