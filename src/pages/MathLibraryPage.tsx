import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BookOpenCheck,
  Edit3,
  Plus,
  Search,
  Sigma,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatRelativeDate, logActivity, markItemViewed, parseTagsInput } from '../lib/activity';
import {
  MATH_ENTRY_TYPES,
  MATH_SUBJECTS,
  type MathEntry,
  type MathEntryType,
  type MathSubject,
} from '../types/database';
import { KatexBlock, MathMarkdown } from '../components/math/KatexRenderer';

export const MathLibraryPage: React.FC = () => {
  const { user } = useAuth();
  const { notify, confirm } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [entries, setEntries] = useState<MathEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSubject, setSelectedSubject] = useState<string>('All');
  const [selectedType, setSelectedType] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeEntry, setActiveEntry] = useState<MathEntry | null>(null);

  // Modal editor
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<MathSubject>('Calculus');
  const [entryType, setEntryType] = useState<MathEntryType>('Theorem');
  const [statementLatex, setStatementLatex] = useState('');
  const [proofOrNotes, setProofOrNotes] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [saving, setSaving] = useState(false);

  const loadEntries = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('math_entries')
      .select('*')
      .eq('user_id', user.id)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false });

    if (error) notify('Failed to load library', error.message, 'error');
    else setEntries((data ?? []) as MathEntry[]);
    setLoading(false);
  }, [user, notify]);

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  const openEntryReader = useCallback(
    (entry: MathEntry) => {
      setActiveEntry(entry);
      if (user) {
        markItemViewed({
          userId: user.id,
          entityType: 'math_entry',
          entityId: entry.id,
          entityTitle: entry.title,
        });
      }
    },
    [user]
  );

  useEffect(() => {
    if (loading) return;
    const openId = searchParams.get('open');
    if (openId) {
      const target = entries.find((e) => e.id === openId);
      if (target) {
        openEntryReader(target);
        setSearchParams({}, { replace: true });
      }
    }
  }, [loading, entries, searchParams, setSearchParams, openEntryReader]);

  const openCreateModal = () => {
    setEditingId(null);
    setTitle('');
    setSubject(selectedSubject !== 'All' ? (selectedSubject as MathSubject) : 'Calculus');
    setEntryType(selectedType !== 'All' ? (selectedType as MathEntryType) : 'Theorem');
    setStatementLatex('');
    setProofOrNotes('');
    setTagsRaw('');
    setEditorOpen(true);
  };

  const openEditModal = (entry: MathEntry) => {
    setEditingId(entry.id);
    setTitle(entry.title);
    setSubject(entry.subject);
    setEntryType(entry.entry_type);
    setStatementLatex(entry.statement_latex);
    setProofOrNotes(entry.proof_or_notes);
    setTagsRaw((entry.tags ?? []).join(', '));
    setEditorOpen(true);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;
    setSaving(true);
    const tags = parseTagsInput(tagsRaw);

    try {
      if (editingId) {
        const { data, error } = await supabase
          .from('math_entries')
          .update({
            title: title.trim(),
            subject,
            entry_type: entryType,
            statement_latex: statementLatex,
            proof_or_notes: proofOrNotes,
            tags,
          })
          .eq('id', editingId)
          .eq('user_id', user.id)
          .select()
          .single();
        if (error || !data) throw error ?? new Error('Update failed');
        const updated = data as MathEntry;
        setEntries((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        if (activeEntry?.id === updated.id) setActiveEntry(updated);
        await logActivity({
          userId: user.id,
          action: 'updated',
          entityType: 'math_entry',
          entityId: updated.id,
          entityTitle: updated.title,
        });
        notify('Updated entry', `"${updated.title}" saved.`, 'success');
      } else {
        const { data, error } = await supabase
          .from('math_entries')
          .insert({
            user_id: user.id,
            title: title.trim(),
            subject,
            entry_type: entryType,
            statement_latex: statementLatex,
            proof_or_notes: proofOrNotes,
            tags,
          })
          .select()
          .single();
        if (error || !data) throw error ?? new Error('Insert failed');
        const created = data as MathEntry;
        setEntries((prev) => [created, ...prev]);
        setActiveEntry(created);
        await logActivity({
          userId: user.id,
          action: 'created',
          entityType: 'math_entry',
          entityId: created.id,
          entityTitle: created.title,
        });
        notify('Saved to Mathematics Library', `"${created.title}" added.`, 'success');
      }
      setEditorOpen(false);
    } catch (err) {
      notify('Save failed', err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleFavourite = async (entry: MathEntry) => {
    if (!user) return;
    const nextFav = !entry.is_favourite;
    const { error } = await supabase
      .from('math_entries')
      .update({ is_favourite: nextFav })
      .eq('id', entry.id)
      .eq('user_id', user.id);
    if (!error) {
      setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, is_favourite: nextFav } : e)));
      if (activeEntry?.id === entry.id) setActiveEntry({ ...activeEntry, is_favourite: nextFav });
    }
  };

  const moveToTrash = async (entry: MathEntry) => {
    if (!user) return;
    const ok = await confirm({
      title: 'Move entry to Trash?',
      message: `"${entry.title}" will be moved to Trash.`,
      confirmLabel: 'Move to Trash',
    });
    if (!ok) return;

    const { error } = await supabase
      .from('math_entries')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', entry.id)
      .eq('user_id', user.id);
    if (!error) {
      setEntries((prev) => prev.filter((e) => e.id !== entry.id));
      if (activeEntry?.id === entry.id) setActiveEntry(null);
      notify('Moved to Trash', `"${entry.title}" moved to Recycle Bin.`, 'info');
    }
  };

  const subjectCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const entry of entries) {
      counts[entry.subject] = (counts[entry.subject] ?? 0) + 1;
    }
    return counts;
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (selectedSubject !== 'All' && e.subject !== selectedSubject) return false;
      if (selectedType !== 'All' && e.entry_type !== selectedType) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.statement_latex.toLowerCase().includes(q) ||
        e.proof_or_notes.toLowerCase().includes(q) ||
        e.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [entries, selectedSubject, selectedType, searchQuery]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Sigma className="h-6 w-6 text-[#D6B46A]" />
            Mathematics Library
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            14 mathematical disciplines • Theorems, Definitions, Proofs, Problems, Solutions & Concepts
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2979FF] to-[#35D5F2] px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/20"
        >
          <Plus className="h-4 w-4" />
          Add Mathematical Entry
        </button>
      </div>

      {/* Subject Pills */}
      <div className="flex gap-2 overflow-x-auto pb-2">
        <button
          type="button"
          onClick={() => setSelectedSubject('All')}
          className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium border transition ${
            selectedSubject === 'All'
              ? 'bg-[#2979FF] border-[#35D5F2]/50 text-white'
              : 'math-card border-[#35D5F2]/15 text-slate-300 hover:border-[#35D5F2]/40'
          }`}
        >
          All Subjects ({entries.length})
        </button>
        {MATH_SUBJECTS.map((subj) => (
          <button
            key={subj}
            type="button"
            onClick={() => setSelectedSubject(subj)}
            className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium border transition ${
              selectedSubject === subj
                ? 'bg-[#2979FF] border-[#35D5F2]/50 text-white'
                : 'math-card border-[#35D5F2]/15 text-slate-300 hover:border-[#35D5F2]/40'
            }`}
          >
            {subj} {subjectCounts[subj] ? `(${subjectCounts[subj]})` : ''}
          </button>
        ))}
      </div>

      {/* Search & Type Filters */}
      <div className="math-card rounded-2xl p-3.5 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search theorems, proofs, LaTeX, or tags..."
            className="w-full rounded-xl border border-[#35D5F2]/20 bg-slate-950/45 pl-10 pr-4 py-2 text-sm focus:outline-none"
          />
        </div>
        <select
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value)}
          className="rounded-xl border border-[#35D5F2]/20 bg-slate-950/75 px-3 py-2 text-xs sm:text-sm"
        >
          <option value="All">All Entry Types</option>
          {MATH_ENTRY_TYPES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      {/* Split Reader & List */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 space-y-2.5">
          {loading ? (
            <div className="h-28 math-card rounded-2xl animate-pulse" />
          ) : filteredEntries.length === 0 ? (
            <div className="math-card rounded-2xl p-8 text-center space-y-2">
              <BookOpenCheck className="h-9 w-9 text-[#D6B46A]/60 mx-auto" />
              <div className="font-semibold text-sm">No entries in {selectedSubject}</div>
              <p className="text-xs text-slate-400">
                Save your own theorems, definitions, proofs, and worked problems with full LaTeX typography.
              </p>
            </div>
          ) : (
            filteredEntries.map((entry) => (
              <div
                key={entry.id}
                onClick={() => openEntryReader(entry)}
                className={`math-card rounded-2xl p-4 cursor-pointer border transition ${
                  activeEntry?.id === entry.id
                    ? 'border-[#D6B46A] bg-[#D6B46A]/10'
                    : 'border-[#35D5F2]/15 hover:border-[#35D5F2]/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                      <span className="rounded-md bg-[#2979FF]/20 px-2 py-0.5 text-[#35D5F2]">
                        {entry.subject}
                      </span>
                      <span className="rounded-md bg-[#D6B46A]/20 px-2 py-0.5 text-[#D6B46A]">
                        {entry.entry_type}
                      </span>
                    </div>
                    <h3 className="font-display font-semibold text-base mt-1.5">{entry.title}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavourite(entry);
                    }}
                    className="text-slate-400 hover:text-amber-400"
                  >
                    <Star className={`h-4 w-4 ${entry.is_favourite ? 'fill-amber-400 text-amber-400' : ''}`} />
                  </button>
                </div>
                {entry.statement_latex && (
                  <div className="mt-2 rounded-lg bg-slate-950/45 px-3 py-2 text-xs overflow-x-auto">
                    <KatexBlock latex={entry.statement_latex} />
                  </div>
                )}
                <div className="mt-2 text-[11px] font-mono text-slate-500">
                  Updated {formatRelativeDate(entry.updated_at)}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Dedicated Mathematical Reading Interface */}
        <div className="lg:col-span-7">
          {!activeEntry ? (
            <div className="math-card rounded-2xl p-10 text-center space-y-2">
              <Sigma className="h-10 w-10 text-[#35D5F2]/50 mx-auto" />
              <div className="font-display text-lg font-semibold">Mathematical Reading Chamber</div>
              <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
                Select any theorem, proof, or problem on the left to inspect its formatted LaTeX statement and rigorous derivation.
              </p>
            </div>
          ) : (
            <article className="math-card rounded-3xl p-5 sm:p-7 border border-[#D6B46A]/30 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#35D5F2]/15">
                <div>
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <span className="rounded-lg bg-[#2979FF]/20 px-2.5 py-0.5 text-[#35D5F2]">
                      {activeEntry.subject}
                    </span>
                    <span className="rounded-lg bg-[#D6B46A]/20 px-2.5 py-0.5 text-[#D6B46A]">
                      {activeEntry.entry_type}
                    </span>
                  </div>
                  <h2 className="mt-2 font-display text-2xl font-bold">{activeEntry.title}</h2>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => toggleFavourite(activeEntry)}
                    className="rounded-xl border border-[#35D5F2]/25 p-2 hover:text-amber-400"
                  >
                    <Star className={`h-4 w-4 ${activeEntry.is_favourite ? 'fill-amber-400 text-amber-400' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(activeEntry)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#35D5F2]/25 px-3 py-2 text-xs font-medium hover:bg-[#2979FF]/15"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => moveToTrash(activeEntry)}
                    className="rounded-xl border border-rose-500/30 p-2 text-rose-400 hover:bg-rose-500/15"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {activeEntry.statement_latex && (
                <div className="rounded-2xl border-l-4 border-[#D6B46A] bg-slate-950/55 p-4 sm:p-5 overflow-x-auto">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#D6B46A] mb-2">
                    FORMAL STATEMENT
                  </div>
                  <KatexBlock latex={activeEntry.statement_latex} displayMode />
                </div>
              )}

              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#35D5F2] mb-2">
                  PROOF, DERIVATION & NOTES
                </div>
                {activeEntry.proof_or_notes ? (
                  <MathMarkdown content={activeEntry.proof_or_notes} />
                ) : (
                  <p className="text-sm text-slate-400 italic">No derivation notes added yet.</p>
                )}
              </div>

              {activeEntry.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#35D5F2]/10">
                  {activeEntry.tags.map((t) => (
                    <span
                      key={t}
                      className="rounded-lg bg-[#2979FF]/15 px-2.5 py-0.5 text-xs text-[#35D5F2]"
                    >
                      #{t}
                    </span>
                  ))}
                </div>
              )}
            </article>
          )}
        </div>
      </div>

      {/* Add/Edit Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveEntry}
            className="math-panel w-full max-w-2xl rounded-3xl p-5 sm:p-6 border border-[#35D5F2]/30 space-y-4 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">
                {editingId ? 'Edit Mathematical Entry' : 'New Mathematical Entry'}
              </h3>
              <button type="button" onClick={() => setEditorOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Subject</label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value as MathSubject)}
                  className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/75 px-3 py-2 text-sm"
                >
                  {MATH_SUBJECTS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Entry Type</label>
                <select
                  value={entryType}
                  onChange={(e) => setEntryType(e.target.value as MathEntryType)}
                  className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/75 px-3 py-2 text-sm"
                >
                  {MATH_ENTRY_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Fundamental Theorem of Calculus"
                className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 px-3.5 py-2 text-sm focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Formal Statement (LaTeX)</label>
              <textarea
                rows={3}
                value={statementLatex}
                onChange={(e) => setStatementLatex(e.target.value)}
                placeholder="\int_a^b f(x)\,dx = F(b) - F(a)"
                className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 px-3.5 py-2 text-sm font-mono focus:outline-none"
              />
              {statementLatex.trim() && (
                <div className="mt-2 rounded-xl border border-[#35D5F2]/15 bg-slate-950/60 p-3 overflow-x-auto">
                  <KatexBlock latex={statementLatex} displayMode />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Proof, Solution & Intuition (Markdown + $LaTeX$)
              </label>
              <textarea
                rows={6}
                value={proofOrNotes}
                onChange={(e) => setProofOrNotes(e.target.value)}
                placeholder="Write proof steps, examples, and edge conditions..."
                className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 px-3.5 py-2 text-sm font-mono focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Tags (comma separated)</label>
              <input
                type="text"
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                placeholder="riemann, integration, core"
                className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 px-3.5 py-2 text-sm focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditorOpen(false)} className="rounded-xl px-4 py-2 text-sm">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#2979FF] px-5 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Entry'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
