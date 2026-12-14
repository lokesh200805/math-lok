import React from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Cloud,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Image as ImageIcon,
  Layers,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { formatBytes } from '../../lib/activity';
import type { ProviderQuotaStatus, StorageSummary } from '../../types/database';

interface StorageMeterCardProps {
  summary: StorageSummary;
  compact?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  onManageClick?: () => void;
}

const ProviderTile: React.FC<{
  tile: ProviderQuotaStatus;
  roleLabel: string;
  overflowActive?: boolean;
}> = ({ tile, roleLabel, overflowActive = false }) => {
  const pct =
    tile.connected && tile.quotaBytes > 0
      ? Math.min(100, (tile.usedBytes / tile.quotaBytes) * 100)
      : 0;

  return (
    <div className="rounded-xl bg-slate-950/55 border border-[#35D5F2]/15 p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 font-display font-semibold text-xs sm:text-sm text-slate-100">
            <Cloud className="h-3.5 w-3.5 text-[#35D5F2]" />
            <span>{tile.label}</span>
          </div>
          <div className="text-[11px] font-mono text-slate-400">{roleLabel}</div>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-mono font-semibold border ${
            tile.connected
              ? overflowActive
                ? 'bg-[#D6B46A]/15 border-[#D6B46A]/40 text-[#D6B46A]'
                : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
              : tile.configured
              ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
              : 'bg-slate-800/70 border-slate-600/40 text-slate-300'
          }`}
        >
          {tile.connected ? (
            <>
              <CheckCircle2 className="h-2.5 w-2.5" />
              {overflowActive ? 'Active Overflow' : 'Connected'}
            </>
          ) : tile.configured ? (
            <>
              <ShieldAlert className="h-2.5 w-2.5" />
              Error
            </>
          ) : (
            'Not Configured'
          )}
        </span>
      </div>

      {tile.connected ? (
        <>
          <div className="h-2 rounded-full bg-slate-900 border border-[#35D5F2]/15 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                pct >= 95
                  ? 'bg-rose-500'
                  : pct >= 80
                  ? 'bg-amber-400'
                  : 'bg-gradient-to-r from-[#2979FF] to-[#35D5F2]'
              }`}
              style={{ width: `${tile.usedBytes > 0 ? Math.max(2, pct) : 0}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
            <span className="text-slate-300">
              {formatBytes(tile.usedBytes)} / <strong className="text-[#35D5F2]">{formatBytes(tile.quotaBytes)}</strong>
            </span>
            <span className="text-emerald-400">{formatBytes(tile.remainingBytes)} free</span>
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
            <span>Bucket: {tile.bucketName}</span>
            <span>{tile.fileCount} files</span>
          </div>
        </>
      ) : (
        <div className="space-y-1.5 text-[11px]">
          <div className="flex items-center justify-between font-mono text-slate-400">
            <span>Active capacity: 0 B</span>
            <span>Free tier limit: {formatBytes(tile.configuredLimitBytes)}</span>
          </div>
          {tile.error ? (
            <p className="text-rose-300 text-[11px] break-words">{tile.error}</p>
          ) : (
            <p className="text-slate-400">
              Missing server env:{' '}
              <code className="text-[#D6B46A]">{tile.missingEnv.join(', ')}</code>
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export const StorageMeterCard: React.FC<StorageMeterCardProps> = ({
  summary,
  compact = false,
  refreshing = false,
  onRefresh,
  onManageClick,
}) => {
  const pct = summary.usagePercent;
  const pctLabel = pct > 0 && pct < 0.1 ? '< 0.1%' : `${pct.toFixed(pct < 10 ? 1 : 0)}%`;
  const bothExternalConnected = summary.r2.connected && summary.b2.connected;
  const anyExternalConnected = summary.r2.connected || summary.b2.connected;
  const overflowActive = summary.r2.connected && summary.b2.connected && summary.r2.remainingBytes <= 0;

  const barGradient =
    summary.statusLevel === 'full' || summary.statusLevel === 'critical'
      ? 'from-rose-500 to-amber-500'
      : summary.statusLevel === 'warning'
      ? 'from-amber-400 to-[#D6B46A]'
      : 'from-[#2979FF] via-[#35D5F2] to-[#D6B46A]';

  const statusBadgeText = bothExternalConnected
    ? `${formatBytes(summary.combinedExternalQuotaBytes)} Free Pool (R2 + B2)`
    : summary.r2.connected
    ? `R2 Active (${formatBytes(summary.r2.quotaBytes)}) • B2 Pending`
    : summary.b2.connected
    ? `B2 Active (${formatBytes(summary.b2.quotaBytes)}) • R2 Pending`
    : summary.apiReachable
    ? 'Supabase Fallback (1 GB) • Setup R2/B2'
    : 'Offline Cache View (Supabase)';

  const fileCategories = [
    {
      key: 'documents',
      label: 'PDF & Docs',
      icon: FileText,
      color: 'text-[#2979FF]',
      stats: summary.byCategory.documents,
    },
    {
      key: 'spreadsheets',
      label: 'Data & Sheets',
      icon: FileSpreadsheet,
      color: 'text-emerald-400',
      stats: summary.byCategory.spreadsheets,
    },
    {
      key: 'images',
      label: 'Images',
      icon: ImageIcon,
      color: 'text-[#35D5F2]',
      stats: summary.byCategory.images,
    },
    {
      key: 'archives',
      label: 'Archives',
      icon: Archive,
      color: 'text-[#D6B46A]',
      stats: summary.byCategory.archives,
    },
    {
      key: 'other',
      label: 'Other / Backups',
      icon: Layers,
      color: 'text-violet-400',
      stats: {
        bytes: summary.byCategory.other.bytes + summary.backupsBytes,
        count: summary.byCategory.other.count,
      },
    },
  ];

  return (
    <div className="math-card rounded-2xl p-4 sm:p-5 space-y-4 border border-[#35D5F2]/20">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="rounded-xl bg-[#2979FF]/15 p-2 border border-[#35D5F2]/25">
            <HardDrive className="h-4 w-4 text-[#35D5F2]" />
          </div>
          <div>
            <div className="font-display font-semibold text-sm sm:text-base">
              Multi-Cloud Storage Architecture
            </div>
            <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-1.5">
              <span>Active Routing:</span>
              <span className="text-[#35D5F2]">
                {bothExternalConnected
                  ? 'Cloudflare R2 (Primary) → Backblaze B2 (Auto-Overflow)'
                  : summary.r2.connected
                  ? 'Cloudflare R2 (Primary)'
                  : summary.b2.connected
                  ? 'Backblaze B2'
                  : 'Supabase Private Vault (R2 & B2 awaiting credentials)'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-mono font-semibold border ${
              bothExternalConnected
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : anyExternalConnected
                ? 'bg-[#35D5F2]/15 border-[#35D5F2]/35 text-[#35D5F2]'
                : 'bg-[#D6B46A]/15 border-[#D6B46A]/40 text-[#D6B46A]'
            }`}
          >
            {statusBadgeText}
          </span>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              title="Re-verify live Cloudflare R2 & Backblaze B2 bucket connections"
              className="inline-flex items-center gap-1 rounded-xl border border-[#35D5F2]/25 px-2.5 py-1 text-xs text-slate-300 hover:text-[#35D5F2] hover:border-[#35D5F2]/50 transition disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
              Verify
            </button>
          )}
          {onManageClick && (
            <button
              type="button"
              onClick={onManageClick}
              className="rounded-xl border border-[#35D5F2]/25 px-3 py-1 text-xs text-[#35D5F2] hover:bg-[#35D5F2]/15 transition"
            >
              Details
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
        <div className="rounded-xl bg-slate-950/45 border border-[#35D5F2]/10 p-2.5">
          <div className="text-slate-400">Available Capacity</div>
          <div className="font-display text-base font-bold text-slate-100 mt-0.5">
            {formatBytes(summary.quotaBytes)}
          </div>
        </div>
        <div className="rounded-xl bg-slate-950/45 border border-[#35D5F2]/10 p-2.5">
          <div className="text-slate-400">Used Storage</div>
          <div className="font-display text-base font-bold text-[#35D5F2] mt-0.5">
            {formatBytes(summary.usedBytes)}
          </div>
        </div>
        <div className="rounded-xl bg-slate-950/45 border border-[#35D5F2]/10 p-2.5">
          <div className="text-slate-400">Remaining</div>
          <div className="font-display text-base font-bold text-emerald-400 mt-0.5">
            {formatBytes(summary.remainingBytes)}
          </div>
        </div>
        <div className="rounded-xl bg-slate-950/45 border border-[#35D5F2]/10 p-2.5">
          <div className="text-slate-400">Usage %</div>
          <div className="font-display text-base font-bold text-[#D6B46A] mt-0.5">
            {pctLabel}
          </div>
        </div>
        <div className="rounded-xl bg-slate-950/45 border border-[#35D5F2]/10 p-2.5 col-span-2 sm:col-span-1">
          <div className="text-slate-400">Uploaded Files</div>
          <div className="font-display text-base font-bold text-slate-100 mt-0.5">
            {summary.totalFileCount}
            {summary.trashedFileCount > 0 && (
              <span className="text-[10px] font-mono text-slate-400 ml-1.5">
                ({summary.trashedFileCount} trash)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Overall Progress Bar */}
      <div className="space-y-1.5">
        <div className="h-3 rounded-full bg-slate-900/80 border border-[#35D5F2]/15 overflow-hidden p-0.5">
          <div
            className={`h-full rounded-full bg-gradient-to-r ${barGradient} transition-all duration-300`}
            style={{ width: `${summary.usedBytes > 0 ? Math.max(2, pct) : 0}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
          <span>Max single upload: {formatBytes(summary.maxFileBytes)}</span>
          <span>
            Active: {formatBytes(summary.activeFilesBytes)} • Trash: {formatBytes(summary.trashedFilesBytes)} • Supabase DB/Vault: {formatBytes(summary.supabase.usedBytes)} / {formatBytes(summary.supabase.quotaBytes)}
          </span>
        </div>
      </div>

      {/* R2 + B2 Provider Cards */}
      <div className="grid md:grid-cols-2 gap-3">
        <ProviderTile
          tile={summary.r2}
          roleLabel="Primary Cloud Storage • Up to 10 GB Free"
        />
        <ProviderTile
          tile={summary.b2}
          roleLabel="Secondary Overflow Storage • First 10 GB Free"
          overflowActive={overflowActive}
        />
      </div>

      {/* Storage Breakdown by File Type */}
      <div className="space-y-2">
        <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
          Storage Breakdown by File Type
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {fileCategories.map((cat) => {
            const Icon = cat.icon;
            return (
              <div
                key={cat.key}
                className="rounded-xl bg-slate-950/40 border border-[#35D5F2]/10 px-3 py-2 flex items-center gap-2"
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${cat.color}`} />
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-300 truncate">{cat.label}</div>
                  <div className="text-[10px] font-mono text-slate-400">
                    {formatBytes(cat.stats.bytes)} ({cat.stats.count})
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Warnings */}
      {(summary.statusLevel === 'warning' ||
        summary.statusLevel === 'critical' ||
        summary.statusLevel === 'full') && (
        <div
          className={`rounded-xl p-3 text-xs flex items-start gap-2.5 border ${
            summary.statusLevel === 'warning'
              ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
          }`}
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <strong>
              {summary.statusLevel === 'full'
                ? 'All configured cloud storage limits reached.'
                : summary.statusLevel === 'critical'
                ? 'Storage critically full (95%+).'
                : 'Storage nearly full (80%+).'}
            </strong>{' '}
            {summary.trashedFilesBytes > 0
              ? `Permanently delete ${formatBytes(summary.trashedFilesBytes)} in Trash to reclaim space. MATH LOK never deletes or overwrites files automatically.`
              : 'Remove unused files from Trash or expand bucket quotas to continue uploading.'}
          </div>
        </div>
      )}

      {/* Credential Setup Checklist (when R2 or B2 missing on Settings view) */}
      {!compact && !bothExternalConnected && (
        <div className="rounded-xl bg-[#2979FF]/10 border border-[#35D5F2]/25 p-3.5 text-xs text-slate-300 space-y-2">
          <div className="font-display font-semibold text-[#35D5F2] flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4" />
            Configure Cloudflare R2 + Backblaze B2 to Unlock ~20 GB Free Cloud Storage
          </div>
          <p className="text-slate-300 leading-relaxed">
            MATH LOK calculates capacity strictly from verified providers and never displays fake quotas. Add the missing server-side variables below in <code>.env.local</code> (local) and <strong>Vercel → Settings → Environment Variables</strong> (production — never prefix with <code>VITE_</code>):
          </p>
          <div className="grid sm:grid-cols-2 gap-2 text-[11px] font-mono">
            <div className="rounded-lg bg-slate-950/60 p-2.5 border border-[#35D5F2]/15">
              <div className="text-[#35D5F2] font-semibold mb-1">1. Cloudflare R2 (10 GB Free)</div>
              <div>R2_ACCOUNT_ID</div>
              <div>R2_ACCESS_KEY_ID</div>
              <div>R2_SECRET_ACCESS_KEY</div>
              <div>R2_BUCKET_NAME</div>
            </div>
            <div className="rounded-lg bg-slate-950/60 p-2.5 border border-[#D6B46A]/20">
              <div className="text-[#D6B46A] font-semibold mb-1">2. Backblaze B2 (10 GB Free)</div>
              <div>B2_ENDPOINT</div>
              <div>B2_ACCESS_KEY_ID</div>
              <div>B2_SECRET_ACCESS_KEY</div>
              <div>B2_BUCKET_NAME</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
