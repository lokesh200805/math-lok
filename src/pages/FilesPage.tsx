import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Archive,
  Camera,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Eye,
  File as FileIcon,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Grid,
  Image as ImageIcon,
  List,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useStorage } from '../context/StorageContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatRelativeDate, logActivity, markItemViewed } from '../lib/activity';
import {
  copyStoredFile,
  downloadStoredBlob,
  getExtension,
  getSignedFileAccess,
  uploadFileWithProgress,
  validateVaultFile,
} from '../lib/storage';
import { SUPPORTED_FILE_EXTENSIONS, type Folder as FolderType, type VaultFile } from '../types/database';
import { FilePreviewModal } from '../components/modals/FilePreviewModal';

interface UploadTask {
  id: string;
  name: string;
  progress: number;
  status: 'uploading' | 'done' | 'error';
  error?: string;
}

export const FilesPage: React.FC = () => {
  const { user } = useAuth();
  const { summary: storageSummary, validateUploadCapacity, refreshStorage } = useStorage();
  const { notify, confirm } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [files, setFiles] = useState<VaultFile[]>([]);
  const [folders, setFolders] = useState<FolderType[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'size_desc' | 'size_asc' | 'name_asc'>('date_desc');
  const [dragOver, setDragOver] = useState(false);
  const [uploads, setUploads] = useState<UploadTask[]>([]);

  // Modals & action states
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFile, setRenamingFile] = useState<VaultFile | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [movingFile, setMovingFile] = useState<VaultFile | null>(null);
  const [moveTargetFolderId, setMoveTargetFolderId] = useState<string>('');
  const [previewFile, setPreviewFile] = useState<VaultFile | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewProxyUrl, setPreviewProxyUrl] = useState<string | null>(null);
  const [lastTrashedFile, setLastTrashedFile] = useState<VaultFile | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const [filesRes, foldersRes] = await Promise.all([
      supabase
        .from('files')
        .select('*')
        .eq('user_id', user.id)
        .is('deleted_at', null)
        .order('created_at', { ascending: false }),
      supabase
        .from('folders')
        .select('*')
        .eq('user_id', user.id)
        .eq('scope', 'files')
        .is('deleted_at', null)
        .order('name', { ascending: true }),
    ]);

    if (filesRes.error) notify('Failed to load files', filesRes.error.message, 'error');
    else setFiles((filesRes.data ?? []) as VaultFile[]);

    if (foldersRes.error) notify('Failed to load folders', foldersRes.error.message, 'error');
    else setFolders((foldersRes.data ?? []) as FolderType[]);

    setLoading(false);
  }, [user, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleOpenPreview = useCallback(
    async (file: VaultFile) => {
      if (!user) return;
      try {
        const access = await getSignedFileAccess({
          fileId: file.id,
          bucket: file.storage_bucket || 'vault-files',
          storagePath: file.storage_path,
          provider: file.storage_provider ?? 'supabase',
          expiresInSeconds: 900,
        });
        setPreviewUrl(access.signedUrl);
        setPreviewProxyUrl(access.proxyUrl);
        setPreviewFile(file);
        await markItemViewed({
          userId: user.id,
          entityType: 'file',
          entityId: file.id,
          entityTitle: file.name,
        });
      } catch (err) {
        notify('Preview failed', err instanceof Error ? err.message : 'Cannot generate signed URL', 'error');
      }
    },
    [user, notify]
  );

  // Handle ?preview=<id>, ?folder=<id>, or ?upload=1
  useEffect(() => {
    if (loading) return;
    const previewId = searchParams.get('preview');
    const folderIdParam = searchParams.get('folder');
    const uploadFlag = searchParams.get('upload');
    if (previewId) {
      const match = files.find((f) => f.id === previewId);
      if (match) {
        handleOpenPreview(match);
        setSearchParams({}, { replace: true });
      }
    } else if (folderIdParam) {
      setCurrentFolderId(folderIdParam);
      setSearchParams({}, { replace: true });
    } else if (uploadFlag === '1') {
      setSearchParams({}, { replace: true });
      fileInputRef.current?.click();
    }
  }, [loading, files, searchParams, setSearchParams, handleOpenPreview]);

  const handleUploadFiles = async (selectedList: FileList | File[]) => {
    if (!user) return;
    const fileArray = Array.from(selectedList);
    if (fileArray.length === 0) return;

    for (const file of fileArray) {
      const validationError = validateVaultFile(file, storageSummary.maxFileBytes);
      const taskId = crypto.randomUUID();
      if (validationError) {
        setUploads((prev) => [
          ...prev,
          { id: taskId, name: file.name, progress: 0, status: 'error', error: validationError },
        ]);
        notify('File rejected', validationError, 'error');
        continue;
      }

      const capCheck = await validateUploadCapacity(file.size);
      if (!capCheck.allowed) {
        setUploads((prev) => [
          ...prev,
          { id: taskId, name: file.name, progress: 0, status: 'error', error: capCheck.reason },
        ]);
        notify('Storage limit reached', capCheck.reason, 'error');
        continue;
      }

      setUploads((prev) => [
        ...prev,
        { id: taskId, name: file.name, progress: 5, status: 'uploading' },
      ]);

      try {
        const { storagePath, provider, bucket, etag, allocationReason } = await uploadFileWithProgress({
          bucket: 'vault-files',
          userId: user.id,
          file,
          uploadKind: 'vault',
          onProgress: (percent) => {
            setUploads((prev) =>
              prev.map((u) => (u.id === taskId ? { ...u, progress: percent } : u))
            );
          },
        });

        const ext = getExtension(file.name);
        const { data, error } = await supabase
          .from('files')
          .insert({
            user_id: user.id,
            folder_id: currentFolderId,
            name: file.name,
            original_name: file.name,
            storage_path: storagePath,
            storage_provider: provider,
            storage_bucket: bucket,
            object_etag: etag,
            mime_type: file.type || 'application/octet-stream',
            extension: ext,
            size_bytes: file.size,
          })
          .select()
          .single();

        if (error || !data) throw new Error(error?.message ?? 'Database record failed');

        const inserted = data as VaultFile;
        setFiles((prev) => [inserted, ...prev]);
        setUploads((prev) =>
          prev.map((u) => (u.id === taskId ? { ...u, progress: 100, status: 'done' } : u))
        );
        await logActivity({
          userId: user.id,
          action: 'uploaded',
          entityType: 'file',
          entityId: inserted.id,
          entityTitle: inserted.name,
          details: {
            size_bytes: inserted.size_bytes,
            extension: inserted.extension,
            storage_provider: provider,
            allocation_reason: allocationReason,
          },
        });
        await refreshStorage();
        if (allocationReason === 'overflow_b2') {
          notify('Stored on Backblaze B2 (Overflow)', `"${file.name}" automatically routed to B2 overflow storage.`, 'info');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed';
        setUploads((prev) =>
          prev.map((u) => (u.id === taskId ? { ...u, status: 'error', error: msg } : u))
        );
        notify(`Upload failed: ${file.name}`, msg, 'error');
      }
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newFolderName.trim()) return;
    const { data, error } = await supabase
      .from('folders')
      .insert({
        user_id: user.id,
        scope: 'files',
        name: newFolderName.trim(),
        parent_id: currentFolderId,
      })
      .select()
      .single();

    if (error || !data) {
      notify('Could not create folder', error?.message ?? 'Error', 'error');
      return;
    }
    setFolders((prev) => [...prev, data as FolderType].sort((a, b) => a.name.localeCompare(b.name)));
    setNewFolderName('');
    setNewFolderOpen(false);
    notify('Folder created', `Folder "${(data as FolderType).name}" ready.`, 'success');
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !renamingFile || !renameValue.trim()) return;
    const { data, error } = await supabase
      .from('files')
      .update({ name: renameValue.trim() })
      .eq('id', renamingFile.id)
      .eq('user_id', user.id)
      .select()
      .single();

    if (error || !data) {
      notify('Rename failed', error?.message ?? 'Error', 'error');
      return;
    }
    setFiles((prev) => prev.map((f) => (f.id === renamingFile.id ? (data as VaultFile) : f)));
    setRenamingFile(null);
    notify('Renamed', 'File name updated.', 'success');
  };

  const handleMoveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !movingFile) return;
    const nextFolder = moveTargetFolderId || null;
    const { data, error } = await supabase
      .from('files')
      .update({ folder_id: nextFolder })
      .eq('id', movingFile.id)
      .eq('user_id', user.id)
      .select()
      .single();

    if (error || !data) {
      notify('Move failed', error?.message ?? 'Error', 'error');
      return;
    }
    setFiles((prev) => prev.map((f) => (f.id === movingFile.id ? (data as VaultFile) : f)));
    setMovingFile(null);
    notify('File moved', 'Folder location updated.', 'success');
  };

  const handleCopyFile = async (file: VaultFile) => {
    if (!user) return;
    const capCheck = await validateUploadCapacity(file.size_bytes);
    if (!capCheck.allowed) {
      notify('Copy blocked by storage limit', capCheck.reason, 'error');
      return;
    }
    try {
      const { file: copied, allocationReason } = await copyStoredFile(file.id);
      setFiles((prev) => [copied, ...prev]);
      await refreshStorage();
      notify(
        'File copied',
        allocationReason === 'overflow_b2'
          ? `Created "${copied.name}" in Backblaze B2 overflow.`
          : `Created "${copied.name}".`,
        'success'
      );
    } catch (err) {
      notify('Copy failed', err instanceof Error ? err.message : 'Storage copy error', 'error');
    }
  };

  const handleDownloadFile = async (file: VaultFile) => {
    try {
      const blob = await downloadStoredBlob({
        fileId: file.id,
        bucket: file.storage_bucket || 'vault-files',
        storagePath: file.storage_path,
        provider: file.storage_provider ?? 'supabase',
        filename: file.name,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      notify('Download failed', err instanceof Error ? err.message : 'Cannot download', 'error');
    }
  };

  const handleDeleteFile = async (file: VaultFile) => {
    if (!user) return;
    const ok = await confirm({
      title: 'Move file to Trash?',
      message: `"${file.name}" will move to the Recycle Bin where it can be restored.`,
      confirmLabel: 'Move to Trash',
    });
    if (!ok) return;

    const { error } = await supabase
      .from('files')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', file.id)
      .eq('user_id', user.id);

    if (error) {
      notify('Delete failed', error.message, 'error');
      return;
    }
    await logActivity({
      userId: user.id,
      action: 'deleted',
      entityType: 'file',
      entityId: file.id,
      entityTitle: file.name,
    });
    setFiles((prev) => prev.filter((f) => f.id !== file.id));
    setLastTrashedFile(file);
    notify('Moved to Trash', `"${file.name}" moved to Recycle Bin.`, 'info');
  };

  const handleRestoreLast = async () => {
    if (!user || !lastTrashedFile) return;
    const { data, error } = await supabase
      .from('files')
      .update({ deleted_at: null })
      .eq('id', lastTrashedFile.id)
      .eq('user_id', user.id)
      .select()
      .single();
    if (!error && data) {
      setFiles((prev) => [data as VaultFile, ...prev]);
      setLastTrashedFile(null);
      notify('Restored', `"${(data as VaultFile).name}" restored.`, 'success');
    }
  };

  const handleToggleFavourite = async (file: VaultFile) => {
    if (!user) return;
    const nextFav = !file.is_favourite;
    const { error } = await supabase
      .from('files')
      .update({ is_favourite: nextFav })
      .eq('id', file.id)
      .eq('user_id', user.id);
    if (!error) {
      setFiles((prev) => prev.map((f) => (f.id === file.id ? { ...f, is_favourite: nextFav } : f)));
    }
  };

  const breadcrumbs = useMemo(() => {
    const chain: FolderType[] = [];
    let cursor = currentFolderId;
    const map = new Map(folders.map((f) => [f.id, f]));
    while (cursor && map.has(cursor)) {
      const f = map.get(cursor)!;
      chain.unshift(f);
      cursor = f.parent_id;
    }
    return chain;
  }, [folders, currentFolderId]);

  const childFolders = useMemo(
    () => folders.filter((f) => f.parent_id === currentFolderId),
    [folders, currentFolderId]
  );

  const visibleFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = files.filter((f) => {
      // When searching globally inside Files, match across folders; otherwise scope to current folder
      if (!q && f.folder_id !== currentFolderId) return false;
      if (typeFilter !== 'all' && f.extension.toLowerCase() !== typeFilter) return false;
      if (!q) return true;
      return f.name.toLowerCase().includes(q) || f.extension.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'date_asc') return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      if (sortBy === 'size_desc') return b.size_bytes - a.size_bytes;
      if (sortBy === 'size_asc') return a.size_bytes - b.size_bytes;
      if (sortBy === 'name_asc') return a.name.localeCompare(b.name);
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [files, currentFolderId, searchQuery, typeFilter, sortBy]);

  const renderFileIcon = (ext: string) => {
    const e = ext.toLowerCase();
    if (['jpg', 'jpeg', 'png', 'webp'].includes(e)) return <ImageIcon className="h-5 w-5 text-[#35D5F2]" />;
    if (['xls', 'xlsx', 'csv'].includes(e)) return <FileSpreadsheet className="h-5 w-5 text-emerald-400" />;
    if (['zip'].includes(e)) return <Archive className="h-5 w-5 text-[#D6B46A]" />;
    if (['pdf', 'doc', 'docx', 'txt'].includes(e)) return <FileText className="h-5 w-5 text-[#2979FF]" />;
    return <FileIcon className="h-5 w-5 text-slate-300" />;
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <FolderOpen className="h-6 w-6 text-[#35D5F2]" />
            My Files
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Encrypted cloud vault • Supports PDF, Office docs, spreadsheets, images, and ZIP (max {formatBytes(storageSummary.maxFileBytes)}/file)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.jpg,.jpeg,.png,.webp,.zip"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) handleUploadFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) handleUploadFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => setNewFolderOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#35D5F2]/30 px-3 py-2 text-xs sm:text-sm font-medium hover:bg-[#35D5F2]/15 transition"
          >
            <FolderPlus className="h-4 w-4 text-[#D6B46A]" />
            New Folder
          </button>

          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="sm:hidden inline-flex items-center gap-1.5 rounded-xl border border-[#D6B46A]/40 px-3 py-2 text-xs font-medium text-[#D6B46A]"
          >
            <Camera className="h-4 w-4" />
            Camera
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2979FF] to-[#35D5F2] px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-lg shadow-blue-500/20 hover:brightness-110 transition"
          >
            <Upload className="h-4 w-4" />
            Upload Files
          </button>
        </div>
      </div>

      {/* Restore Quick Banner */}
      {lastTrashedFile && (
        <div className="math-panel rounded-xl px-4 py-2.5 flex items-center justify-between text-xs border border-[#D6B46A]/35">
          <span>
            Moved <strong>{lastTrashedFile.name}</strong> to Trash.
          </span>
          <button
            type="button"
            onClick={handleRestoreLast}
            className="inline-flex items-center gap-1 font-semibold text-[#35D5F2] hover:underline"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Undo / Restore
          </button>
        </div>
      )}

      {/* Compact Live Storage Status Bar */}
      <div className="math-card rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border border-[#35D5F2]/20">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-mono text-[#35D5F2]">{storageSummary.provider}</span>
          <span className="font-mono text-slate-300">
            Used: <strong className="text-[#35D5F2]">{formatBytes(storageSummary.usedBytes)}</strong> of{' '}
            <strong>{formatBytes(storageSummary.quotaBytes)}</strong>
          </span>
          <span className="font-mono text-emerald-400">
            {formatBytes(storageSummary.remainingBytes)} remaining
          </span>
        </div>
        <div className="flex items-center gap-3 sm:w-64">
          <div className="flex-1 h-2 rounded-full bg-slate-900 overflow-hidden">
            <div
              className={`h-full transition-all ${
                storageSummary.statusLevel === 'full' || storageSummary.statusLevel === 'critical'
                  ? 'bg-rose-500'
                  : storageSummary.statusLevel === 'warning'
                  ? 'bg-amber-400'
                  : 'bg-gradient-to-r from-[#2979FF] to-[#35D5F2]'
              }`}
              style={{ width: `${storageSummary.usedBytes > 0 ? Math.max(2, storageSummary.usagePercent) : 0}%` }}
            />
          </div>
          <span className="text-[11px] font-mono text-[#D6B46A]">
            {storageSummary.usagePercent > 0 && storageSummary.usagePercent < 0.1
              ? '<0.1%'
              : `${storageSummary.usagePercent.toFixed(storageSummary.usagePercent < 10 ? 1 : 0)}%`}
          </span>
        </div>
      </div>

      {/* Drag & Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files?.length) {
            handleUploadFiles(e.dataTransfer.files);
          }
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`cursor-pointer rounded-2xl border-2 border-dashed p-5 text-center transition ${
          dragOver
            ? 'border-[#35D5F2] bg-[#35D5F2]/10 scale-[1.01]'
            : 'border-[#35D5F2]/25 bg-slate-950/30 hover:border-[#35D5F2]/50'
        }`}
      >
        <Upload className="h-6 w-6 text-[#35D5F2] mx-auto mb-1.5" />
        <p className="text-xs sm:text-sm font-medium">
          Drag & drop files here, or tap to pick from device / gallery
        </p>
        <p className="text-[11px] text-slate-400 mt-0.5">
          PDF, DOCX, PPTX, XLSX, CSV, TXT, JPG, PNG, WEBP, ZIP
        </p>
      </div>

      {/* Upload Progress Bars */}
      {uploads.length > 0 && (
        <div className="math-card rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-mono text-[#35D5F2]">
            <span>UPLOAD QUEUE</span>
            <button
              type="button"
              onClick={() => setUploads((prev) => prev.filter((u) => u.status === 'uploading'))}
              className="text-slate-400 hover:text-white"
            >
              Clear finished
            </button>
          </div>
          {uploads.map((task) => (
            <div key={task.id} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="truncate font-medium">{task.name}</span>
                <span
                  className={`font-mono ${
                    task.status === 'error'
                      ? 'text-rose-400'
                      : task.status === 'done'
                      ? 'text-emerald-400'
                      : 'text-[#35D5F2]'
                  }`}
                >
                  {task.status === 'error' ? 'Failed' : `${task.progress}%`}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-200 ${
                    task.status === 'error'
                      ? 'bg-rose-500'
                      : task.status === 'done'
                      ? 'bg-emerald-400'
                      : 'bg-gradient-to-r from-[#2979FF] to-[#35D5F2]'
                  }`}
                  style={{ width: `${task.progress}%` }}
                />
              </div>
              {task.error && <p className="text-[11px] text-rose-400">{task.error}</p>}
            </div>
          ))}
        </div>
      )}

      {/* Search, Filter, Sort & View Controls */}
      <div className="math-card rounded-2xl p-3.5 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search files across archive..."
            className="w-full rounded-xl border border-[#35D5F2]/20 bg-slate-950/45 pl-10 pr-4 py-2 text-sm focus:border-[#35D5F2] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-xl border border-[#35D5F2]/20 bg-slate-950/75 px-3 py-2 text-xs"
          >
            <option value="all">All Types</option>
            {SUPPORTED_FILE_EXTENSIONS.map((ext) => (
              <option key={ext} value={ext}>{ext.toUpperCase()}</option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="rounded-xl border border-[#35D5F2]/20 bg-slate-950/75 px-3 py-2 text-xs"
          >
            <option value="date_desc">Newest Upload</option>
            <option value="date_asc">Oldest Upload</option>
            <option value="size_desc">Largest Size</option>
            <option value="size_asc">Smallest Size</option>
            <option value="name_asc">Name A–Z</option>
          </select>

          <div className="flex rounded-xl border border-[#35D5F2]/20 bg-slate-950/45 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`rounded-lg p-1.5 ${viewMode === 'grid' ? 'bg-[#2979FF] text-white' : 'text-slate-400'}`}
            >
              <Grid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`rounded-lg p-1.5 ${viewMode === 'list' ? 'bg-[#2979FF] text-white' : 'text-slate-400'}`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Breadcrumbs */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono">
        <button
          type="button"
          onClick={() => setCurrentFolderId(null)}
          className={`rounded-lg px-2.5 py-1 transition ${
            currentFolderId === null ? 'bg-[#2979FF]/25 text-[#35D5F2]' : 'text-slate-400 hover:text-white'
          }`}
        >
          Root Archive
        </button>
        {breadcrumbs.map((folder) => (
          <React.Fragment key={folder.id}>
            <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
            <button
              type="button"
              onClick={() => setCurrentFolderId(folder.id)}
              className={`rounded-lg px-2.5 py-1 transition ${
                currentFolderId === folder.id
                  ? 'bg-[#2979FF]/25 text-[#35D5F2]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {folder.name}
            </button>
          </React.Fragment>
        ))}
      </div>

      {/* Folders Row */}
      {!searchQuery.trim() && childFolders.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          {childFolders.map((folder) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => setCurrentFolderId(folder.id)}
              className="math-card math-card-hover rounded-xl p-3 flex items-center gap-2.5 text-left"
            >
              <Folder className="h-5 w-5 text-[#D6B46A] shrink-0" />
              <span className="text-xs sm:text-sm font-medium truncate">{folder.name}</span>
            </button>
          ))}
        </div>
      )}

      {/* Files Grid or List */}
      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 rounded-2xl math-card animate-pulse" />
          ))}
        </div>
      ) : visibleFiles.length === 0 ? (
        <div className="math-card rounded-2xl p-10 text-center space-y-2">
          <FolderOpen className="h-10 w-10 text-[#35D5F2]/50 mx-auto" />
          <div className="font-display font-semibold">No files in this view</div>
          <p className="text-xs text-slate-400">Upload documents, PDFs, spreadsheets, or images above.</p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {visibleFiles.map((file) => (
            <div
              key={file.id}
              className="math-card math-card-hover rounded-2xl p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="rounded-xl bg-slate-950/50 p-2.5 border border-[#35D5F2]/15">
                    {renderFileIcon(file.extension)}
                  </div>
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => handleOpenPreview(file)}
                      className="text-sm font-semibold truncate block max-w-full text-left hover:text-[#35D5F2]"
                    >
                      {file.name}
                    </button>
                    <div className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
                      <span>{file.extension.toUpperCase()} • {formatBytes(file.size_bytes)}</span>
                      <span className="rounded bg-slate-900/80 border border-[#35D5F2]/20 px-1.5 py-0.2 text-[9px] uppercase text-[#35D5F2]">
                        {file.storage_provider === 'r2'
                          ? 'R2'
                          : file.storage_provider === 'b2'
                          ? 'B2'
                          : 'Vault'}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleFavourite(file)}
                  aria-label="Toggle favourite"
                  className="text-slate-400 hover:text-amber-400 shrink-0"
                >
                  <Star className={`h-4 w-4 ${file.is_favourite ? 'fill-amber-400 text-amber-400' : ''}`} />
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-[#35D5F2]/10">
                <span>{formatRelativeDate(file.created_at)}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title="Preview"
                    onClick={() => handleOpenPreview(file)}
                    className="rounded-lg p-1.5 hover:bg-[#2979FF]/20 text-[#35D5F2]"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Download"
                    onClick={() => handleDownloadFile(file)}
                    className="rounded-lg p-1.5 hover:bg-slate-800/50"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Rename"
                    onClick={() => {
                      setRenamingFile(file);
                      setRenameValue(file.name);
                    }}
                    className="rounded-lg p-1.5 hover:bg-slate-800/50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Move"
                    onClick={() => {
                      setMovingFile(file);
                      setMoveTargetFolderId(file.folder_id ?? '');
                    }}
                    className="rounded-lg p-1.5 hover:bg-slate-800/50"
                  >
                    <FolderInput className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Copy"
                    onClick={() => handleCopyFile(file)}
                    className="rounded-lg p-1.5 hover:bg-slate-800/50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    onClick={() => handleDeleteFile(file)}
                    className="rounded-lg p-1.5 hover:bg-rose-500/20 text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="math-card rounded-2xl overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#35D5F2]/15 text-[11px] font-mono uppercase text-slate-400">
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Size</th>
                <th className="px-4 py-3">Uploaded</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleFiles.map((file) => (
                <tr key={file.id} className="border-b border-[#35D5F2]/10 hover:bg-slate-900/35">
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleOpenPreview(file)}
                      className="flex items-center gap-2.5 font-medium hover:text-[#35D5F2] text-left"
                    >
                      {renderFileIcon(file.extension)}
                      <span className="truncate max-w-[240px]">{file.name}</span>
                    </button>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-400">
                    {file.extension.toUpperCase()}{' '}
                    <span className="ml-1 rounded bg-slate-900/80 border border-[#35D5F2]/20 px-1.5 py-0.5 text-[9px] uppercase text-[#35D5F2]">
                      {file.storage_provider === 'r2' ? 'R2' : file.storage_provider === 'b2' ? 'B2' : 'Vault'}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{formatBytes(file.size_bytes)}</td>
                  <td className="px-4 py-3 text-xs text-slate-400">
                    {new Date(file.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleToggleFavourite(file)}
                        className="p-1.5 text-slate-400 hover:text-amber-400"
                      >
                        <Star className={`h-3.5 w-3.5 ${file.is_favourite ? 'fill-amber-400 text-amber-400' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenPreview(file)}
                        className="p-1.5 text-[#35D5F2]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadFile(file)}
                        className="p-1.5"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingFile(file);
                          setRenameValue(file.name);
                        }}
                        className="p-1.5"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMovingFile(file);
                          setMoveTargetFolderId(file.folder_id ?? '');
                        }}
                        className="p-1.5"
                      >
                        <FolderInput className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyFile(file)}
                        className="p-1.5"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteFile(file)}
                        className="p-1.5 text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* New Folder Modal */}
      {newFolderOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <form onSubmit={handleCreateFolder} className="math-panel w-full max-w-sm rounded-2xl p-5 border border-[#35D5F2]/30 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold">Create Folder</h3>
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
              placeholder="Folder name..."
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

      {/* Rename Modal */}
      {renamingFile && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <form onSubmit={handleRenameSubmit} className="math-panel w-full max-w-sm rounded-2xl p-5 border border-[#35D5F2]/30 space-y-4">
            <h3 className="font-display font-semibold">Rename File</h3>
            <input
              type="text"
              required
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 px-3.5 py-2 text-sm focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRenamingFile(null)} className="rounded-xl px-3 py-1.5 text-xs">
                Cancel
              </button>
              <button type="submit" className="rounded-xl bg-[#2979FF] px-4 py-1.5 text-xs font-semibold text-white">
                Save Name
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Move Folder Modal */}
      {movingFile && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <form onSubmit={handleMoveSubmit} className="math-panel w-full max-w-sm rounded-2xl p-5 border border-[#35D5F2]/30 space-y-4">
            <h3 className="font-display font-semibold">Move “{movingFile.name}”</h3>
            <select
              value={moveTargetFolderId}
              onChange={(e) => setMoveTargetFolderId(e.target.value)}
              className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/75 px-3 py-2 text-sm"
            >
              <option value="">Root Archive</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setMovingFile(null)} className="rounded-xl px-3 py-1.5 text-xs">
                Cancel
              </button>
              <button type="submit" className="rounded-xl bg-[#2979FF] px-4 py-1.5 text-xs font-semibold text-white">
                Move Here
              </button>
            </div>
          </form>
        </div>
      )}

      <FilePreviewModal
        file={previewFile}
        signedUrl={previewUrl}
        proxyUrl={previewProxyUrl}
        onClose={() => {
          setPreviewFile(null);
          setPreviewUrl(null);
          setPreviewProxyUrl(null);
        }}
        onDownload={handleDownloadFile}
      />
    </div>
  );
};
