import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, FileText, FolderOpen, FunctionSquare, Sigma, Star } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatRelativeDate } from '../lib/activity';
import type { EntityType } from '../types/database';

interface FavItem {
  id: string;
  type: EntityType;
  title: string;
  subtitle: string;
  updated_at: string;
}

export const FavouritesPage: React.FC = () => {
  const { user } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [items, setItems] = useState<FavItem[]>([]);
  const [filter, setFilter] = useState<'all' | EntityType>('all');
  const [loading, setLoading] = useState(true);

  const loadFavourites = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const [stories, files, notes, formulas, math] = await Promise.all([
      supabase.from('stories').select('id, title, category, updated_at').eq('user_id', user.id).eq('is_favourite', true).is('deleted_at', null),
      supabase.from('files').select('id, name, extension, updated_at').eq('user_id', user.id).eq('is_favourite', true).is('deleted_at', null),
      supabase.from('notes').select('id, title, template, updated_at').eq('user_id', user.id).eq('is_favourite', true).is('deleted_at', null),
      supabase.from('formulas').select('id, name, subject, updated_at').eq('user_id', user.id).eq('is_favourite', true).is('deleted_at', null),
      supabase.from('math_entries').select('id, title, subject, entry_type, updated_at').eq('user_id', user.id).eq('is_favourite', true).is('deleted_at', null),
    ]);

    const merged: FavItem[] = [
      ...(stories.data ?? []).map((s) => ({ id: s.id, type: 'story' as const, title: s.title, subtitle: `Story • ${s.category}`, updated_at: s.updated_at })),
      ...(files.data ?? []).map((f) => ({ id: f.id, type: 'file' as const, title: f.name, subtitle: `File • ${f.extension.toUpperCase()}`, updated_at: f.updated_at })),
      ...(notes.data ?? []).map((n) => ({ id: n.id, type: 'note' as const, title: n.title, subtitle: `Note • ${n.template}`, updated_at: n.updated_at })),
      ...(formulas.data ?? []).map((fm) => ({ id: fm.id, type: 'formula' as const, title: fm.name, subtitle: `Formula • ${fm.subject}`, updated_at: fm.updated_at })),
      ...(math.data ?? []).map((m) => ({ id: m.id, type: 'math_entry' as const, title: m.title, subtitle: `${m.subject} • ${m.entry_type}`, updated_at: m.updated_at })),
    ].sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());

    setItems(merged);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadFavourites();
  }, [loadFavourites]);

  const removeFavourite = async (item: FavItem) => {
    if (!user) return;
    const tableMap: Record<EntityType, string> = {
      story: 'stories',
      file: 'files',
      note: 'notes',
      formula: 'formulas',
      math_entry: 'math_entries',
    };
    const { error } = await supabase
      .from(tableMap[item.type])
      .update({ is_favourite: false })
      .eq('id', item.id)
      .eq('user_id', user.id);
    if (!error) {
      setItems((prev) => prev.filter((x) => !(x.id === item.id && x.type === item.type)));
      notify('Removed from Favourites', item.title, 'info');
    }
  };

  const openItem = (item: FavItem) => {
    if (item.type === 'story') navigate(`/stories?open=${item.id}`);
    else if (item.type === 'file') navigate(`/files?preview=${item.id}`);
    else if (item.type === 'note') navigate(`/notes?open=${item.id}`);
    else if (item.type === 'formula') navigate(`/formulas?q=${encodeURIComponent(item.title)}`);
    else navigate(`/math-library?open=${item.id}`);
  };

  const iconFor = (type: EntityType) => {
    if (type === 'story') return <BookOpen className="h-4 w-4 text-[#35D5F2]" />;
    if (type === 'file') return <FolderOpen className="h-4 w-4 text-[#2979FF]" />;
    if (type === 'note') return <FileText className="h-4 w-4 text-emerald-400" />;
    if (type === 'formula') return <FunctionSquare className="h-4 w-4 text-[#D6B46A]" />;
    return <Sigma className="h-4 w-4 text-violet-400" />;
  };

  const visible = useMemo(
    () => (filter === 'all' ? items : items.filter((i) => i.type === filter)),
    [items, filter]
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Star className="h-6 w-6 text-amber-400 fill-amber-400" />
          Favourites
        </h1>
        <p className="text-xs sm:text-sm text-slate-400">
          Starred stories, files, notes, formulas, and theorems in one unified space
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['all', 'All'],
            ['story', 'Stories'],
            ['file', 'Files'],
            ['note', 'Notes'],
            ['formula', 'Formulas'],
            ['math_entry', 'Math Library'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-xl px-3 py-1.5 text-xs font-medium border transition ${
              filter === key
                ? 'bg-[#2979FF] border-[#35D5F2] text-white'
                : 'math-card border-[#35D5F2]/20 text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-28 math-card rounded-2xl animate-pulse" />
      ) : visible.length === 0 ? (
        <div className="math-card rounded-2xl p-10 text-center text-sm text-slate-400">
          No favourites in this category yet. Click the star icon on any item to pin it here.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {visible.map((item) => (
            <div
              key={`${item.type}-${item.id}`}
              onClick={() => openItem(item)}
              className="math-card math-card-hover rounded-2xl p-4 cursor-pointer flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="rounded-xl bg-slate-950/50 p-2.5 border border-[#35D5F2]/15 shrink-0">
                  {iconFor(item.type)}
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-sm truncate">{item.title}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{item.subtitle}</div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1">
                    Updated {formatRelativeDate(item.updated_at)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeFavourite(item);
                }}
                aria-label="Unfavourite"
                className="p-1 text-amber-400 hover:scale-110 transition"
              >
                <Star className="h-4 w-4 fill-amber-400" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
