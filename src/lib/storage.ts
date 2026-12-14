import { supabase } from './supabase';
import { formatBytes } from './activity';
import type {
  MultiCloudAllocationMode,
  ProviderQuotaStatus,
  StorageProviderKind,
  StorageSummary,
  VaultFile,
} from '../types/database';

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
export const TEN_GB_BYTES = 10737418240; // 10 GB per free external cloud tier (R2 / B2)
export const TARGET_20GB_BYTES = TEN_GB_BYTES * 2; // 20 GB combined free R2 + B2 target
export const MAX_VAULT_FILE_BYTES = 52428800; // 50 MB fallback limit
export const SERVER_DIRECT_UPLOAD_MAX_BYTES = 4 * 1024 * 1024; // 4 MB safe under Vercel 4.5 MB cap

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/+$/, '');

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

async function getAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('Authentication session expired. Please sign in again.');
  }
  return token;
}

export function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() ?? '' : '';
}

export function validateVaultFile(file: File, maxFileBytes = MAX_VAULT_FILE_BYTES): string | null {
  const ext = getExtension(file.name);
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return `Unsupported file type ".${ext || 'unknown'}". Allowed: PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, TXT, CSV, JPG, JPEG, PNG, WEBP, ZIP.`;
  }
  if (file.size <= 0) {
    return `"${file.name}" is empty (0 bytes).`;
  }
  if (file.size > maxFileBytes) {
    return `"${file.name}" (${formatBytes(file.size)}) exceeds the ${formatBytes(maxFileBytes)} per-file upload limit on the active storage tier.`;
  }
  return null;
}

function emptyProviderStatus(
  provider: 'r2' | 'b2',
  label: string,
  missingEnv: string[],
  usedBytes = 0,
  fileCount = 0
): ProviderQuotaStatus {
  return {
    provider,
    label,
    configured: false,
    connected: false,
    missingEnv,
    bucketName: '',
    quotaBytes: 0,
    configuredLimitBytes: TEN_GB_BYTES,
    usedBytes,
    remainingBytes: 0,
    fileCount,
  };
}

function computeStatusLevel(usedBytes: number, quotaBytes: number): StorageSummary['statusLevel'] {
  const remaining = Math.max(0, quotaBytes - usedBytes);
  const pct = quotaBytes > 0 ? Math.min(100, (usedBytes / quotaBytes) * 100) : 0;
  if (remaining <= 0 || pct >= 100) return 'full';
  if (pct >= 95) return 'critical';
  if (pct >= 80) return 'warning';
  return 'healthy';
}

