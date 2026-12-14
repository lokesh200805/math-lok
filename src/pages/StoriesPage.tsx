import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import ImageExtension from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import UnderlineExtension from '@tiptap/extension-underline';
import {
  ArrowLeft,
  Bold,
  BookOpen,
  Check,
  Clock,
  Download,
  FileDown,
  Heading1,
  Heading2,
  History,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Maximize2,
  Plus,
  Quote,
  Save,
  Search,
  Star,
  Trash2,
  Underline,
  Upload,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useStorage } from '../context/StorageContext';
import { useToast } from '../context/ToastContext';
import {
  computeWordStats,
  formatRelativeDate,
  logActivity,
  markItemViewed,
  parseTagsInput,
} from '../lib/activity';
import { getSignedUrl, uploadFileWithProgress } from '../lib/storage';
import { exportStoryToDocx, exportStoryToPdf } from '../lib/exporters';
import {
  STORY_CATEGORIES,
  type ItemVersion,
  type Story,
  type StoryCategory,
} from '../types/database';
import { ReadingModeOverlay } from '../components/modals/ReadingModeOverlay';
import { VersionHistoryModal } from '../components/modals/VersionHistoryModal';

type SortOption = 'updated_desc' | 'created_desc' | 'title_asc' | 'category_asc';

