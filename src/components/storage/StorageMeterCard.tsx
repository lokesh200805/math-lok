import React from 'react';
import { AlertTriangle, Cloud, HardDrive, Info, ShieldCheck } from 'lucide-react';
import { formatBytes } from '../../lib/activity';
import type { StorageSummary } from '../../types/database';

interface StorageMeterCardProps {
  summary: StorageSummary;
  compact?: boolean;
  onManageClick?: () => void;
}

export const StorageMeterCard: React.FC<StorageMeterCardProps> = ({
  summary,
  compact = false,
  onManageClick,
}) => {
  const pct = summary.usagePercent;
  const pctLabel = pct > 0 && pct < 0.1 ? '< 0.1%' : `${pct.toFixed(pct < 10 ? 1 : 0)}%`;
  const isPro = summary.plan === 'pro';

  const barGradient =
    summary.statusLevel === 'full' || summary.statusLevel === 'critical'
      ? 'from-rose-500 to-amber-500'
      : summary.statusLevel === 'warning'
      ? 'from-amber-400 to-[#D6B46A]'
      : 'from-[#2979FF] via-[#35D5F2] to-[#D6B46A]';

  return (
    <div className="math-card rounded-2xl p-4 sm:p-5 space-y-4 border border-[#35D5F2]/20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="rounded-xl bg-[#2979FF]/15 p-2 border border-[#35D5F2]/25">
            <HardDrive className="h-4 w-4 text-[#35D5F2]" />
          </div>
          <div>
            <div className="font-display font-semibold text-sm sm:text-base">
              Cloud Storage Capacity
            </div>
            <div className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
              <Cloud className="h-3 w-3 text-[#35D5F2]" />
              <span>
                Provider: Supabase Storage ({isPro ? 'Pro Plan • 100 GB Active' : 'Free Plan • 1 GB Actual Quota'})
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-mono font-semibold border ${
              isPro
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-[#D6B46A]/15 border-[#D6B46A]/40 text-[#D6B46A]'
            }`}
          >
            {isPro ? '100 GB Plan' : 'Target: 100 GB'}
          </span>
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

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-xl bg-slate-950/45 border border-[#35D5F2]/10 p-2.5">
          <div className="text-slate-400">Actual Quota</div>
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
      </div>

      {/* Progress Bar */}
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
            Active: {formatBytes(summary.activeFilesBytes)} • Trash: {formatBytes(summary.trashedFilesBytes)} • Backups: {formatBytes(summary.backupsBytes)} • Media: {formatBytes(summary.coversBytes)}
          </span>
        </div>
      </div>

      {/* Near-full Warning Banners */}
      {(summary.statusLevel === 'warning' || summary.statusLevel === 'critical' || summary.statusLevel === 'full') && (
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
                ? 'Cloud storage quota reached.'
                : summary.statusLevel === 'critical'
                ? 'Storage critically full (95%+).'
                : 'Storage nearly full (80%+).'}
            </strong>{' '}
            {summary.trashedFilesBytes > 0
              ? `Permanently delete ${formatBytes(summary.trashedFilesBytes)} in Trash to reclaim space, or upgrade your storage plan.`
              : 'Delete unused files permanently or upgrade your Supabase plan to expand quota.'}
          </div>
        </div>
      )}

      {/* Honest 100 GB Plan Notice (when on Free Plan) */}
      {!compact && !isPro && (
        <div className="rounded-xl bg-[#2979FF]/10 border border-[#35D5F2]/25 p-3 text-xs text-slate-300 flex items-start gap-2.5">
          <Info className="h-4 w-4 text-[#35D5F2] shrink-0 mt-0.5" />
          <div className="space-y-1 leading-relaxed">
            <div>
              <strong>100 GB Storage Upgrade Notice:</strong> Your Supabase organization is currently on the{' '}
              <strong>Free Plan</strong>, which enforces a real <strong>1 GB</strong> cloud storage quota and{' '}
              <strong>50 MB</strong> per-file upload cap. MATH LOK reports this actual limit accurately rather than faking 100 GB.
            </div>
            <div className="text-slate-400">
              To unlock the full <strong>100 GB</strong> target capacity (and larger file uploads up to 500 GB via TUS), upgrade{' '}
              <code>lokesh200805&apos;s Org</code> to <strong>Supabase Pro ($25/mo)</strong> in Supabase Billing and update{' '}
              <code>storage_plan = &apos;pro&apos;</code> / <code>storage_quota_bytes = 107374182400</code> on your profile, or connect a 100 GB+ S3-compatible provider (e.g., Cloudflare R2 / AWS S3).
            </div>
          </div>
        </div>
      )}

      {!compact && isPro && (
        <div className="flex items-center gap-2 text-xs text-emerald-300">
          <ShieldCheck className="h-4 w-4" />
          <span>100 GB Supabase Pro storage active with private per-user RLS enforcement.</span>
        </div>
      )}
    </div>
  );
};