export function parseMultiCloudStatus(raw: Record<string, unknown>): StorageSummary {
  const quotaBytes = Number(raw.totalAvailableBytes ?? DEFAULT_FREE_QUOTA_BYTES);
  const usedBytes = Number(raw.totalUsedBytes ?? 0);
  const remainingBytes = Number(raw.totalRemainingBytes ?? Math.max(0, quotaBytes - usedBytes));
  const usagePercent = Number(
    raw.usagePercent ?? (quotaBytes > 0 ? Math.min(100, (usedBytes / quotaBytes) * 100) : 0)
  );
  const allocationMode = (raw.allocationMode as MultiCloudAllocationMode) ?? 'supabase_fallback';

  const r2Raw = (raw.r2 as Record<string, unknown> | undefined) ?? {};
  const b2Raw = (raw.b2 as Record<string, unknown> | undefined) ?? {};
  const sbRaw = (raw.supabase as Record<string, unknown> | undefined) ?? {};
  const catsRaw = (raw.byCategory as Record<string, { bytes?: number; count?: number }> | undefined) ?? {};

  const activeLabels: string[] = [];
  if (r2Raw.connected) activeLabels.push('Cloudflare R2');
  if (b2Raw.connected) activeLabels.push('Backblaze B2');
  if (activeLabels.length === 0) activeLabels.push('Supabase Fallback');

  return {
    provider: activeLabels.join(' + '),
    plan: sbRaw.plan === 'pro' ? 'pro' : 'free',
    allocationMode,
    apiReachable: true,
    quotaBytes,
    targetQuotaBytes: Number(raw.combinedExternalTargetBytes ?? TARGET_20GB_BYTES),
    combinedExternalQuotaBytes: Number(raw.combinedExternalQuotaBytes ?? 0),
    combinedExternalTargetBytes: Number(raw.combinedExternalTargetBytes ?? TARGET_20GB_BYTES),
    maxFileBytes: Number(raw.maxFileBytes ?? MAX_VAULT_FILE_BYTES),
    usedBytes,
    remainingBytes,
    allProvidersUsedBytes: Number(raw.allProvidersUsedBytes ?? usedBytes),
    activeFilesBytes: Number(raw.activeFilesBytes ?? 0),
    trashedFilesBytes: Number(raw.trashedFilesBytes ?? 0),
    backupsBytes: Number(raw.backupsBytes ?? 0),
    coversBytes: Number(raw.coversBytes ?? 0),
    totalFileCount: Number(raw.totalFileCount ?? 0),
    activeFileCount: Number(raw.activeFileCount ?? 0),
    trashedFileCount: Number(raw.trashedFileCount ?? 0),
    usagePercent,
    statusLevel: computeStatusLevel(usedBytes, quotaBytes),
    byCategory: {
      documents: { bytes: Number(catsRaw.documents?.bytes ?? 0), count: Number(catsRaw.documents?.count ?? 0) },
      spreadsheets: {
        bytes: Number(catsRaw.spreadsheets?.bytes ?? 0),
        count: Number(catsRaw.spreadsheets?.count ?? 0),
      },
      images: { bytes: Number(catsRaw.images?.bytes ?? 0), count: Number(catsRaw.images?.count ?? 0) },
      archives: { bytes: Number(catsRaw.archives?.bytes ?? 0), count: Number(catsRaw.archives?.count ?? 0) },
      other: { bytes: Number(catsRaw.other?.bytes ?? 0), count: Number(catsRaw.other?.count ?? 0) },
    },
    r2: {
      provider: 'r2',
      label: String(r2Raw.label ?? 'Cloudflare R2'),
      configured: Boolean(r2Raw.configured),
      connected: Boolean(r2Raw.connected),
      missingEnv: Array.isArray(r2Raw.missingEnv) ? (r2Raw.missingEnv as string[]) : [],
      bucketName: String(r2Raw.bucketName ?? ''),
      quotaBytes: Number(r2Raw.quotaBytes ?? 0),
      configuredLimitBytes: Number(r2Raw.configuredLimitBytes ?? TEN_GB_BYTES),
      usedBytes: Number(r2Raw.usedBytes ?? 0),
      remainingBytes: Number(r2Raw.remainingBytes ?? 0),
      fileCount: Number(r2Raw.fileCount ?? 0),
      error: r2Raw.error ? String(r2Raw.error) : undefined,
    },
    b2: {
      provider: 'b2',
      label: String(b2Raw.label ?? 'Backblaze B2'),
      configured: Boolean(b2Raw.configured),
      connected: Boolean(b2Raw.connected),
      missingEnv: Array.isArray(b2Raw.missingEnv) ? (b2Raw.missingEnv as string[]) : [],
      bucketName: String(b2Raw.bucketName ?? ''),
      quotaBytes: Number(b2Raw.quotaBytes ?? 0),
      configuredLimitBytes: Number(b2Raw.configuredLimitBytes ?? TEN_GB_BYTES),
      usedBytes: Number(b2Raw.usedBytes ?? 0),
      remainingBytes: Number(b2Raw.remainingBytes ?? 0),
      fileCount: Number(b2Raw.fileCount ?? 0),
      error: b2Raw.error ? String(b2Raw.error) : undefined,
    },
    supabase: {
      provider: 'supabase',
      label: 'Supabase Storage',
      plan: sbRaw.plan === 'pro' ? 'pro' : 'free',
      configured: true,
      connected: true,
      quotaBytes: Number(sbRaw.quotaBytes ?? DEFAULT_FREE_QUOTA_BYTES),
      targetQuotaBytes: Number(sbRaw.targetQuotaBytes ?? 107374182400),
      maxFileBytes: Number(sbRaw.maxFileBytes ?? MAX_VAULT_FILE_BYTES),
      usedBytes: Number(sbRaw.usedBytes ?? 0),
      remainingBytes: Number(sbRaw.remainingBytes ?? DEFAULT_FREE_QUOTA_BYTES),
      fileCount: Number(sbRaw.fileCount ?? 0),
    },
  };
}

