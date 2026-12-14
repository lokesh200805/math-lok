import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Check,
  Compass,
  Copy,
  Edit3,
  FunctionSquare,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { logActivity, markItemViewed, parseTagsInput } from '../lib/activity';
import { MATH_SUBJECTS, type Formula } from '../types/database';
import { KatexBlock } from '../components/math/KatexRenderer';

export const FormulasPage: React.FC = () => {
  const { user } = useAuth();
  const { notify, confirm } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [formulas, setFormulas] = useState<Formula[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') ?? '');
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [latex, setLatex] = useState('');
  const [explanation, setExplanation] = useState('');
  const [subject, setSubject] = useState('Calculus');
  const [tagsRaw, setTagsRaw] = useState('');
  const [saving, setSaving] = useState(false);

  const loadFormulas = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('formulas')
      .select('*')
      .eq('user_id', user.id)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false });

    if (error) notify('Failed to load formulas', error.message, 'error');
    else setFormulas((data ?? []) as Formula[]);
    setLoading(false);
  }, [user, notify]);

  useEffect(() => {
    loadFormulas();
  }, [loadFormulas]);

  const openCreateModal = useCallback(() => {
    setEditingId(null);
    setName('');
    setLatex('');
    setExplanation('');
    setSubject('Calculus');
    setTagsRaw('');
    setModalOpen(true);
  }, []);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setSearchParams({}, { replace: true });
      openCreateModal();
    }
  }, [searchParams, setSearchParams, openCreateModal]);

  const openEditModal = (formula: Formula) => {
    setEditingId(formula.id);
    setName(formula.name);
    setLatex(formula.latex);
    setExplanation(formula.explanation);
    setSubject(formula.subject);
    setTagsRaw((formula.tags ?? []).join(', '));
    setModalOpen(true);
    if (user) {
      markItemViewed({
        userId: user.id,
        entityType: 'formula',
        entityId: formula.id,
        entityTitle: formula.name,
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim() || !latex.trim()) return;
    setSaving(true);
    const tags = parseTagsInput(tagsRaw);

    try {
      if (editingId) {
        const { data, error } = await supabase
          .from('formulas')
          .update({ name: name.trim(), latex: latex.trim(), explanation, subject, tags })
          .eq('id', editingId)
          .eq('user_id', user.id)
          .select()
          .single();
        if (error || !data) throw error ?? new Error('Update failed');
        setFormulas((prev) => prev.map((f) => (f.id === editingId ? (data as Formula) : f)));
        notify('Formula updated', `"${name.trim()}" saved.`, 'success');
      } else {
        const { data, error } = await supabase
          .from('formulas')
          .insert({
            user_id: user.id,
            name: name.trim(),
            latex: latex.trim(),
            explanation,
            subject,
            tags,
          })
          .select()
          .single();
        if (error || !data) throw error ?? new Error('Insert failed');
        const created = data as Formula;
        setFormulas((prev) => [created, ...prev]);
        await logActivity({
          userId: user.id,
          action: 'created',
          entityType: 'formula',
          entityId: created.id,
          entityTitle: created.name,
        });
        notify('Formula saved to Vault', `"${created.name}" added.`, 'success');
      }
      setModalOpen(false);
    } catch (err) {
      notify('Save failed', err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyLatex = async (formula: Formula) => {
    await navigator.clipboard.writeText(formula.latex);
    setCopiedId(formula.id);
    setTimeout(() => setCopiedId(null), 1600);
    notify('LaTeX copied', `${formula.name} copied to clipboard.`, 'info');
  };

  const handleToggleFav = async (formula: Formula) => {
    if (!user) return;
    const nextFav = !formula.is_favourite;
    const { error } = await supabase
      .from('formulas')
      .update({ is_favourite: nextFav })
      .eq('id', formula.id)
      .eq('user_id', user.id);
    if (!error) {
      setFormulas((prev) => prev.map((f) => (f.id === formula.id ? { ...f, is_favourite: nextFav } : f)));
    }
  };

  const handleTrash = async (formula: Formula) => {
    if (!user) return;
    const ok = await confirm({
      title: 'Move formula to Trash?',
      message: `"${formula.name}" will move to the Recycle Bin.`,
      confirmLabel: 'Move to Trash',
    });
    if (!ok) return;

    const { error } = await supabase
      .from('formulas')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', formula.id)
      .eq('user_id', user.id);

    if (!error) {
      setFormulas((prev) => prev.filter((f) => f.id !== formula.id));
      notify('Moved to Trash', `"${formula.name}" moved to Recycle Bin.`, 'info');
    }
  };

  const filteredFormulas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return formulas.filter((f) => {
      if (subjectFilter !== 'All' && f.subject !== subjectFilter) return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.latex.toLowerCase().includes(q) ||
        f.explanation.toLowerCase().includes(q) ||
        f.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [formulas, searchQuery, subjectFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <FunctionSquare className="h-6 w-6 text-[#D6B46A]" />
            Formula Collection
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            KaTeX-rendered Formula Vault organized by mathematical discipline
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2979FF] to-[#35D5F2] px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/20"
        >
          <Plus className="h-4 w-4" />
          Save Formula
        </button>
      </div>

      {/* Filters */}
      <div className="math-card rounded-2xl p-3.5 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search formulas by name, symbol, or explanation..."
            className="w-full rounded-xl border border-[#35D5F2]/20 bg-slate-950/45 pl-10 pr-4 py-2 text-sm focus:outline-none"
          />
        </div>
        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="rounded-xl border border-[#35D5F2]/20 bg-slate-950/75 px-3 py-2 text-xs sm:text-sm"
        >
          <option value="All">All Subjects</option>
          {MATH_SUBJECTS.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
          <option value="Physics">Physics</option>
          <option value="Computer Science">Computer Science</option>
        </select>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 math-card rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : filteredFormulas.length === 0 ? (
        <div className="math-card rounded-2xl p-10 text-center space-y-2">
          <FunctionSquare className="h-10 w-10 text-[#D6B46A]/60 mx-auto" />
          <div className="font-semibold">No formulas found</div>
          <p className="text-xs text-slate-400">Add a formula with LaTeX syntax to store it in your vault.</p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredFormulas.map((formula) => (
            <div
              key={formula.id}
              className="math-card math-card-hover rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#35D5F2]">
                      {formula.subject}
                    </span>
                    <h3 className="font-display font-semibold text-base mt-0.5">{formula.name}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleFav(formula)}
                    className="text-slate-400 hover:text-amber-400"
                  >
                    <Star className={`h-4 w-4 ${formula.is_favourite ? 'fill-amber-400 text-amber-400' : ''}`} />
                  </button>
                </div>

                <div className="rounded-xl border border-[#35D5F2]/20 bg-slate-950/55 px-3 py-3 overflow-x-auto text-center">
                  <KatexBlock latex={formula.latex} displayMode />
                </div>

                {formula.explanation && (
                  <p className="text-xs text-slate-400 leading-relaxed">{formula.explanation}</p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#35D5F2]/10">
                <button
                  type="button"
                  onClick={() => handleCopyLatex(formula)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#35D5F2]/25 px-2.5 py-1 text-xs font-medium text-[#35D5F2] hover:bg-[#35D5F2]/15"
                >
                  {copiedId === formula.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedId === formula.id ? 'Copied' : 'Copy LaTeX'}
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title="Open in Mathematical Workspace"
                    onClick={() => navigate(`/workspace?latex=${encodeURIComponent(formula.latex)}`)}
                    className="rounded-lg p-1.5 text-[#D6B46A] hover:bg-[#D6B46A]/15"
                  >
                    <Compass className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Edit"
                    onClick={() => openEditModal(formula)}
                    className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800/50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    onClick={() => handleTrash(formula)}
                    className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Save/Edit Formula Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSave}
            className="math-panel w-full max-w-lg rounded-3xl p-5 sm:p-6 border border-[#35D5F2]/30 space-y-4 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">
                {editingId ? 'Edit Formula' : 'Save New Formula'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Formula Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Euler-Lagrange Equation"
                  className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 px-3 py-2 text-sm focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Subject</label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/75 px-3 py-2 text-sm"
                >
                  {MATH_SUBJECTS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                  <option value="Physics">Physics</option>
                  <option value="Computer Science">Computer Science</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">LaTeX Expression</label>
              <textarea
                rows={3}
                required
                value={latex}
                onChange={(e) => setLatex(e.target.value)}
                placeholder="\frac{\partial L}{\partial q} - \frac{d}{dt}\frac{\partial L}{\partial \dot{q}} = 0"
                className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 px-3 py-2 text-sm font-mono focus:outline-none"
              />
              {latex.trim() && (
                <div className="mt-2 rounded-xl border border-[#35D5F2]/20 bg-slate-950/60 p-3 overflow-x-auto">
                  <KatexBlock latex={latex} displayMode />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Explanation & Meaning</label>
              <textarea
                rows={3}
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                placeholder="Explain variables, domain, and intuition..."
                className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 px-3 py-2 text-sm focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Tags (comma separated)</label>
              <input
                type="text"
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                placeholder="variational, mechanics"
                className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 px-3 py-2 text-sm focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl px-4 py-2 text-sm">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#2979FF] px-5 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Formula'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
