import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, Eraser } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatRelativeDate } from '../lib/activity';
import type { EntityType } from '../types/database';

interface RecentRow {
  id: string;
  type: EntityType;
  title: string;
  subtitle: string;
  last_opened_at: string;
}

export const RecentlyViewedPage: React.FC = () => {
  const { user } = useAuth();
  const { notify, confirm } = useToast();
  const navigate = useNavigate();

  const [items, setItems] = useState<RecentRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadRecent = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const [stories, files, notes, formulas, math] = await Promise.all([
      supabase.from('stories').select('id, title, category, last_opened_at').eq('user_id', user.id).is('deleted_at', null).not('last_opened_at', 'is', null),
      supabase.from('files').select('id, name, extension, last_opened_at').eq('user_id', user.id).is('deleted_at', null).not('last_opened_at', 'is', null),
      supabase.from('notes').select('id, title, template, last_opened_at').eq('user_id', user.id).is('deleted_at', null).not('last_opened_at', 'is', null),
      supabase.from('formulas').select('id, name, subject, last_opened_at').eq('user_id', user.id).is('deleted_at', null).not('last_opened_at', 'is', null),
      supabase.from('math_entries').select('id, title, subject, last_opened_at').eq('user_id', user.id).is('deleted_at', null).not('last_opened_at', 'is', null),
    ]);

    const merged: RecentRow[] = [
      ...(stories.data ?? []).map((s) => ({ id: s.id, type: 'story' as const, title: s.title, subtitle: `Story • ${s.category}`, last_opened_at: s.last_opened_at! })),
      ...(files.data ?? []).map((f) => ({ id: f.id, type: 'file' as const, title: f.name, subtitle: `File • ${f.extension.toUpperCase()}`, last_opened_at: f.last_opened_at! })),
      ...(notes.data ?? []).map((n) => ({ id: n.id, type: 'note' as const, title: n.title, subtitle: `Note • ${n.template}`, last_opened_at: n.last_opened_at! })),
      ...(formulas.data ?? []).map((fm) => ({ id: fm.id, type: 'formula' as const, title: fm.name, subtitle: `Formula • ${fm.subject}`, last_opened_at: fm.last_opened_at! })),
      ...(math.data ?? []).map((m) => ({ id: m.id, type: 'math_entry' as const, title: m.title, subtitle: `Math • ${m.subject}`, last_opened_at: m.last_opened_at! })),
    ].sort((a, b) => new Date(b.last_opened_at).getTime() - new Date(a.last_opened_at).getTime());

    setItems(merged);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadRecent();
  }, [loadRecent]);

  const handleClearRecent = async () => {
    if (!user) return;
    const ok = await confirm({
      title: 'Clear recent activity?',
      message: 'This clears your Recently Viewed history across stories, files, notes, formulas, and theorems without deleting any content.',
      confirmLabel: 'Clear History',
    });
    if (!ok) return;

    await Promise.all([
      supabase.from('stories').update({ last_opened_at: null }).eq('user_id', user.id).not('last_opened_at', 'is', null),
      supabase.from('files').update({ last_opened_at: null }).eq('user_id', user.id).not('last_opened_at', 'is', null),
      supabase.from('notes').update({ last_opened_at: null }).eq('user_id', user.id).not('last_opened_at', 'is', null),
      supabase.from('formulas').update({ last_opened_at: null }).eq('user_id', user.id).not('last_opened_at', 'is', null),
      supabase.from('math_entries').update({ last_opened_at: null }).eq('user_id', user.id).not('last_opened_at', 'is', null),
      supabase.from('activity_logs').delete().eq('user_id', user.id).eq('action', 'viewed'),
    ]);

    setItems([]);
    notify('Recent activity cleared', 'Your viewing history has been reset.', 'info');
  };

  const openItem = (item: RecentRow) => {
    if (item.type === 'story') navigate(`/stories?open=${item.id}`);
    else if (item.type === 'file') navigate(`/files?preview=${item.id}`);
    else if (item.type === 'note') navigate(`/notes?open=${item.id}`);
    else if (item.type === 'formula') navigate(`/formulas?q=${encodeURIComponent(item.title)}`);
    else navigate(`/math-library?open=${item.id}`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Clock className="h-6 w-6 text-[#35D5F2]" />
            Recently Viewed
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Jump right back into recently opened stories, documents, notes, and formulas
          </p>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={handleClearRecent}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 px-3.5 py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/15"
          >
            <Eraser className="h-4 w-4" />
            Clear Recent Activity
          </button>
        )}
      </div>

      {loading ? (
        <div className="h-28 math-card rounded-2xl animate-pulse" />
      ) : items.length === 0 ? (
        <div className="math-card rounded-2xl p-10 text-center text-sm text-slate-400">
          No recently viewed items yet. Open any story, file, note, or theorem to track it here.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <button
              key={`${item.type}-${item.id}`}
              type="button"
              onClick={() => openItem(item)}
              className="w-full math-card math-card-hover rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3 text-left"
            >
              <div className="min-w-0">
                <div className="font-semibold text-sm truncate">{item.title}</div>
                <div className="text-xs text-slate-400">{item.subtitle}</div>
              </div>
              <span className="text-xs font-mono text-[#D6B46A] shrink-0">
                {formatRelativeDate(item.last_opened_at)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