export function parseStorageSummary(raw: Record<string, unknown> | null | undefined): StorageSummary {
  const quotaBytes = Number(raw?.quota_bytes ?? DEFAULT_FREE_QUOTA_BYTES);
  const maxFileBytes = Number(raw?.max_file_bytes ?? MAX_VAULT_FILE_BYTES);
  const usedBytes = Number(raw?.supabase_used_bytes ?? raw?.used_bytes ?? 0);
  const remainingBytes = Math.max(0, quotaBytes - usedBytes);
  const usagePercent = quotaBytes > 0 ? Math.min(100, (usedBytes / quotaBytes) * 100) : 0;
  const catsRaw = (raw?.by_category as Record<string, { bytes?: number; count?: number }> | undefined) ?? {};

  return {
    provider: 'Supabase Fallback',
    plan: raw?.plan === 'pro' ? 'pro' : 'free',
    allocationMode: 'supabase_fallback',
    apiReachable: false,
    quotaBytes,
    targetQuotaBytes: TARGET_20GB_BYTES,
    combinedExternalQuotaBytes: 0,
    combinedExternalTargetBytes: TARGET_20GB_BYTES,
    maxFileBytes,
    usedBytes,
    remainingBytes,
    allProvidersUsedBytes: Number(raw?.used_bytes ?? usedBytes),
    activeFilesBytes: Number(raw?.active_files_bytes ?? 0),
    trashedFilesBytes: Number(raw?.trashed_files_bytes ?? 0),
    backupsBytes: Number(raw?.backups_bytes ?? 0),
    coversBytes: Number(raw?.covers_bytes ?? 0),
    totalFileCount: Number(raw?.total_file_count ?? 0),
    activeFileCount: Number(raw?.active_file_count ?? 0),
    trashedFileCount: Number(raw?.trashed_file_count ?? 0),
    usagePercent,
    statusLevel: computeStatusLevel(usedBytes, quotaBytes),
    byCategory: {
      documents: { bytes: Number(catsRaw.documents?.bytes ?? 0), count: Number(catsRaw.documents?.count ?? 0) },
      spreadsheets: {
        bytes: Number(catsRaw.spreadsheets?.bytes ?? 0),
        count: Number(catsRaw.spreadsheets?.count ?? 0),
      },
      images: { bytes: Number(catsRaw.images?.bytes ?? 0), count: Number(catsRaw.images?.count ?? 0) },
      archives: { bytes: Number(catsRaw.archives?.bytes ?? 0), count: Number(catsRaw.archives?.count ?? 0) },
      other: { bytes: Number(catsRaw.other?.bytes ?? 0), count: Number(catsRaw.other?.count ?? 0) },
    },
    r2: emptyProviderStatus(
      'r2',
      'Cloudflare R2',
      ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME'],
      Number(raw?.r2_used_bytes ?? 0),
      Number(raw?.r2_file_count ?? 0)
    ),
    b2: emptyProviderStatus(
      'b2',
      'Backblaze B2',
      ['B2_ENDPOINT', 'B2_ACCESS_KEY_ID', 'B2_SECRET_ACCESS_KEY', 'B2_BUCKET_NAME'],
      Number(raw?.b2_used_bytes ?? 0),
      Number(raw?.b2_file_count ?? 0)
    ),
    supabase: {
      provider: 'supabase',
      label: 'Supabase Storage',
      plan: raw?.plan === 'pro' ? 'pro' : 'free',
      configured: true,
      connected: true,
      quotaBytes,
      targetQuotaBytes: Number(raw?.target_quota_bytes ?? 107374182400),
      maxFileBytes,
      usedBytes,
      remainingBytes,
      fileCount: Number(raw?.supabase_file_count ?? 0),
    },
  };
}

export async function fetchStorageSummary(): Promise<StorageSummary> {
  try {
    const token = await getAccessToken();
    const res = await fetch(apiUrl('/api/storage?action=status'), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const json = (await res.json()) as Record<string, unknown>;
      return parseMultiCloudStatus(json);
    }
  } catch {
    // Fall back gracefully to Supabase RPC if storage API is unreachable (e.g. offline mode)
  }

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
      `File size (${formatBytes(incomingBytes)}) exceeds the ${formatBytes(summary.maxFileBytes)} per-file limit.`
    );
  }
  const hasExternal = summary.r2.connected || summary.b2.connected;
  const fitsProvider = hasExternal
    ? (summary.r2.connected && summary.r2.remainingBytes >= incomingBytes) ||
      (summary.b2.connected && summary.b2.remainingBytes >= incomingBytes)
    : summary.supabase.remainingBytes >= incomingBytes;

  if (!fitsProvider) {
    throw new Error(
      `Cloud storage full: file needs ${formatBytes(incomingBytes)}, but only ${formatBytes(summary.remainingBytes)} remains across configured providers. Delete unused files permanently to free space.`
    );
  }
  return summary;
}

