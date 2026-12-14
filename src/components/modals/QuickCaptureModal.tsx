import React, { useState } from 'react';
import { BookOpen, FileText, FunctionSquare, Sigma, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { computeWordStats, logActivity, parseTagsInput } from '../../lib/activity';
import {
  MATH_ENTRY_TYPES,
  MATH_SUBJECTS,
  NOTE_TEMPLATES,
  STORY_CATEGORIES,
  type MathEntryType,
  type MathSubject,
  type NoteTemplate,
  type StoryCategory,
} from '../../types/database';
import { KatexBlock } from '../math/KatexRenderer';

interface QuickCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCaptured?: () => void;
}

type CaptureTab = 'note' | 'formula' | 'math_entry' | 'story';

export const QuickCaptureModal: React.FC<QuickCaptureModalProps> = ({
  open,
  onClose,
  onCaptured,
}) => {
  const { user } = useAuth();
  const { notify } = useToast();

  const [tab, setTab] = useState<CaptureTab>('note');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [subject, setSubject] = useState<MathSubject>('Calculus');
  const [entryType, setEntryType] = useState<MathEntryType>('Theorem');
  const [noteTemplate, setNoteTemplate] = useState<NoteTemplate>('General Notes');
  const [storyCategory, setStoryCategory] = useState<StoryCategory>('Personal');
  const [saving, setSaving] = useState(false);

  if (!open || !user) return null;

  const resetAndClose = () => {
    setTitle('');
    setBody('');
    setTagsRaw('');
    onClose();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      notify('Title required', 'Please enter a title before saving.', 'error');
      return;
    }

    setSaving(true);
    const tags = parseTagsInput(tagsRaw);

    try {
      if (tab === 'note') {
        const { data, error } = await supabase
          .from('notes')
          .insert({
            user_id: user.id,
            title: title.trim(),
            content_markdown: body,
            template: noteTemplate,
            tags,
          })
          .select('id')
          .single();
        if (error) throw error;
        await logActivity({
          userId: user.id,
          action: 'created',
          entityType: 'note',
          entityId: data.id,
          entityTitle: title.trim(),
        });
      } else if (tab === 'formula') {
        const { data, error } = await supabase
          .from('formulas')
          .insert({
            user_id: user.id,
            name: title.trim(),
            latex: body.trim() || 'x = y',
            explanation: '',
            subject,
            tags,
          })
          .select('id')
          .single();
        if (error) throw error;
        await logActivity({
          userId: user.id,
          action: 'created',
          entityType: 'formula',
          entityId: data.id,
          entityTitle: title.trim(),
        });
      } else if (tab === 'math_entry') {
        const { data, error } = await supabase
          .from('math_entries')
          .insert({
            user_id: user.id,
            title: title.trim(),
            subject,
            entry_type: entryType,
            statement_latex: body.trim(),
            proof_or_notes: '',
            tags,
          })
          .select('id')
          .single();
        if (error) throw error;
        await logActivity({
          userId: user.id,
          action: 'created',
          entityType: 'math_entry',
          entityId: data.id,
          entityTitle: title.trim(),
        });
      } else {
        const html = `<p>${body.replace(/\n/g, '</p><p>')}</p>`;
        const stats = computeWordStats(html);
        const { data, error } = await supabase
          .from('stories')
          .insert({
            user_id: user.id,
            title: title.trim(),
            description: '',
            content_html: html,
            content_text: stats.plainText,
            category: storyCategory,
            status: 'draft',
            tags,
            word_count: stats.wordCount,
            reading_time_min: stats.readingTimeMin,
          })
          .select('id')
          .single();
        if (error) throw error;
        await logActivity({
          userId: user.id,
          action: 'created',
          entityType: 'story',
          entityId: data.id,
          entityTitle: title.trim(),
        });
      }

      notify('Captured to Universe', `"${title.trim()}" saved to cloud.`, 'success');
      onCaptured?.();
      resetAndClose();
    } catch (err) {
      notify('Quick Capture failed', err instanceof Error ? err.message : 'Unexpected error', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-950/75 p-0 sm:p-4 backdrop-blur-sm">
      <div className="math-panel w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 border border-[#35D5F2]/30 shadow-2xl max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-lg font-bold">Quick Capture</h2>
            <p className="text-xs text-slate-400">Save an idea, formula, concept, or story draft instantly</p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close quick capture"
            className="rounded-lg p-1.5 text-slate-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-slate-950/45 p-1 border border-[#35D5F2]/15 mb-4">
          {(
            [
              ['note', 'Note', FileText],
              ['formula', 'Formula', FunctionSquare],
              ['math_entry', 'Theorem', Sigma],
              ['story', 'Story', BookOpen],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
                tab === key ? 'bg-[#2979FF] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {tab === 'formula' ? 'Formula Name' : 'Title'}
            </label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                tab === 'formula'
                  ? 'e.g. Cauchy-Schwarz Inequality'
                  : tab === 'math_entry'
                  ? 'e.g. Mean Value Theorem'
                  : 'Enter title...'
              }
              className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/45 px-3.5 py-2.5 text-sm focus:border-[#35D5F2] focus:outline-none"
            />
          </div>

          {tab === 'note' && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Template</label>
              <select
                value={noteTemplate}
                onChange={(e) => setNoteTemplate(e.target.value as NoteTemplate)}
                className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/75 px-3 py-2 text-sm focus:border-[#35D5F2] focus:outline-none"
              >
                {NOTE_TEMPLATES.map((tpl) => (
                  <option key={tpl} value={tpl}>{tpl}</option>
                ))}
              </select>
            </div>
          )}

          {(tab === 'formula' || tab === 'math_entry') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Subject</label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value as MathSubject)}
                  className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/75 px-3 py-2 text-sm focus:border-[#35D5F2] focus:outline-none"
                >
                  {MATH_SUBJECTS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              {tab === 'math_entry' && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Entry Type</label>
                  <select
                    value={entryType}
                    onChange={(e) => setEntryType(e.target.value as MathEntryType)}
                    className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/75 px-3 py-2 text-sm focus:border-[#35D5F2] focus:outline-none"
                  >
                    {MATH_ENTRY_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {tab === 'story' && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
              <select
                value={storyCategory}
                onChange={(e) => setStoryCategory(e.target.value as StoryCategory)}
                className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/75 px-3 py-2 text-sm focus:border-[#35D5F2] focus:outline-none"
              >
                {STORY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {tab === 'formula' || tab === 'math_entry'
                ? 'LaTeX Expression'
                : tab === 'note'
                ? 'Markdown & LaTeX Content'
                : 'Quick Draft Text'}
            </label>
            <textarea
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={
                tab === 'formula'
                  ? '\\left(\\sum_{i=1}^n u_i v_i\\right)^2 \\le \\left(\\sum u_i^2\\right)\\left(\\sum v_i^2\\right)'
                  : 'Capture your thoughts...'
              }
              className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/45 px-3.5 py-2.5 text-sm font-mono focus:border-[#35D5F2] focus:outline-none"
            />
          </div>

          {(tab === 'formula' || tab === 'math_entry') && body.trim() && (
            <div className="rounded-xl border border-[#35D5F2]/20 bg-slate-950/60 p-3 overflow-x-auto">
              <div className="text-[10px] font-mono text-[#35D5F2] mb-1">LIVE KATEX PREVIEW</div>
              <KatexBlock latex={body} displayMode />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Tags (comma separated)
            </label>
            <input
              type="text"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="analysis, idea, exam"
              className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/45 px-3.5 py-2 text-sm focus:border-[#35D5F2] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={resetAndClose}
              className="rounded-xl border border-slate-600/40 px-4 py-2 text-sm hover:bg-slate-800/40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-gradient-to-r from-[#2979FF] to-[#35D5F2] px-5 py-2 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save to Cloud'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
