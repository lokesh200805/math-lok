import { supabase } from './supabase';
import type { ActivityLog, EntityType } from '../types/database';

export async function logActivity(params: {
  userId: string;
  action: ActivityLog['action'];
  entityType: ActivityLog['entity_type'];
  entityId?: string | null;
  entityTitle: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await supabase.from('activity_logs').insert({
      user_id: params.userId,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId ?? null,
      entity_title: params.entityTitle,
      details: params.details ?? {},
    });
  } catch {
    // Non-blocking activity log
  }
}

export async function markItemViewed(params: {
  userId: string;
  entityType: EntityType;
  entityId: string;
  entityTitle: string;
}): Promise<void> {
  const tableMap: Record<EntityType, string> = {
    story: 'stories',
    file: 'files',
    note: 'notes',
    formula: 'formulas',
    math_entry: 'math_entries',
  };

  const now = new Date().toISOString();
  await Promise.all([
    supabase
      .from(tableMap[params.entityType])
      .update({ last_opened_at: now })
      .eq('id', params.entityId)
      .eq('user_id', params.userId),
    logActivity({
      userId: params.userId,
      action: 'viewed',
      entityType: params.entityType,
      entityId: params.entityId,
      entityTitle: params.entityTitle,
    }),
  ]);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exp);
  return `${value >= 10 || exp === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exp]}`;
}

export function formatRelativeDate(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function computeWordStats(htmlOrText: string): { plainText: string; wordCount: number; readingTimeMin: number } {
  const plainText = htmlOrText
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plainText) {
    return { plainText: '', wordCount: 0, readingTimeMin: 1 };
  }
  const wordCount = plainText.split(/\s+/).filter(Boolean).length;
  const readingTimeMin = Math.max(1, Math.ceil(wordCount / 200));
  return { plainText, wordCount, readingTimeMin };
}

export function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/_{2,}/g, '_');
}

export function parseTagsInput(input: string): string[] {
  return Array.from(
    new Set(
      input
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
    )
  );
}

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