function sendXhrPutOrPost(params: {
  method: 'POST' | 'PUT';
  url: string;
  body: File | Blob;
  headers: Record<string, string>;
  onProgress?: (percent: number) => void;
}): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(params.method, params.url, true);
    for (const [k, v] of Object.entries(params.headers)) {
      xhr.setRequestHeader(k, v);
    }
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && params.onProgress) {
        const scaled = Math.min(96, Math.max(5, Math.round((event.loaded / event.total) * 95)));
        params.onProgress(scaled);
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.responseText);
      } else {
        let message = `Upload failed (${xhr.status})`;
        try {
          const parsed = JSON.parse(xhr.responseText) as { error?: string; message?: string };
          message = parsed.error || parsed.message || message;
        } catch {
          // ignore XML/HTML error body
        }
        reject(new Error(message));
      }
    };
    xhr.onerror = () => reject(new Error('Network or bucket CORS error while uploading file.'));
    xhr.send(params.body);
  });
}

export async function uploadFileWithProgress(params: {
  bucket: 'vault-files' | 'story-covers';
  userId?: string;
  file: File;
  uploadKind?: 'vault' | 'cover' | 'backup';
  onProgress?: (percent: number) => void;
}): Promise<{
  storagePath: string;
  provider: StorageProviderKind;
  bucket: string;
  etag: string | null;
  allocationReason: string;
}> {
  const { bucket, file, onProgress } = params;
  const uploadKind = params.uploadKind ?? (bucket === 'story-covers' ? 'cover' : 'vault');

  await assertStorageSpaceAvailable(file.size);
  const accessToken = await getAccessToken();
  const contentType = file.type || 'application/octet-stream';

  // Server-side direct upload for <= 4 MB (always zero-CORS & safe inside Vercel 4.5 MB limit)
  if (file.size <= SERVER_DIRECT_UPLOAD_MAX_BYTES) {
    const raw = await sendXhrPutOrPost({
      method: 'POST',
      url: apiUrl('/api/storage?action=upload'),
      body: file,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'x-file-name': encodeURIComponent(file.name),
        'x-content-type': contentType,
        'x-upload-kind': uploadKind,
      },
      onProgress,
    });
    const parsed = JSON.parse(raw) as {
      storagePath: string;
      provider: StorageProviderKind;
      bucket: string;
      etag?: string | null;
      allocationReason?: string;
    };
    onProgress?.(100);
    return {
      storagePath: parsed.storagePath,
      provider: parsed.provider,
      bucket: parsed.bucket,
      etag: parsed.etag ?? null,
      allocationReason: parsed.allocationReason ?? 'primary_r2',
    };
  }

  // Presigned direct PUT for files > 4 MB + server-side HeadObject confirmation
  const presignRes = await fetch(apiUrl('/api/storage?action=presign-upload'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      filename: file.name,
      contentType,
      sizeBytes: file.size,
      uploadKind,
    }),
  });

  const presignJson = (await presignRes.json()) as {
    error?: string;
    mode?: string;
    provider: StorageProviderKind;
    bucket: string;
    storagePath: string;
    uploadUrl: string;
    token?: string;
    allocationReason?: string;
  };
  if (!presignRes.ok) {
    throw new Error(presignJson.error || 'Could not initialize large upload.');
  }

  if (presignJson.mode === 'presigned-supabase' && presignJson.token) {
    const form = new FormData();
    form.append('cacheControl', '3600');
    form.append('', file);
    const { error } = await supabase.storage
      .from(presignJson.bucket)
      .uploadToSignedUrl(presignJson.storagePath, presignJson.token, file, {
        contentType,
      });
    if (error) throw new Error(error.message);
  } else {
    await sendXhrPutOrPost({
      method: 'PUT',
      url: presignJson.uploadUrl,
      body: file,
      headers: {
        'Content-Type': contentType,
      },
      onProgress,
    });
  }

  const confirmRes = await fetch(apiUrl('/api/storage?action=confirm-upload'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      provider: presignJson.provider,
      bucket: presignJson.bucket,
      storagePath: presignJson.storagePath,
    }),
  });
  const confirmJson = (await confirmRes.json()) as { etag?: string | null; error?: string };
  if (!confirmRes.ok) {
    throw new Error(confirmJson.error || 'Uploaded object verification failed.');
  }

  onProgress?.(100);
  return {
    storagePath: presignJson.storagePath,
    provider: presignJson.provider,
    bucket: presignJson.bucket,
    etag: confirmJson.etag ?? null,
    allocationReason: presignJson.allocationReason ?? 'primary_r2',
  };
}

