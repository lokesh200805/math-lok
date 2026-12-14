import { supabase, supabasePublishableKey, supabaseUrl } from './supabase';
import { formatBytes, sanitizeFilename } from './activity';
import type { StorageSummary } from '../types/database';

export const ALLOWED_EXTENSIONS = new Set([
  'pdf',
  'doc',
  'docx',
  'ppt',
  'pptx',
  'xls',
  'xlsx',
  'txt',
  'csv',
  'jpg',
  'jpeg',
  'png',
  'webp',
  'zip',
]);

export const DEFAULT_FREE_QUOTA_BYTES = 1073741824; // 1 GB actual Supabase Free Plan quota
export const TARGET_100GB_BYTES = 107374182400; // 100 GB target capacity (Supabase Pro Plan)
export const MAX_VAULT_FILE_BYTES = 52428800; // 50 MB per file on Supabase Free Plan

export function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() ?? '' : '';
}

export function validateVaultFile(file: File, maxFileBytes = MAX_VAULT_FILE_BYTES): string | null {
  const ext = getExtension(file.name);
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return `Unsupported file type ".${ext || 'unknown'}". Allowed: PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, TXT, CSV, JPG, JPEG, PNG, WEBP, ZIP.`;
  }
  if (file.size > maxFileBytes) {
    return `"${file.name}" (${formatBytes(file.size)}) exceeds the ${formatBytes(maxFileBytes)} per-file upload limit on the active plan.`;
  }
  return null;
}

export function parseStorageSummary(raw: Record<string, unknown> | null | undefined): StorageSummary {
  const quotaBytes = Number(raw?.quota_bytes ?? DEFAULT_FREE_QUOTA_BYTES);
  const targetQuotaBytes = Number(raw?.target_quota_bytes ?? TARGET_100GB_BYTES);
  const maxFileBytes = Number(raw?.max_file_bytes ?? MAX_VAULT_FILE_BYTES);
  const usedBytes = Number(raw?.used_bytes ?? 0);
  const remainingBytes = Math.max(0, quotaBytes - usedBytes);
  const usagePercent = quotaBytes > 0 ? Math.min(100, (usedBytes / quotaBytes) * 100) : 0;

  let statusLevel: StorageSummary['statusLevel'] = 'healthy';
  if (remainingBytes <= 0 || usagePercent >= 100) statusLevel = 'full';
  else if (usagePercent >= 95) statusLevel = 'critical';
  else if (usagePercent >= 80) statusLevel = 'warning';

  return {
    provider: String(raw?.provider ?? 'supabase'),
    plan: raw?.plan === 'pro' ? 'pro' : 'free',
    quotaBytes,
    targetQuotaBytes,
    maxFileBytes,
    usedBytes,
    remainingBytes,
    activeFilesBytes: Number(raw?.active_files_bytes ?? 0),
    trashedFilesBytes: Number(raw?.trashed_files_bytes ?? 0),
    backupsBytes: Number(raw?.backups_bytes ?? 0),
    coversBytes: Number(raw?.covers_bytes ?? 0),
    usagePercent,
    statusLevel,
  };
}

export async function fetchStorageSummary(): Promise<StorageSummary> {
  const { data, error } = await supabase.rpc('get_storage_summary');
  if (error || !data || (data as Record<string, unknown>).error) {
    throw new Error(error?.message ?? 'Could not retrieve cloud storage accounting.');
  }
  return parseStorageSummary(data as Record<string, unknown>);
}

export async function assertStorageSpaceAvailable(incomingBytes: number): Promise<StorageSummary> {
  const summary = await fetchStorageSummary();
  if (incomingBytes > summary.maxFileBytes) {
    throw new Error(
      `File size (${formatBytes(incomingBytes)}) exceeds the ${formatBytes(summary.maxFileBytes)} single-file limit on ${summary.provider} (${summary.plan} plan).`
    );
  }
  if (summary.usedBytes + incomingBytes > summary.quotaBytes) {
    throw new Error(
      `Insufficient cloud storage: file needs ${formatBytes(incomingBytes)}, but only ${formatBytes(summary.remainingBytes)} of ${formatBytes(summary.quotaBytes)} remains.`
    );
  }
  return summary;
}

export async function uploadFileWithProgress(params: {
  bucket: 'vault-files' | 'story-covers';
  userId: string;
  file: File;
  onProgress?: (percent: number) => void;
}): Promise<{ storagePath: string }> {
  const { bucket, userId, file, onProgress } = params;

  // Always enforce live available storage before initiating cloud upload
  await assertStorageSpaceAvailable(file.size);

  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error('Authentication session expired. Please sign in again.');
  }

  const uniqueName = `${crypto.randomUUID()}-${sanitizeFilename(file.name)}`;
  const storagePath = `${userId}/${uniqueName}`;
  const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/');
  const endpoint = `${supabaseUrl}/storage/v1/object/${bucket}/${encodedPath}`;

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('apikey', supabasePublishableKey);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
      } else {
        let message = `Upload failed (${xhr.status})`;
        try {
          const parsed = JSON.parse(xhr.responseText);
          message = parsed.message || parsed.error || message;
        } catch {
          // ignore
        }
        reject(new Error(message));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading file.'));
    xhr.send(file);
  });

  return { storagePath };
}

export async function getSignedUrl(
  bucket: 'vault-files' | 'story-covers',
  storagePath: string,
  expiresInSeconds = 3600
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(storagePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message ?? 'Could not generate secure file URL');
  }
  return data.signedUrl;
}