export const StoriesPage: React.FC = () => {
  const { user } = useAuth();
  const { refreshStorage } = useStorage();
  const { notify, confirm } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [stories, setStories] = useState<Story[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedStory, setSelectedStory] = useState<Story | null>(null);
  const [coverUrls, setCoverUrls] = useState<Record<string, string>>({});

  // List filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'published'>('all');
  const [sortBy, setSortBy] = useState<SortOption>('updated_desc');

  // Editor form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<StoryCategory>('Fiction');
  const [status, setStatus] = useState<'draft' | 'published'>('draft');
  const [tagsRaw, setTagsRaw] = useState('');
  const [coverPath, setCoverPath] = useState<string | null>(null);
  const [coverProvider, setCoverProvider] = useState<'r2' | 'b2' | 'supabase'>('supabase');
  const [contentHtml, setContentHtml] = useState('<p></p>');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [readingOpen, setReadingOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const inlineImageInputRef = useRef<HTMLInputElement | null>(null);
  const snapshotCounterRef = useRef<number>(0);

  const editor = useEditor({
    extensions: [
      StarterKit,
      UnderlineExtension,
      ImageExtension.configure({ inline: false, allowBase64: false }),
      Placeholder.configure({ placeholder: 'Begin writing your story in the distraction-free chamber...' }),
    ],
    content: '<p></p>',
    onUpdate: ({ editor: ed }) => {
      setContentHtml(ed.getHTML());
      setDirty(true);
    },
  });

  const loadStories = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('stories')
      .select('*')
      .eq('user_id', user.id)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false });

    if (error) {
      notify('Failed to load stories', error.message, 'error');
    } else {
      const list = (data ?? []) as Story[];
      setStories(list);
      // Resolve signed URLs for cover images
      const storiesWithCovers = list.filter((s) => s.cover_path);
      if (storiesWithCovers.length > 0) {
        const entries = await Promise.all(
          storiesWithCovers.map(async (s) => {
            const p = s.cover_path!;
            try {
              const url = await getSignedUrl('story-covers', p, 3600, s.cover_provider ?? 'supabase');
              return [p, url] as const;
            } catch {
              return [p, ''] as const;
            }
          })
        );
        setCoverUrls(Object.fromEntries(entries.filter(([, u]) => Boolean(u))));
      }
    }
    setLoading(false);
  }, [user, notify]);

  useEffect(() => {
    loadStories();
  }, [loadStories]);

  const openEditor = useCallback(
    (story: Story) => {
      setSelectedStory(story);
      setTitle(story.title);
      setDescription(story.description);
      setCategory(story.category);
      setStatus(story.status);
      setTagsRaw((story.tags ?? []).join(', '));
      setCoverPath(story.cover_path);
      setCoverProvider(story.cover_provider ?? 'supabase');
      setContentHtml(story.content_html || '<p></p>');
      editor?.commands.setContent(story.content_html || '<p></p>', { emitUpdate: false });
      setDirty(false);
      setLastSavedAt(story.updated_at);
      snapshotCounterRef.current = 0;
      if (user) {
        markItemViewed({
          userId: user.id,
          entityType: 'story',
          entityId: story.id,
          entityTitle: story.title,
        });
      }
    },
    [editor, user]
  );

  const createNewStory = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from('stories')
      .insert({
        user_id: user.id,
        title: 'Untitled Story',
        description: '',
        content_html: '<p></p>',
        content_text: '',
        category: 'Fiction',
        status: 'draft',
        tags: [],
        word_count: 0,
        reading_time_min: 1,
      })
      .select()
      .single();

    if (error || !data) {
      notify('Could not create story', error?.message ?? 'Unknown error', 'error');
      return;
    }

    const created = data as Story;
    await logActivity({
      userId: user.id,
      action: 'created',
      entityType: 'story',
      entityId: created.id,
      entityTitle: created.title,
    });
    setStories((prev) => [created, ...prev]);
    openEditor(created);
  }, [user, notify, openEditor]);

  // Handle ?new=1 or ?open=<id>
  useEffect(() => {
    if (loading) return;
    const openId = searchParams.get('open');
    const isNew = searchParams.get('new');
    if (openId) {
      const target = stories.find((s) => s.id === openId);
      if (target) {
        openEditor(target);
        setSearchParams({}, { replace: true });
      }
    } else if (isNew === '1') {
      setSearchParams({}, { replace: true });
      createNewStory();
    }
  }, [loading, stories, searchParams, setSearchParams, openEditor, createNewStory]);

  const saveStory = useCallback(
    async (recordSnapshot = false) => {
      if (!user || !selectedStory) return;
      setSaving(true);
      const html = editor ? editor.getHTML() : contentHtml;
      const stats = computeWordStats(html);
      const tags = parseTagsInput(tagsRaw);

      const { data, error } = await supabase
        .from('stories')
        .update({
          title: title.trim() || 'Untitled Story',
          description,
          category,
          status,
          cover_path: coverPath,
          cover_provider: coverProvider,
          tags,
          content_html: html,
          content_text: stats.plainText,
          word_count: stats.wordCount,
          reading_time_min: stats.readingTimeMin,
        })
        .eq('id', selectedStory.id)
        .eq('user_id', user.id)
        .select()
        .single();

      setSaving(false);
      if (error || !data) {
        notify('Save failed', error?.message ?? 'Unknown error', 'error');
        return;
      }

      const updated = data as Story;
      setSelectedStory(updated);
      setStories((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setDirty(false);
      setLastSavedAt(updated.updated_at);

      if (recordSnapshot || snapshotCounterRef.current % 5 === 0) {
        const { count } = await supabase
          .from('item_versions')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .eq('item_type', 'story')
          .eq('item_id', updated.id);
        await supabase.from('item_versions').insert({
          user_id: user.id,
          item_type: 'story',
          item_id: updated.id,
          version_number: (count ?? 0) + 1,
          title: updated.title,
          content: updated.content_html,
          snapshot: { category: updated.category, status: updated.status, tags: updated.tags },
        });
      }
      snapshotCounterRef.current += 1;

      if (recordSnapshot) {
        await logActivity({
          userId: user.id,
          action: 'updated',
          entityType: 'story',
          entityId: updated.id,
          entityTitle: updated.title,
        });
        notify('Story saved', `"${updated.title}" synced to cloud.`, 'success');
      }
    },
    [user, selectedStory, editor, contentHtml, tagsRaw, title, description, category, status, coverPath, coverProvider, notify]
  );

  // Auto-save after 2s idle when dirty
  useEffect(() => {
    if (!selectedStory || !dirty) return;
    const timer = setTimeout(() => {
      saveStory(false);
    }, 2000);
    return () => clearTimeout(timer);
  }, [selectedStory, dirty, saveStory]);

  const handleToggleFavourite = async (story: Story, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!user) return;
    const nextFav = !story.is_favourite;
    const { error } = await supabase
      .from('stories')
      .update({ is_favourite: nextFav })
      .eq('id', story.id)
      .eq('user_id', user.id);

    if (error) {
      notify('Update failed', error.message, 'error');
      return;
    }
    setStories((prev) => prev.map((s) => (s.id === story.id ? { ...s, is_favourite: nextFav } : s)));
    if (selectedStory?.id === story.id) {
      setSelectedStory({ ...selectedStory, is_favourite: nextFav });
    }
  };

  const handleMoveToTrash = async (story: Story, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!user) return;
    const ok = await confirm({
      title: 'Move story to Trash?',
      message: `"${story.title}" will be moved to Trash / Recycle Bin where you can restore it anytime.`,
      confirmLabel: 'Move to Trash',
    });
    if (!ok) return;

    const { error } = await supabase
      .from('stories')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', story.id)
      .eq('user_id', user.id);

    if (error) {
      notify('Delete failed', error.message, 'error');
      return;
    }
    await logActivity({
      userId: user.id,
      action: 'deleted',
      entityType: 'story',
      entityId: story.id,
      entityTitle: story.title,
    });
    setStories((prev) => prev.filter((s) => s.id !== story.id));
    if (selectedStory?.id === story.id) {
      setSelectedStory(null);
    }
    notify('Moved to Trash', `"${story.title}" can be restored from Trash.`, 'info');
  };

  const handleUploadCover = async (file: File) => {
    if (!user) return;
    try {
      const { storagePath, provider } = await uploadFileWithProgress({
        bucket: 'story-covers',
        userId: user.id,
        file,
        uploadKind: 'cover',
      });
      const signed = await getSignedUrl('story-covers', storagePath, 3600, provider);
      setCoverUrls((prev) => ({ ...prev, [storagePath]: signed }));
      setCoverPath(storagePath);
      setCoverProvider(provider);
      setDirty(true);
      await refreshStorage();
      notify('Cover uploaded', 'Story cover saved to cloud storage.', 'success');
    } catch (err) {
      notify('Cover upload failed', err instanceof Error ? err.message : 'Upload error', 'error');
    }
  };

  const handleInsertInlineImage = async (file: File) => {
    if (!user || !editor) return;
    try {
      const { storagePath, provider } = await uploadFileWithProgress({
        bucket: 'story-covers',
        userId: user.id,
        file,
        uploadKind: 'cover',
      });
      const signed = await getSignedUrl('story-covers', storagePath, 604800, provider);
      editor.chain().focus().setImage({ src: signed, alt: file.name }).run();
      setDirty(true);
      await refreshStorage();
      notify('Image inserted', 'Uploaded image added to your story.', 'success');
    } catch (err) {
      notify('Image upload failed', err instanceof Error ? err.message : 'Upload error', 'error');
    }
  };

  const filteredStories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = stories.filter((s) => {
      if (categoryFilter !== 'All' && s.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.content_text.toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'title_asc') return a.title.localeCompare(b.title);
      if (sortBy === 'category_asc') return a.category.localeCompare(b.category);
      if (sortBy === 'created_desc') {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
  }, [stories, searchQuery, categoryFilter, statusFilter, sortBy]);

  const liveStats = useMemo(() => computeWordStats(contentHtml), [contentHtml]);

  if (selectedStory) {
    return (
      <div className="space-y-4">
        {/* Editor Top Action Bar */}
        <div className="math-panel rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                if (dirty) await saveStory(false);
                setSelectedStory(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#35D5F2]/25 px-3 py-1.5 text-xs sm:text-sm hover:bg-slate-800/45"
            >
              <ArrowLeft className="h-4 w-4" />
              Library
            </button>
            <div className="text-xs font-mono text-slate-400">
              {saving ? 'Saving...' : dirty ? 'Unsaved edits' : lastSavedAt ? `Saved ${formatRelativeDate(lastSavedAt)}` : 'Saved'}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => handleToggleFavourite(selectedStory)}
              title="Toggle Favourite"
              className={`rounded-xl border px-2.5 py-1.5 text-xs flex items-center gap-1 ${
                selectedStory.is_favourite
                  ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                  : 'border-slate-600/40 text-slate-300 hover:border-amber-400/40'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${selectedStory.is_favourite ? 'fill-amber-400' : ''}`} />
              <span className="hidden sm:inline">Favourite</span>
            </button>

            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-[#35D5F2]/25 px-2.5 py-1.5 text-xs hover:bg-slate-800/45"
            >
              <History className="h-3.5 w-3.5 text-[#D6B46A]" />
              <span className="hidden sm:inline">Versions</span>
            </button>

            <button
              type="button"
              onClick={() => setReadingOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-[#35D5F2]/25 px-2.5 py-1.5 text-xs hover:bg-slate-800/45"
            >
              <Maximize2 className="h-3.5 w-3.5 text-[#35D5F2]" />
              <span className="hidden sm:inline">Read</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                await exportStoryToPdf({ ...selectedStory, title, description, category, content_html: contentHtml, word_count: liveStats.wordCount, reading_time_min: liveStats.readingTimeMin });
                if (user) {
                  await logActivity({
                    userId: user.id,
                    action: 'exported',
                    entityType: 'story',
                    entityId: selectedStory.id,
                    entityTitle: `${title} (PDF)`,
                  });
                }
                notify('Exported PDF', 'Story downloaded as PDF.', 'success');
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-[#35D5F2]/25 px-2.5 py-1.5 text-xs hover:bg-[#2979FF]/15"
            >
              <FileDown className="h-3.5 w-3.5 text-[#35D5F2]" />
              PDF
            </button>

            <button
              type="button"
              onClick={async () => {
                await exportStoryToDocx({ ...selectedStory, title, description, category, content_html: contentHtml, word_count: liveStats.wordCount, reading_time_min: liveStats.readingTimeMin });
                if (user) {
                  await logActivity({
                    userId: user.id,
                    action: 'exported',
                    entityType: 'story',
                    entityId: selectedStory.id,
                    entityTitle: `${title} (DOCX)`,
                  });
                }
                notify('Exported DOCX', 'Story downloaded as Word document.', 'success');
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-[#D6B46A]/35 px-2.5 py-1.5 text-xs text-[#D6B46A] hover:bg-[#D6B46A]/15"
            >
              <Download className="h-3.5 w-3.5" />
              DOCX
            </button>

            <button
              type="button"
              onClick={() => saveStory(true)}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2979FF] px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
            >
              {saving ? <Clock className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save
            </button>
          </div>
        </div>

        {/* Metadata Panel */}
        <div className="math-card rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="grid md:grid-cols-12 gap-4 items-start">
            <div className="md:col-span-8 space-y-3">
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setDirty(true);
                }}
                placeholder="Story Title"
                className="w-full bg-transparent font-display text-2xl sm:text-3xl font-bold focus:outline-none border-b border-transparent focus:border-[#35D5F2]/40 pb-1"
              />
              <input
                type="text"
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setDirty(true);
                }}
                placeholder="Brief synopsis or premise..."
                className="w-full bg-transparent text-sm text-slate-300 focus:outline-none"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                <div>
                  <label className="block text-[11px] font-mono text-slate-400 mb-1">CATEGORY</label>
                  <select
                    value={category}
                    onChange={(e) => {
                      setCategory(e.target.value as StoryCategory);
                      setDirty(true);
                    }}
                    className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/70 px-3 py-2 text-xs focus:outline-none"
                  >
                    {STORY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-slate-400 mb-1">STATUS</label>
                  <select
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value as 'draft' | 'published');
                      setDirty(true);
                    }}
                    className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/70 px-3 py-2 text-xs focus:outline-none"
                  >
                    <option value="draft">Draft</option>
                    <option value="published">Published</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-slate-400 mb-1">TAGS</label>
                  <input
                    type="text"
                    value={tagsRaw}
                    onChange={(e) => {
                      setTagsRaw(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="mystery, draft"
                    className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/45 px-3 py-2 text-xs focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Cover Upload Box */}
            <div className="md:col-span-4">
              <input
                ref={coverInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUploadCover(file);
                  e.target.value = '';
                }}
              />
              <div
                onClick={() => coverInputRef.current?.click()}
                className="cursor-pointer rounded-2xl border border-dashed border-[#35D5F2]/35 bg-slate-950/40 h-32 flex flex-col items-center justify-center overflow-hidden hover:border-[#35D5F2] transition relative"
              >
                {coverPath && coverUrls[coverPath] ? (
                  <img
                    src={coverUrls[coverPath]}
                    alt="Story cover"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="text-center p-3">
                    <Upload className="h-5 w-5 text-[#35D5F2] mx-auto mb-1" />
                    <div className="text-xs font-medium">Upload Cover Image</div>
                    <div className="text-[10px] text-slate-400">JPG, PNG, WEBP</div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Rich Text Formatting Toolbar */}
          {editor && (
            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#35D5F2]/20 bg-slate-950/50 p-1.5">
              <input
                ref={inlineImageInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleInsertInlineImage(file);
                  e.target.value = '';
                }}
              />
              {[
                {
                  label: 'Heading 1',
                  icon: Heading1,
                  active: editor.isActive('heading', { level: 1 }),
                  onClick: () => editor.chain().focus().toggleHeading({ level: 1 }).run(),
                },
                {
                  label: 'Heading 2',
                  icon: Heading2,
                  active: editor.isActive('heading', { level: 2 }),
                  onClick: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
                },
                {
                  label: 'Bold',
                  icon: Bold,
                  active: editor.isActive('bold'),
                  onClick: () => editor.chain().focus().toggleBold().run(),
                },
                {
                  label: 'Italic',
                  icon: Italic,
                  active: editor.isActive('italic'),
                  onClick: () => editor.chain().focus().toggleItalic().run(),
                },
                {
                  label: 'Underline',
                  icon: Underline,
                  active: editor.isActive('underline'),
                  onClick: () => editor.chain().focus().toggleUnderline().run(),
                },
                {
                  label: 'Bullet List',
                  icon: List,
                  active: editor.isActive('bulletList'),
                  onClick: () => editor.chain().focus().toggleBulletList().run(),
                },
                {
                  label: 'Numbered List',
                  icon: ListOrdered,
                  active: editor.isActive('orderedList'),
                  onClick: () => editor.chain().focus().toggleOrderedList().run(),
                },
                {
                  label: 'Quote',
                  icon: Quote,
                  active: editor.isActive('blockquote'),
                  onClick: () => editor.chain().focus().toggleBlockquote().run(),
                },
              ].map((btn) => {
                const Icon = btn.icon;
                return (
                  <button
                    key={btn.label}
                    type="button"
                    title={btn.label}
                    onClick={btn.onClick}
                    className={`rounded-lg p-2 transition ${
                      btn.active
                        ? 'bg-[#2979FF] text-white'
                        : 'text-slate-300 hover:bg-slate-800/60'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                );
              })}
              <button
                type="button"
                title="Insert Image"
                onClick={() => inlineImageInputRef.current?.click()}
                className="rounded-lg p-2 text-[#35D5F2] hover:bg-slate-800/60 flex items-center gap-1 text-xs font-medium"
              >
                <ImagePlus className="h-4 w-4" />
                <span className="hidden sm:inline">Image</span>
              </button>

              <div className="ml-auto flex items-center gap-3 px-2 text-xs font-mono text-slate-400">
                <span>{liveStats.wordCount} words</span>
                <span>~{liveStats.readingTimeMin} min read</span>
              </div>
            </div>
          )}

          {/* Distraction-Free Writing Surface */}
          <div className="rounded-2xl border border-[#35D5F2]/15 bg-slate-950/35 p-4 sm:p-6 min-h-[380px]">
            <EditorContent editor={editor} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>Created: {new Date(selectedStory.created_at).toLocaleString()}</span>
            <span className="flex items-center gap-1">
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              Persisted in PostgreSQL & synced across sessions
            </span>
          </div>
        </div>

        <ReadingModeOverlay
          open={readingOpen}
          onClose={() => setReadingOpen(false)}
          title={title}
          subtitle={`${category} • ${liveStats.wordCount} words • ${liveStats.readingTimeMin} min read`}
          htmlContent={contentHtml}
        />

        <VersionHistoryModal
          open={historyOpen}
          onClose={() => setHistoryOpen(false)}
          itemType="story"
          itemId={selectedStory.id}
          onRestoreVersion={async (ver: ItemVersion) => {
            setTitle(ver.title);
            setContentHtml(ver.content);
            editor?.commands.setContent(ver.content, { emitUpdate: false });
            setDirty(true);
            notify('Version restored', `Loaded Version #${ver.version_number} into editor.`, 'success');
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-[#35D5F2]" />
            My Stories
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Personal literary vault with rich formatting, covers, version history, and PDF/DOCX export
          </p>
        </div>
        <button
          type="button"
          onClick={createNewStory}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2979FF] to-[#35D5F2] px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/20 hover:brightness-110 transition"
        >
          <Plus className="h-4 w-4" />
          New Story
        </button>
      </div>

      {/* Filters & Search */}
      <div className="math-card rounded-2xl p-3.5 flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search stories by title, description, content, or tag..."
            className="w-full rounded-xl border border-[#35D5F2]/20 bg-slate-950/45 pl-10 pr-4 py-2 text-sm focus:border-[#35D5F2] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-[#35D5F2]/20 bg-slate-950/70 px-3 py-2 text-xs sm:text-sm"
          >
            <option value="All">All Categories</option>
            {STORY_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'draft' | 'published')}
            className="rounded-xl border border-[#35D5F2]/20 bg-slate-950/70 px-3 py-2 text-xs sm:text-sm"
          >
            <option value="all">All Status</option>
            <option value="draft">Drafts</option>
            <option value="published">Published</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="rounded-xl border border-[#35D5F2]/20 bg-slate-950/70 px-3 py-2 text-xs sm:text-sm"
          >
            <option value="updated_desc">Last Modified</option>
            <option value="created_desc">Newest Created</option>
            <option value="title_asc">Title A–Z</option>
            <option value="category_asc">Category</option>
          </select>
        </div>
      </div>

      {/* Stories Grid */}
      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-52 rounded-2xl math-card animate-pulse" />
          ))}
        </div>
      ) : filteredStories.length === 0 ? (
        <div className="math-card rounded-2xl p-10 text-center space-y-3">
          <BookOpen className="h-10 w-10 text-[#35D5F2]/60 mx-auto" />
          <div className="font-display text-lg font-semibold">No stories match yet</div>
          <p className="text-sm text-slate-400">
            Create your first story — drafts auto-save continuously to PostgreSQL.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredStories.map((story) => (
            <div
              key={story.id}
              onClick={() => openEditor(story)}
              className="math-card math-card-hover rounded-2xl overflow-hidden cursor-pointer flex flex-col justify-between"
            >
              <div>
                {story.cover_path && coverUrls[story.cover_path] ? (
                  <img
                    src={coverUrls[story.cover_path]}
                    alt={story.title}
                    className="h-36 w-full object-cover border-b border-[#35D5F2]/15"
                  />
                ) : (
                  <div className="h-20 bg-gradient-to-br from-[#0B1F36] via-[#0F2A4A] to-[#2979FF]/25 border-b border-[#35D5F2]/15 px-4 flex items-center justify-between">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[#35D5F2]">
                      {story.category}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        story.status === 'published'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-[#D6B46A]/20 text-[#D6B46A]'
                      }`}
                    >
                      {story.status}
                    </span>
                  </div>
                )}

                <div className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display font-semibold text-base line-clamp-1">{story.title}</h3>
                    <button
                      type="button"
                      onClick={(e) => handleToggleFavourite(story, e)}
                      aria-label="Toggle favourite"
                      className="text-slate-400 hover:text-amber-400 shrink-0"
                    >
                      <Star
                        className={`h-4 w-4 ${story.is_favourite ? 'fill-amber-400 text-amber-400' : ''}`}
                      />
                    </button>
                  </div>
                  <p className="text-xs text-slate-400 line-clamp-2">
                    {story.description || story.content_text || 'Empty draft — tap to write...'}
                  </p>
                  {story.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {story.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-[#2979FF]/15 px-2 py-0.5 text-[10px] text-[#35D5F2]"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="px-4 py-3 border-t border-[#35D5F2]/10 flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  {story.word_count} words • {story.reading_time_min}m
                </span>
                <div className="flex items-center gap-2">
                  <span>{formatRelativeDate(story.updated_at)}</span>
                  <button
                    type="button"
                    onClick={(e) => handleMoveToTrash(story, e)}
                    aria-label="Delete story"
                    className="rounded p-1 hover:bg-rose-500/20 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
