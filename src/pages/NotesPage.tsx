import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  Columns2,
  Eye,
  FileText,
  Folder,
  FolderPlus,
  History,
  Maximize2,
  PenLine,
  Pin,
  Plus,
  Save,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatRelativeDate, logActivity, markItemViewed, parseTagsInput } from '../lib/activity';
import {
  NOTE_TEMPLATES,
  NOTE_TEMPLATE_CONTENT,
  type Folder as FolderType,
  type ItemVersion,
  type Note,
  type NoteTemplate,
} from '../types/database';
import { MathMarkdown } from '../components/math/KatexRenderer';
import { ReadingModeOverlay } from '../components/modals/ReadingModeOverlay';
import { VersionHistoryModal } from '../components/modals/VersionHistoryModal';

export const NotesPage: React.FC = () => {
  const { user } = useAuth();
  const { notify, confirm } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [notes, setNotes] = useState<Note[]>([]);
  const [folders, setFolders] = useState<FolderType[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeNote, setActiveNote] = useState<Note | null>(null);

  // Filters
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Editor state
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [template, setTemplate] = useState<NoteTemplate>('General Notes');
  const [noteFolderId, setNoteFolderId] = useState<string>('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [viewMode, setViewMode] = useState<'split' | 'write' | 'preview'>('split');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // Modals
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [readingOpen, setReadingOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const [notesRes, foldersRes] = await Promise.all([
      supabase
        .from('notes')
        .select('*')
        .eq('user_id', user.id)
        .is('deleted_at', null)
        .order('is_pinned', { ascending: false })
        .order('updated_at', { ascending: false }),
      supabase
        .from('folders')
        .select('*')
        .eq('user_id', user.id)
        .eq('scope', 'notes')
        .is('deleted_at', null)
        .order('name', { ascending: true }),
    ]);

    if (!notesRes.error) setNotes((notesRes.data ?? []) as Note[]);
    if (!foldersRes.error) setFolders((foldersRes.data ?? []) as FolderType[]);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectNote = useCallback(
    (note: Note) => {
      setActiveNote(note);
      setTitle(note.title);
      setContent(note.content_markdown);
      setTemplate(note.template);
      setNoteFolderId(note.folder_id ?? '');
      setTagsRaw((note.tags ?? []).join(', '));
      setDirty(false);
      if (user) {
        markItemViewed({
          userId: user.id,
          entityType: 'note',
          entityId: note.id,
          entityTitle: note.title,
        });
      }
    },
    [user]
  );

  const createNoteFromTemplate = async (tpl: NoteTemplate) => {
    if (!user) return;
    const targetFolder = folderFilter !== 'all' && folderFilter !== 'unfiled' ? folderFilter : null;
    const { data, error } = await supabase
      .from('notes')
      .insert({
        user_id: user.id,
        folder_id: targetFolder,
        title: `New ${tpl}`,
        content_markdown: NOTE_TEMPLATE_CONTENT[tpl],
        template: tpl,
        tags: [],
      })
      .select()
      .single();

    if (error || !data) {
      notify('Could not create note', error?.message ?? 'Error', 'error');
      return;
    }

    const created = data as Note;
    await logActivity({
      userId: user.id,
      action: 'created',
      entityType: 'note',
      entityId: created.id,
      entityTitle: created.title,
    });
    setNotes((prev) => [created, ...prev]);
    setTemplateModalOpen(false);
    selectNote(created);
  };

  useEffect(() => {
    if (loading) return;
    const openId = searchParams.get('open');
    const folderParam = searchParams.get('folder');
    const isNew = searchParams.get('new');
    if (openId) {
      const target = notes.find((n) => n.id === openId);
      if (target) {
        selectNote(target);
        setSearchParams({}, { replace: true });
      }
    } else if (folderParam) {
      setFolderFilter(folderParam);
      setSearchParams({}, { replace: true });
    } else if (isNew === '1') {
      setSearchParams({}, { replace: true });
      setTemplateModalOpen(true);
    }
  }, [loading, notes, searchParams, setSearchParams, selectNote]);

  const saveNote = useCallback(
    async (manual = false) => {
      if (!user || !activeNote) return;
      setSaving(true);
      const tags = parseTagsInput(tagsRaw);
      const { data, error } = await supabase
        .from('notes')
        .update({
          title: title.trim() || 'Untitled Note',
          content_markdown: content,
          template,
          folder_id: noteFolderId || null,
          tags,
        })
        .eq('id', activeNote.id)
        .eq('user_id', user.id)
        .select()
        .single();

      setSaving(false);
      if (error || !data) {
        notify('Save failed', error?.message ?? 'Error', 'error');
        return;
      }

      const updated = data as Note;
      setActiveNote(updated);
      setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
      setDirty(false);

      if (manual) {
        const { count } = await supabase
          .from('item_versions')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .eq('item_type', 'note')
          .eq('item_id', updated.id);
        await supabase.from('item_versions').insert({
          user_id: user.id,
          item_type: 'note',
          item_id: updated.id,
          version_number: (count ?? 0) + 1,
          title: updated.title,
          content: updated.content_markdown,
          snapshot: { template: updated.template, tags: updated.tags },
        });
        await logActivity({
          userId: user.id,
          action: 'updated',
          entityType: 'note',
          entityId: updated.id,
          entityTitle: updated.title,
        });
        notify('Note saved', 'Synced with version snapshot.', 'success');
      }
    },
    [user, activeNote, title, content, template, noteFolderId, tagsRaw, notify]
  );

  useEffect(() => {
    if (!activeNote || !dirty) return;
    const timer = setTimeout(() => {
      saveNote(false);
    }, 1500);
    return () => clearTimeout(timer);
  }, [activeNote, dirty, saveNote]);

  const toggleNoteFlag = async (
    note: Note,
    field: 'is_pinned' | 'is_favourite' | 'is_archived'
  ) => {
    if (!user) return;
    const nextVal = !note[field];
    const { error } = await supabase
      .from('notes')
      .update({ [field]: nextVal })
      .eq('id', note.id)
      .eq('user_id', user.id);

    if (!error) {
      setNotes((prev) =>
        prev
          .map((n) => (n.id === note.id ? { ...n, [field]: nextVal } : n))
          .sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned))
      );
      if (activeNote?.id === note.id) {
        setActiveNote({ ...activeNote, [field]: nextVal });
      }
    }
  };

  const deleteNoteToTrash = async (note: Note) => {
    if (!user) return;
    const ok = await confirm({
      title: 'Move note to Trash?',
      message: `"${note.title}" will be moved to Trash where you can restore it later.`,
      confirmLabel: 'Move to Trash',
    });
    if (!ok) return;

    const { error } = await supabase
      .from('notes')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', note.id)
      .eq('user_id', user.id);

    if (!error) {
      await logActivity({
        userId: user.id,
        action: 'deleted',
        entityType: 'note',
        entityId: note.id,
        entityTitle: note.title,
      });
      setNotes((prev) => prev.filter((n) => n.id !== note.id));
      if (activeNote?.id === note.id) setActiveNote(null);
      notify('Moved to Trash', `"${note.title}" moved to Recycle Bin.`, 'info');
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newFolderName.trim()) return;
    const { data, error } = await supabase
      .from('folders')
      .insert({ user_id: user.id, scope: 'notes', name: newFolderName.trim() })
      .select()
      .single();
    if (!error && data) {
      setFolders((prev) => [...prev, data as FolderType]);
      setNewFolderName('');
      setNewFolderOpen(false);
    }
  };

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((n) => {
      if (n.is_archived !== showArchived) return false;
      if (folderFilter === 'unfiled' && n.folder_id !== null) return false;
      if (folderFilter !== 'all' && folderFilter !== 'unfiled' && n.folder_id !== folderFilter) {
        return false;
      }
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.content_markdown.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [notes, showArchived, folderFilter, searchQuery]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <FileText className="h-6 w-6 text-[#35D5F2]" />
            My Notes
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Digital notebook with 7 structured templates, folders, LaTeX math, and auto-save
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setNewFolderOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#35D5F2]/25 px-3 py-2 text-xs sm:text-sm hover:bg-slate-800/45"
          >
            <FolderPlus className="h-4 w-4 text-[#D6B46A]" />
            Folder
          </button>
          <button
            type="button"
            onClick={() => setTemplateModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2979FF] to-[#35D5F2] px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-lg shadow-blue-500/20"
          >
            <Plus className="h-4 w-4" />
            New Note
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-4 items-start">
        {/* Notes Sidebar List */}
        <div className={`lg:col-span-4 space-y-3 ${activeNote ? 'hidden lg:block' : ''}`}>
          <div className="math-card rounded-2xl p-3 space-y-2.5">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes or tags..."
                className="w-full rounded-xl border border-[#35D5F2]/20 bg-slate-950/45 pl-9 pr-3 py-2 text-xs sm:text-sm focus:outline-none"
              />
            </div>

            <div className="flex gap-2">
              <select
                value={folderFilter}
                onChange={(e) => setFolderFilter(e.target.value)}
                className="flex-1 rounded-xl border border-[#35D5F2]/20 bg-slate-950/75 px-2.5 py-1.5 text-xs"
              >
                <option value="all">All Folders</option>
                <option value="unfiled">Unfiled</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowArchived((a) => !a)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium ${
                  showArchived
                    ? 'border-[#D6B46A] bg-[#D6B46A]/15 text-[#D6B46A]'
                    : 'border-[#35D5F2]/20 text-slate-400'
                }`}
              >
                {showArchived ? 'Archived' : 'Active'}
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-[68dvh] overflow-y-auto pr-1">
            {loading ? (
              <div className="h-24 math-card rounded-2xl animate-pulse" />
            ) : filteredNotes.length === 0 ? (
              <div className="math-card rounded-2xl p-6 text-center text-xs text-slate-400">
                No {showArchived ? 'archived' : 'active'} notes found.
              </div>
            ) : (
              filteredNotes.map((note) => (
                <div
                  key={note.id}
                  onClick={() => selectNote(note)}
                  className={`math-card rounded-2xl p-3.5 cursor-pointer transition border ${
                    activeNote?.id === note.id
                      ? 'border-[#35D5F2] bg-[#2979FF]/15'
                      : 'border-[#35D5F2]/15 hover:border-[#35D5F2]/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {note.is_pinned && <Pin className="h-3.5 w-3.5 text-[#D6B46A] shrink-0" />}
                        <span className="font-semibold text-sm truncate">{note.title}</span>
                      </div>
                      <div className="text-[11px] font-mono text-[#35D5F2] mt-0.5">{note.template}</div>
                    </div>
                    {note.is_favourite && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400 shrink-0" />}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-400 line-clamp-2">
                    {note.content_markdown.replace(/[#*$>`]/g, '').trim() || 'Empty note...'}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[10px] font-mono text-slate-500">
                    <span>{formatRelativeDate(note.updated_at)}</span>
                    {note.tags.length > 0 && <span>#{note.tags[0]}</span>}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Note Workspace */}
        <div className={`lg:col-span-8 ${!activeNote ? 'hidden lg:block' : ''}`}>
          {!activeNote ? (
            <div className="math-card rounded-2xl p-12 text-center space-y-3">
              <FileText className="h-10 w-10 text-[#35D5F2]/50 mx-auto" />
              <div className="font-display text-lg font-semibold">Select or Create a Note</div>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                Write Markdown notes with inline <code>$...$</code> and display <code>$$...$$</code> LaTeX mathematics.
              </p>
            </div>
          ) : (
            <div className="math-card rounded-2xl p-4 sm:p-5 space-y-4">
              {/* Top Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#35D5F2]/15">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveNote(null)}
                    className="lg:hidden rounded-xl border border-[#35D5F2]/25 px-2.5 py-1.5 text-xs"
                  >
                    ← Notes
                  </button>
                  <span className="text-xs font-mono text-slate-400">
                    {saving ? 'Saving...' : dirty ? 'Unsaved edits' : 'Auto-saved'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => toggleNoteFlag(activeNote, 'is_pinned')}
                    title="Pin note"
                    className={`rounded-lg border p-1.5 ${
                      activeNote.is_pinned ? 'border-[#D6B46A] text-[#D6B46A] bg-[#D6B46A]/15' : 'border-slate-600/40 text-slate-400'
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleNoteFlag(activeNote, 'is_favourite')}
                    title="Favourite note"
                    className={`rounded-lg border p-1.5 ${
                      activeNote.is_favourite ? 'border-amber-400 text-amber-400 bg-amber-400/15' : 'border-slate-600/40 text-slate-400'
                    }`}
                  >
                    <Star className={`h-3.5 w-3.5 ${activeNote.is_favourite ? 'fill-amber-400' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleNoteFlag(activeNote, 'is_archived')}
                    title={activeNote.is_archived ? 'Unarchive' : 'Archive'}
                    className="rounded-lg border border-slate-600/40 p-1.5 text-slate-400 hover:text-[#35D5F2]"
                  >
                    {activeNote.is_archived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryOpen(true)}
                    title="Version history"
                    className="rounded-lg border border-slate-600/40 p-1.5 text-slate-400 hover:text-[#D6B46A]"
                  >
                    <History className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setReadingOpen(true)}
                    title="Reading Mode"
                    className="rounded-lg border border-slate-600/40 p-1.5 text-slate-400 hover:text-[#35D5F2]"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteNoteToTrash(activeNote)}
                    title="Move to Trash"
                    className="rounded-lg border border-rose-500/30 p-1.5 text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => saveNote(true)}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#2979FF] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save
                  </button>
                </div>
              </div>

              {/* Metadata */}
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Note title..."
                  className="w-full bg-transparent font-display text-xl sm:text-2xl font-bold focus:outline-none"
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={template}
                    onChange={(e) => {
                      setTemplate(e.target.value as NoteTemplate);
                      setDirty(true);
                    }}
                    className="rounded-xl border border-[#35D5F2]/20 bg-slate-950/75 px-2.5 py-1.5 text-xs"
                  >
                    {NOTE_TEMPLATES.map((tpl) => (
                      <option key={tpl} value={tpl}>{tpl}</option>
                    ))}
                  </select>

                  <select
                    value={noteFolderId}
                    onChange={(e) => {
                      setNoteFolderId(e.target.value);
                      setDirty(true);
                    }}
                    className="rounded-xl border border-[#35D5F2]/20 bg-slate-950/75 px-2.5 py-1.5 text-xs"
                  >
                    <option value="">No Folder</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>{f.name}</option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={tagsRaw}
                    onChange={(e) => {
                      setTagsRaw(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="Tags (comma-separated)"
                    className="rounded-xl border border-[#35D5F2]/20 bg-slate-950/45 px-3 py-1.5 text-xs focus:outline-none"
                  />
                </div>
              </div>

              {/* View Mode Switch */}
              <div className="flex items-center justify-between">
                <div className="flex rounded-xl border border-[#35D5F2]/20 bg-slate-950/45 p-0.5 text-xs">
                  {(
                    [
                      ['write', 'Write', PenLine],
                      ['split', 'Split', Columns2],
                      ['preview', 'Preview LaTeX', Eye],
                    ] as const
                  ).map(([key, label, Icon]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setViewMode(key)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                        viewMode === key ? 'bg-[#2979FF] text-white' : 'text-slate-400'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
                <span className="text-[11px] font-mono text-slate-500 hidden sm:inline">
                  Supports $inline$ and $$block$$ LaTeX
                </span>
              </div>

              {/* Editor + Preview Panes */}
              <div className={`grid gap-3 ${viewMode === 'split' ? 'md:grid-cols-2' : 'grid-cols-1'}`}>
                {(viewMode === 'write' || viewMode === 'split') && (
                  <textarea
                    rows={16}
                    value={content}
                    onChange={(e) => {
                      setContent(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="Write Markdown + LaTeX equations..."
                    className="w-full rounded-2xl border border-[#35D5F2]/20 bg-slate-950/50 p-4 text-sm font-mono leading-relaxed focus:border-[#35D5F2] focus:outline-none resize-y"
                  />
                )}
                {(viewMode === 'preview' || viewMode === 'split') && (
                  <div className="rounded-2xl border border-[#35D5F2]/20 bg-slate-950/35 p-4 overflow-y-auto max-h-[520px]">
                    <MathMarkdown content={content || '*Nothing written yet...*'} />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Template Picker Modal */}
      {templateModalOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="math-panel w-full max-w-lg rounded-2xl p-5 border border-[#35D5F2]/30 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold">Choose Note Template</h3>
              <button type="button" onClick={() => setTemplateModalOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {NOTE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl}
                  type="button"
                  onClick={() => createNoteFromTemplate(tpl)}
                  className="math-card math-card-hover rounded-xl p-3.5 text-left"
                >
                  <div className="font-semibold text-sm text-[#35D5F2]">{tpl}</div>
                  <div className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                    {NOTE_TEMPLATE_CONTENT[tpl].split('\n')[0].replace('#', '').trim()}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* New Note Folder Modal */}
      {newFolderOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <form onSubmit={handleCreateFolder} className="math-panel w-full max-w-sm rounded-2xl p-5 border border-[#35D5F2]/30 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold flex items-center gap-2">
                <Folder className="h-4 w-4 text-[#D6B46A]" />
                Create Note Folder
              </h3>
              <button type="button" onClick={() => setNewFolderOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <input
              type="text"
              required
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="e.g. Real Analysis Sem 3"
              className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 px-3.5 py-2 text-sm focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setNewFolderOpen(false)} className="rounded-xl px-3 py-1.5 text-xs">
                Cancel
              </button>
              <button type="submit" className="rounded-xl bg-[#2979FF] px-4 py-1.5 text-xs font-semibold text-white">
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      <ReadingModeOverlay
        open={readingOpen}
        onClose={() => setReadingOpen(false)}
        title={title}
        subtitle={`${template} • ${formatRelativeDate(activeNote?.updated_at)}`}
        markdownContent={content}
      />

      <VersionHistoryModal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        itemType="note"
        itemId={activeNote?.id ?? null}
        onRestoreVersion={async (ver: ItemVersion) => {
          setTitle(ver.title);
          setContent(ver.content);
          setDirty(true);
          notify('Version loaded', `Restored Version #${ver.version_number} into editor.`, 'success');
        }}
      />
    </div>
  );
};
