import React, { useEffect, useState } from 'react';
import { History, RotateCcw, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { formatRelativeDate } from '../../lib/activity';
import type { ItemVersion } from '../../types/database';

interface VersionHistoryModalProps {
  open: boolean;
  onClose: () => void;
  itemType: 'story' | 'note';
  itemId: string | null;
  onRestoreVersion: (version: ItemVersion) => Promise<void>;
}

export const VersionHistoryModal: React.FC<VersionHistoryModalProps> = ({
  open,
  onClose,
  itemType,
  itemId,
  onRestoreVersion,
}) => {
  const { user } = useAuth();
  const [versions, setVersions] = useState<ItemVersion[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<ItemVersion | null>(null);

  useEffect(() => {
    if (!open || !user || !itemId) return;
    let active = true;
    setLoading(true);
    supabase
      .from('item_versions')
      .select('*')
      .eq('user_id', user.id)
      .eq('item_type', itemType)
      .eq('item_id', itemId)
      .order('created_at', { ascending: false })
      .limit(25)
      .then(({ data }) => {
        if (!active) return;
        const list = (data ?? []) as ItemVersion[];
        setVersions(list);
        setSelected(list[0] ?? null);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, user, itemType, itemId]);

  if (!open || !itemId) return null;

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="math-panel w-full max-w-3xl rounded-2xl border border-[#35D5F2]/30 shadow-2xl overflow-hidden flex flex-col max-h-[85dvh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#35D5F2]/15">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-[#D6B46A]" />
            <h3 className="font-display font-semibold">Version History</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-hidden grid sm:grid-cols-12">
          <div className="sm:col-span-5 border-b sm:border-b-0 sm:border-r border-[#35D5F2]/15 overflow-y-auto p-3 space-y-1.5">
            {loading ? (
              <div className="text-xs text-slate-400 p-4">Loading snapshots...</div>
            ) : versions.length === 0 ? (
              <div className="text-xs text-slate-400 p-4">
                No snapshots recorded yet. Snapshots are created whenever you save changes.
              </div>
            ) : (
              versions.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelected(v)}
                  className={`w-full rounded-xl px-3 py-2.5 text-left transition ${
                    selected?.id === v.id
                      ? 'bg-[#2979FF]/20 border border-[#35D5F2]/35'
                      : 'hover:bg-slate-800/40 border border-transparent'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>Version #{v.version_number}</span>
                    <span className="font-mono text-slate-400">{formatRelativeDate(v.created_at)}</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-400 truncate">{v.title}</div>
                </button>
              ))
            )}
          </div>

          <div className="sm:col-span-7 flex flex-col overflow-hidden p-4">
            {selected ? (
              <>
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#35D5F2]/15">
                  <div>
                    <div className="font-semibold text-sm">{selected.title}</div>
                    <div className="text-xs text-slate-400">
                      Captured {new Date(selected.created_at).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await onRestoreVersion(selected);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2979FF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore This Version
                  </button>
                </div>
                <div className="mt-3 flex-1 overflow-y-auto rounded-xl border border-[#35D5F2]/15 bg-slate-950/45 p-3 text-xs font-mono whitespace-pre-wrap text-slate-300">
                  {selected.content.replace(/<[^>]+>/g, ' ').trim() || '(Empty content)'}
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                Select a version snapshot to preview and restore.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
