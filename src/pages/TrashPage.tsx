import React, { useCallback, useEffect, useState } from 'react';
import { Flame, RotateCcw, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useStorage } from '../context/StorageContext';
import { useToast } from '../context/ToastContext';
import { logActivity } from '../lib/activity';
import { deleteStoredObjects } from '../lib/storage';
import type { EntityType, StorageProviderKind } from '../types/database';

interface TrashedItem {
  id: string;
  type: EntityType;
  title: string;
  subtitle: string;
  deleted_at: string;
  storage_path?: string;
  storage_provider?: StorageProviderKind;
  storage_bucket?: string;
  cover_path?: string | null;
  cover_provider?: StorageProviderKind;
}

const TABLE_MAP: Record<EntityType, string> = {
  story: 'stories',
  file: 'files',
  note: 'notes',
  formula: 'formulas',
  math_entry: 'math_entries',
};

export const TrashPage: React.FC = () => {
  const { user } = useAuth();
  const { refreshStorage } = useStorage();
  const { notify, confirm } = useToast();

  const [items, setItems] = useState<TrashedItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadTrash = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const [stories, files, notes, formulas, math] = await Promise.all([
      supabase.from('stories').select('id, title, category, deleted_at, cover_path, cover_provider').eq('user_id', user.id).not('deleted_at', 'is', null),
      supabase.from('files').select('id, name, extension, deleted_at, storage_path, storage_provider, storage_bucket').eq('user_id', user.id).not('deleted_at', 'is', null),
      supabase.from('notes').select('id, title, template, deleted_at').eq('user_id', user.id).not('deleted_at', 'is', null),
      supabase.from('formulas').select('id, name, subject, deleted_at').eq('user_id', user.id).not('deleted_at', 'is', null),
      supabase.from('math_entries').select('id, title, subject, deleted_at').eq('user_id', user.id).not('deleted_at', 'is', null),
    ]);

    const merged: TrashedItem[] = [
      ...(stories.data ?? []).map((s) => ({
        id: s.id,
        type: 'story' as const,
        title: s.title,
        subtitle: `Story • ${s.category}`,
        deleted_at: s.deleted_at!,
        cover_path: s.cover_path,
        cover_provider: (s.cover_provider as StorageProviderKind | undefined) ?? 'supabase',
      })),
      ...(files.data ?? []).map((f) => ({
        id: f.id,
        type: 'file' as const,
        title: f.name,
        subtitle: `File • ${f.extension.toUpperCase()}`,
        deleted_at: f.deleted_at!,
        storage_path: f.storage_path,
        storage_provider: (f.storage_provider as StorageProviderKind | undefined) ?? 'supabase',
        storage_bucket: f.storage_bucket || 'vault-files',
      })),
      ...(notes.data ?? []).map((n) => ({
        id: n.id,
        type: 'note' as const,
        title: n.title,
        subtitle: `Note • ${n.template}`,
        deleted_at: n.deleted_at!,
      })),
      ...(formulas.data ?? []).map((fm) => ({
        id: fm.id,
        type: 'formula' as const,
        title: fm.name,
        subtitle: `Formula • ${fm.subject}`,
        deleted_at: fm.deleted_at!,
      })),
      ...(math.data ?? []).map((m) => ({
        id: m.id,
        type: 'math_entry' as const,
        title: m.title,
        subtitle: `Math • ${m.subject}`,
        deleted_at: m.deleted_at!,
      })),
    ].sort((a, b) => new Date(b.deleted_at).getTime() - new Date(a.deleted_at).getTime());

    setItems(merged);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadTrash();
  }, [loadTrash]);

  const handleRestore = async (item: TrashedItem) => {
    if (!user) return;
    const { error } = await supabase
      .from(TABLE_MAP[item.type])
      .update({ deleted_at: null })
      .eq('id', item.id)
      .eq('user_id', user.id);

    if (error) {
      notify('Restore failed', error.message, 'error');
      return;
    }
    await logActivity({
      userId: user.id,
      action: 'restored',
      entityType: item.type,
      entityId: item.id,
      entityTitle: item.title,
    });
    setItems((prev) => prev.filter((x) => !(x.id === item.id && x.type === item.type)));
    notify('Restored', `"${item.title}" is back in your library.`, 'success');
  };

  const destroyStorageObject = async (item: TrashedItem) => {
    const targets: Array<{ provider?: StorageProviderKind; bucket?: string; storagePath: string }> = [];
    if (item.type === 'file' && item.storage_path) {
      targets.push({
        provider: item.storage_provider ?? 'supabase',
        bucket: item.storage_bucket || 'vault-files',
        storagePath: item.storage_path,
      });
    }
    if (item.type === 'story' && item.cover_path) {
      targets.push({
        provider: item.cover_provider ?? 'supabase',
        bucket: 'story-covers',
        storagePath: item.cover_path,
      });
    }
    await deleteStoredObjects(targets);
  };

  const handlePermanentDelete = async (item: TrashedItem) => {
    if (!user) return;
    const ok = await confirm({
      title: 'Permanently delete item?',
      message: `"${item.title}" and any cloud file attached to it will be erased forever. This cannot be undone.`,
      confirmLabel: 'Delete Permanently',
      dangerous: true,
    });
    if (!ok) return;

    await destroyStorageObject(item);
    const { error } = await supabase
      .from(TABLE_MAP[item.type])
      .delete()
      .eq('id', item.id)
      .eq('user_id', user.id);

    if (error) {
      notify('Delete failed', error.message, 'error');
      return;
    }
    setItems((prev) => prev.filter((x) => !(x.id === item.id && x.type === item.type)));
    await refreshStorage();
    notify('Permanently deleted', `"${item.title}" removed.`, 'info');
  };

  const handleEmptyTrash = async () => {
    if (!user || items.length === 0) return;
    const ok = await confirm({
      title: 'Empty entire Recycle Bin?',
      message: `All ${items.length} trashed items and their cloud files will be permanently erased. This cannot be undone.`,
      confirmLabel: 'Empty Recycle Bin',
      dangerous: true,
    });
    if (!ok) return;

    const targets: Array<{ provider?: StorageProviderKind; bucket?: string; storagePath: string }> = [
      ...items
        .filter((i) => i.type === 'file' && i.storage_path)
        .map((i) => ({
          provider: i.storage_provider ?? 'supabase',
          bucket: i.storage_bucket || 'vault-files',
          storagePath: i.storage_path!,
        })),
      ...items
        .filter((i) => i.type === 'story' && i.cover_path)
        .map((i) => ({
          provider: i.cover_provider ?? 'supabase',
          bucket: 'story-covers',
          storagePath: i.cover_path!,
        })),
    ];
    if (targets.length > 0) await deleteStoredObjects(targets);

    await Promise.all(
      (Object.values(TABLE_MAP) as string[]).map((tbl) =>
        supabase.from(tbl).delete().eq('user_id', user.id).not('deleted_at', 'is', null)
      )
    );

    setItems([]);
    await refreshStorage();
    notify('Recycle Bin emptied', 'All trashed items permanently erased.', 'info');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Trash2 className="h-6 w-6 text-rose-400" />
            Trash / Recycle Bin
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Safely recover deleted items or permanently purge them from cloud storage
          </p>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={handleEmptyTrash}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-rose-500"
          >
            <Flame className="h-4 w-4" />
            Empty Recycle Bin
          </button>
        )}
      </div>

      {loading ? (
        <div className="h-28 math-card rounded-2xl animate-pulse" />
      ) : items.length === 0 ? (
        <div className="math-card rounded-2xl p-10 text-center text-sm text-slate-400">
          Recycle Bin is empty. Deleted items stay recoverable here until permanently removed.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <div
              key={`${item.type}-${item.id}`}
              className="math-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="font-semibold text-sm truncate">{item.title}</div>
                <div className="text-xs text-slate-400">
                  {item.subtitle} • Deleted on {new Date(item.deleted_at).toLocaleString()}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleRestore(item)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#35D5F2]/35 px-3 py-1.5 text-xs font-medium text-[#35D5F2] hover:bg-[#35D5F2]/15"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore
                </button>
                <button
                  type="button"
                  onClick={() => handlePermanentDelete(item)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 px-3 py-1.5 text-xs font-medium text-rose-400 hover:bg-rose-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Forever
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
