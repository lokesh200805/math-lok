import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Download,
  HardDrive,
  KeyRound,
  Moon,
  Palette,
  RefreshCw,
  Settings,
  Shield,
  Smartphone,
  Sun,
  Upload,
  User,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useStorage } from '../context/StorageContext';
import { useToast } from '../context/ToastContext';
import { formatBytes } from '../lib/activity';
import { downloadStoredBlob } from '../lib/storage';
import { StorageMeterCard } from '../components/storage/StorageMeterCard';
import {
  createVerifiedCloudBackup,
  gatherUniverseExport,
  restoreFromUniversePayload,
  triggerBlobDownload,
  type UniverseExportPayload,
} from '../lib/exporters';
import type { BackupRecord, FontSizeOption } from '../types/database';

const ACCENTS = [
  { name: 'Electric Blue', value: '#2979FF' },
  { name: 'Quantum Cyan', value: '#35D5F2' },
  { name: 'Golden Ratio', value: '#D6B46A' },
  { name: 'Emerald Proof', value: '#10B981' },
  { name: 'Cosmic Violet', value: '#8B5CF6' },
];

export const SettingsPage: React.FC = () => {
  const { user, profile, updateProfile, updatePassword, signOut } = useAuth();
  const { summary: storageSummary, loading: storageLoading, refreshStorage } = useStorage();
  const { notify, confirm } = useToast();

  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [backingUp, setBackingUp] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const restoreFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name);
      setBio(profile.bio);
    }
  }, [profile]);

  const loadStorageAndBackups = useCallback(async () => {
    if (!user) return;
    const [, backupsRes] = await Promise.all([
      refreshStorage(),
      supabase.from('backups').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
    ]);
    setBackups((backupsRes.data ?? []) as BackupRecord[]);
  }, [user, refreshStorage]);

  useEffect(() => {
    loadStorageAndBackups();
  }, [loadStorageAndBackups]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    const { error } = await updateProfile({ display_name: displayName.trim(), bio });
    setSavingProfile(false);
    if (error) notify('Update failed', error, 'error');
    else notify('Profile updated', 'Personal settings saved.', 'success');
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPw.length < 6) {
      notify('Weak password', 'Password must be at least 6 characters.', 'error');
      return;
    }
    setChangingPw(true);
    const { error } = await updatePassword(newPw, currentPw);
    setChangingPw(false);
    if (error) {
      notify('Password update failed', error, 'error');
    } else {
      setCurrentPw('');
      setNewPw('');
      notify('Password changed', 'Your account security credential was updated.', 'success');
    }
  };

  const handleCreateVerifiedBackup = async () => {
    if (!user) return;
    setBackingUp(true);
    try {
      const record = await createVerifiedCloudBackup(user.id);
      setBackups((prev) => [record, ...prev]);
      await loadStorageAndBackups();
      notify(
        'Verified Cloud Backup Created',
        `SHA-256 checksum verified (${record.checksum.slice(0, 12)}...).`,
        'success'
      );
    } catch (err) {
      notify('Backup failed', err instanceof Error ? err.message : 'Backup error', 'error');
    } finally {
      setBackingUp(false);
    }
  };

  const handleDownloadJsonExport = async () => {
    if (!user) return;
    try {
      const payload = await gatherUniverseExport(user.id);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      triggerBlobDownload(blob, `math-lok-export-${new Date().toISOString().slice(0, 10)}.json`);
      notify('Data exported', 'Complete JSON export downloaded.', 'success');
    } catch (err) {
      notify('Export failed', err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  const handleRestoreFromBackupRecord = async (record: BackupRecord) => {
    if (!user) return;
    const ok = await confirm({
      title: 'Restore from Cloud Backup?',
      message: `This will upsert stories, notes, folders, formulas, math entries, and workspace sessions from ${new Date(record.created_at).toLocaleString()}.`,
      confirmLabel: 'Restore Data',
    });
    if (!ok) return;

    setRestoring(true);
    try {
      const data = await downloadStoredBlob({
        bucket: record.storage_bucket || 'vault-files',
        storagePath: record.storage_path,
        provider: record.storage_provider ?? 'supabase',
        filename: 'backup.json',
      });
      const parsed = JSON.parse(await data.text()) as Partial<UniverseExportPayload>;
      const { restoredCount } = await restoreFromUniversePayload(user.id, parsed);
      notify('Restore complete', `Restored ${restoredCount} records from verified cloud backup.`, 'success');
    } catch (err) {
      notify('Restore failed', err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setRestoring(false);
    }
  };

  const handleRestoreFileUpload = async (file: File) => {
    if (!user) return;
    setRestoring(true);
    try {
      const parsed = JSON.parse(await file.text()) as Partial<UniverseExportPayload>;
      const { restoredCount } = await restoreFromUniversePayload(user.id, parsed);
      notify('Restore complete', `Imported ${restoredCount} records from JSON file.`, 'success');
    } catch (err) {
      notify('Invalid backup JSON', err instanceof Error ? err.message : 'Parse error', 'error');
    } finally {
      setRestoring(false);
    }
  };

  const hasUser = Boolean(user);
  void hasUser;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Settings className="h-6 w-6 text-[#35D5F2]" />
          Settings & Personalization
        </h1>
        <p className="text-xs sm:text-sm text-slate-400">
          Profile, theme appearance, storage quota, verified backups, and security
        </p>
      </div>

      {/* 1. Profile Management */}
      <form onSubmit={handleSaveProfile} className="math-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2 font-display font-semibold text-base">
          <User className="h-4 w-4 text-[#35D5F2]" />
          Profile Management
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Display Name</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 px-3.5 py-2 text-sm focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Account Email</label>
            <input
              type="text"
              disabled
              value={user?.email ?? ''}
              className="w-full rounded-xl border border-slate-700/50 bg-slate-950/35 px-3.5 py-2 text-sm text-slate-400"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs text-slate-300 mb-1">Personal Universe Bio / Focus</label>
          <textarea
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Research interests, story genres, mathematical focus..."
            className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 px-3.5 py-2 text-sm focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={savingProfile}
          className="rounded-xl bg-[#2979FF] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-blue-500"
        >
          {savingProfile ? 'Saving...' : 'Save Profile'}
        </button>
      </form>

      {/* 2. Theme, Accent & Typography */}
      <div className="math-card rounded-2xl p-5 space-y-5">
        <div className="flex items-center gap-2 font-display font-semibold text-base">
          <Palette className="h-4 w-4 text-[#D6B46A]" />
          Mathematical Visual Identity
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => updateProfile({ theme: 'dark' })}
            className={`rounded-2xl p-4 border text-left flex items-center gap-3 transition ${
              profile?.theme !== 'light'
                ? 'border-[#35D5F2] bg-[#071426] text-white'
                : 'border-slate-600/30 opacity-75'
            }`}
          >
            <Moon className="h-5 w-5 text-[#35D5F2]" />
            <div>
              <div className="text-sm font-semibold">Mathematical Dark Mode</div>
              <div className="text-xs text-slate-400">Deep Midnight Navy (#071426)</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => updateProfile({ theme: 'light' })}
            className={`rounded-2xl p-4 border text-left flex items-center gap-3 transition ${
              profile?.theme === 'light'
                ? 'border-[#2979FF] bg-white text-slate-900'
                : 'border-slate-600/30 opacity-75'
            }`}
          >
            <Sun className="h-5 w-5 text-[#D6B46A]" />
            <div>
              <div className="text-sm font-semibold">Mathematical Light Mode</div>
              <div className="text-xs text-slate-500">Clean Laboratory Paper (#F3F6FB)</div>
            </div>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-slate-300 mb-2">Accent Color</div>
            <div className="flex items-center gap-2.5">
              {ACCENTS.map((acc) => (
                <button
                  key={acc.value}
                  type="button"
                  title={acc.name}
                  onClick={() => updateProfile({ accent_color: acc.value })}
                  className={`h-7 w-7 rounded-full border-2 transition ${
                    profile?.accent_color === acc.value ? 'border-white scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: acc.value }}
                />
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-300 mb-2">Font Size</div>
            <div className="flex rounded-xl border border-[#35D5F2]/25 bg-slate-950/45 p-1 text-xs">
              {(['small', 'medium', 'large'] as FontSizeOption[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => updateProfile({ font_size: sz })}
                  className={`rounded-lg px-3 py-1 capitalize ${
                    (profile?.font_size ?? 'medium') === sz
                      ? 'bg-[#2979FF] text-white font-semibold'
                      : 'text-slate-400'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Storage & Verified Backup / Restore */}
      <div className="space-y-4">
        <StorageMeterCard
          summary={storageSummary}
          refreshing={storageLoading}
          onRefresh={() => refreshStorage()}
        />

        <div className="math-card rounded-2xl p-5 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-display font-semibold text-base">
              <HardDrive className="h-4 w-4 text-[#35D5F2]" />
              Verified Cloud Backups & Data Export
            </div>
            <span className="text-xs font-mono text-slate-400">
              Max single upload: {formatBytes(storageSummary.maxFileBytes)}
            </span>
          </div>

          <p className="text-[11px] text-slate-400">
            Cloud backups store automatically across your active cloud storage tier (Cloudflare R2 → Backblaze B2 overflow → Supabase fallback) and verify SHA-256 readback before recording in the Backup Ledger.
          </p>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={backingUp}
            onClick={handleCreateVerifiedBackup}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#2979FF] to-[#35D5F2] px-4 py-2 text-xs sm:text-sm font-semibold text-white disabled:opacity-60"
          >
            <CloudUpload className="h-4 w-4" />
            {backingUp ? 'Creating & Verifying...' : 'Create Verified Cloud Backup'}
          </button>

          <button
            type="button"
            onClick={handleDownloadJsonExport}
            className="inline-flex items-center gap-2 rounded-xl border border-[#35D5F2]/30 px-4 py-2 text-xs sm:text-sm font-medium hover:bg-[#2979FF]/15"
          >
            <Download className="h-4 w-4 text-[#35D5F2]" />
            Export All Data (JSON)
          </button>

          <input
            ref={restoreFileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleRestoreFileUpload(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={restoring}
            onClick={() => restoreFileRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-[#D6B46A]/35 px-4 py-2 text-xs sm:text-sm font-medium text-[#D6B46A] hover:bg-[#D6B46A]/15"
          >
            <Upload className="h-4 w-4" />
            Restore from JSON
          </button>
        </div>

        {/* Backup Ledger */}
        <div className="space-y-2">
          <div className="text-xs font-mono uppercase tracking-wider text-slate-400">
            Verified Backup Ledger ({backups.length})
          </div>
          {backups.length === 0 ? (
            <p className="text-xs text-slate-400">
              No verified cloud backups created yet. Click “Create Verified Cloud Backup” above to generate and verify one.
            </p>
          ) : (
            <div className="space-y-2">
              {backups.map((b) => (
                <div
                  key={b.id}
                  className="rounded-xl border border-[#35D5F2]/15 bg-slate-950/40 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      <span>{new Date(b.created_at).toLocaleString()}</span>
                      <span className="font-mono text-slate-400">({formatBytes(b.size_bytes)})</span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      SHA-256: {b.checksum.slice(0, 18)}...
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => handleRestoreFromBackupRecord(b)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#35D5F2]/30 px-2.5 py-1 text-xs text-[#35D5F2] hover:bg-[#35D5F2]/15 self-start sm:self-auto"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      </div>

      {/* 4. Security & Password */}
      <form onSubmit={handlePasswordChange} className="math-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2 font-display font-semibold text-base">
          <Shield className="h-4 w-4 text-emerald-400" />
          Account Security
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Current Password</label>
            <input
              type="password"
              required
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 px-3.5 py-2 text-sm focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">New Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 px-3.5 py-2 text-sm focus:outline-none"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="submit"
            disabled={changingPw}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2979FF] px-4 py-2 text-xs sm:text-sm font-semibold text-white"
          >
            <KeyRound className="h-4 w-4" />
            {changingPw ? 'Updating...' : 'Change Password'}
          </button>
          <button
            type="button"
            onClick={signOut}
            className="rounded-xl border border-rose-500/35 px-4 py-2 text-xs sm:text-sm font-medium text-rose-400 hover:bg-rose-500/15"
          >
            Sign Out Session
          </button>
        </div>
      </form>

      {/* 5. Mobile & PWA Info */}
      <div className="math-card rounded-2xl p-5 space-y-2">
        <div className="flex items-center gap-2 font-display font-semibold text-base">
          <Smartphone className="h-4 w-4 text-[#D6B46A]" />
          Mobile App & PWA Installation
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          MATH LOK ∞ is a Progressive Web App (PWA). On Android Chrome, tap the browser menu (⋮) → <strong>Install app</strong> / <strong>Add to Home screen</strong> for a full-screen standalone app icon and offline shell. A Capacitor Android project is also pre-configured in <code>android/</code> for native APK compilation via Android Studio.
        </p>
      </div>
    </div>
  );
};