export async function getSignedFileAccess(params: {
  fileId?: string;
  bucket?: string;
  storagePath: string;
  provider?: StorageProviderKind;
  expiresInSeconds?: number;
  downloadFilename?: string;
}): Promise<{ signedUrl: string; proxyUrl: string; provider: StorageProviderKind }> {
  const token = await getAccessToken();
  const provider = params.provider ?? 'supabase';
  const qs = new URLSearchParams({
    action: 'signed-url',
    provider,
    expiresIn: String(params.expiresInSeconds ?? 900),
  });
  if (params.fileId) qs.set('fileId', params.fileId);
  if (params.bucket) qs.set('bucket', params.bucket);
  if (params.storagePath) qs.set('key', params.storagePath);
  if (params.downloadFilename) {
    qs.set('download', '1');
    qs.set('filename', params.downloadFilename);
  }

  const res = await fetch(apiUrl(`/api/storage?${qs.toString()}`), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.ok) {
    const json = (await res.json()) as {
      signedUrl: string;
      proxyPath: string;
      provider: StorageProviderKind;
    };
    return {
      signedUrl: json.signedUrl,
      proxyUrl: apiUrl(json.proxyPath),
      provider: json.provider,
    };
  }

  // Fallback directly to Supabase signed URL only if object lives in Supabase
  if (provider === 'supabase' && params.bucket) {
    const { data, error } = await supabase.storage
      .from(params.bucket)
      .createSignedUrl(params.storagePath, params.expiresInSeconds ?? 3600);
    if (error || !data?.signedUrl) {
      throw new Error(error?.message ?? 'Could not generate secure file URL.');
    }
    return { signedUrl: data.signedUrl, proxyUrl: data.signedUrl, provider: 'supabase' };
  }

  const errJson = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Error(errJson.error ?? 'Could not sign cloud object URL.');
}

export async function getSignedUrl(
  bucket: 'vault-files' | 'story-covers',
  storagePath: string,
  expiresInSeconds = 3600,
  provider: StorageProviderKind = 'supabase',
  fileId?: string
): Promise<string> {
  const res = await getSignedFileAccess({
    fileId,
    bucket,
    storagePath,
    provider,
    expiresInSeconds,
  });
  return res.signedUrl;
}

export async function fetchAuthorizedFileResponse(
  signedUrl: string,
  fallbackProxyUrl?: string | null
): Promise<Response> {
  try {
    const direct = await fetch(signedUrl);
    if (direct.ok) return direct;
  } catch {
    // External S3 CORS not configured yet -> transparently retry via authenticated same-origin stream
  }

  if (fallbackProxyUrl) {
    const token = await getAccessToken();
    const proxied = await fetch(fallbackProxyUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (proxied.ok) return proxied;
    throw new Error(`HTTP ${proxied.status}`);
  }

  throw new Error('Could not fetch cloud file preview.');
}

export async function downloadStoredBlob(params: {
  fileId?: string;
  bucket?: string;
  storagePath: string;
  provider?: StorageProviderKind;
  filename: string;
}): Promise<Blob> {
  const access = await getSignedFileAccess({
    fileId: params.fileId,
    bucket: params.bucket,
    storagePath: params.storagePath,
    provider: params.provider,
    expiresInSeconds: 900,
    downloadFilename: params.filename,
  });
  const res = await fetchAuthorizedFileResponse(access.signedUrl, access.proxyUrl);
  return res.blob();
}

export async function copyStoredFile(fileId: string): Promise<{ file: VaultFile; allocationReason: string }> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl('/api/storage?action=copy'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fileId }),
  });
  const json = (await res.json()) as { file?: VaultFile; allocationReason?: string; error?: string };
  if (!res.ok || !json.file) {
    throw new Error(json.error ?? 'Cloud copy failed.');
  }
  return { file: json.file, allocationReason: json.allocationReason ?? 'primary_r2' };
}

export async function deleteStoredObjects(
  items: Array<{
    provider?: StorageProviderKind;
    bucket?: string;
    storagePath: string;
  }>
): Promise<void> {
  const valid = items.filter((i) => Boolean(i.storagePath));
  if (valid.length === 0) return;

  const token = await getAccessToken();
  const res = await fetch(apiUrl('/api/storage'), {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ items: valid }),
  });
  if (!res.ok) {
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(json.error ?? 'Could not permanently erase cloud objects.');
  }
}
