import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl as s3GetSignedUrl } from '@aws-sdk/s3-request-presigner';
import crypto from 'node:crypto';

export type CloudProviderId = 'r2' | 'b2';
export type AnyStorageProviderId = CloudProviderId | 'supabase';
export type UploadKind = 'vault' | 'cover' | 'backup';

export const TEN_GB_BYTES = 10 * 1024 * 1024 * 1024; // 10,737,418,240 bytes
export const DEFAULT_MAX_MULTI_CLOUD_FILE_BYTES = 262144000; // 250 MB per file on R2 / B2
export const DEFAULT_SUPABASE_FREE_MAX_BYTES = 52428800; // 50 MB per file on Supabase Free
export const VERCEL_SERVERLESS_SAFE_BODY_BYTES = 4 * 1024 * 1024; // 4 MB safe under 4.5 MB limit

export const ALLOWED_EXTENSIONS_BY_KIND: Record<UploadKind, Set<string>> = {
  vault: new Set([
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
  ]),
  cover: new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']),
  backup: new Set(['json']),
};

export type EnvRecord = Record<string, string | undefined>;

export interface S3ProviderConfig {
  provider: CloudProviderId;
  label: string;
  configured: boolean;
  missingEnv: string[];
  bucketName: string;
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  quotaBytes: number;
  maxFileBytes: number;
}

export interface ProviderProbeResult {
  provider: CloudProviderId;
  label: string;
  configured: boolean;
  connected: boolean;
  missingEnv: string[];
  bucketName: string;
  quotaBytes: number;
  configuredLimitBytes: number;
  usedBytes: number;
  remainingBytes: number;
  userUsedBytes: number;
  objectCount: number;
  bucketObjectCount: number;
  error?: string;
}

function parsePositiveInt(val: string | undefined, fallback: number): number {
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : fallback;
}

function normalizeEndpoint(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function extractB2Region(endpoint: string, explicitRegion?: string): string {
  if (explicitRegion?.trim()) return explicitRegion.trim();
  const match = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
  return match?.[1] ?? 'us-east-1';
}

export function getProviderConfig(provider: CloudProviderId, env: EnvRecord = process.env): S3ProviderConfig {
  const maxFileBytes = parsePositiveInt(env.MAX_UPLOAD_FILE_BYTES, DEFAULT_MAX_MULTI_CLOUD_FILE_BYTES);

  if (provider === 'r2') {
    const accountId = env.R2_ACCOUNT_ID?.trim() ?? '';
    const accessKeyId = env.R2_ACCESS_KEY_ID?.trim() ?? '';
    const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim() ?? '';
    const bucketName = env.R2_BUCKET_NAME?.trim() ?? '';
    const customEndpoint = env.R2_ENDPOINT?.trim() ?? '';

    const missingEnv: string[] = [];
    if (!accountId && !customEndpoint) missingEnv.push('R2_ACCOUNT_ID');
    if (!accessKeyId) missingEnv.push('R2_ACCESS_KEY_ID');
    if (!secretAccessKey) missingEnv.push('R2_SECRET_ACCESS_KEY');
    if (!bucketName) missingEnv.push('R2_BUCKET_NAME');

    const endpoint = normalizeEndpoint(
      customEndpoint || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '')
    );

    return {
      provider: 'r2',
      label: 'Cloudflare R2',
      configured: missingEnv.length === 0 && Boolean(endpoint),
      missingEnv,
      bucketName,
      endpoint,
      region: 'auto',
      accessKeyId,
      secretAccessKey,
      quotaBytes: parsePositiveInt(env.R2_QUOTA_BYTES, TEN_GB_BYTES),
      maxFileBytes,
    };
  }

  const rawEndpoint = env.B2_ENDPOINT?.trim() ?? '';
  const accessKeyId = env.B2_ACCESS_KEY_ID?.trim() ?? '';
  const secretAccessKey = env.B2_SECRET_ACCESS_KEY?.trim() ?? '';
  const bucketName = env.B2_BUCKET_NAME?.trim() ?? '';

  const missingEnv: string[] = [];
  if (!rawEndpoint) missingEnv.push('B2_ENDPOINT');
  if (!accessKeyId) missingEnv.push('B2_ACCESS_KEY_ID');
  if (!secretAccessKey) missingEnv.push('B2_SECRET_ACCESS_KEY');
  if (!bucketName) missingEnv.push('B2_BUCKET_NAME');

  const endpoint = normalizeEndpoint(rawEndpoint);
  const region = extractB2Region(endpoint, env.B2_REGION);

  return {
    provider: 'b2',
    label: 'Backblaze B2',
    configured: missingEnv.length === 0 && Boolean(endpoint),
    missingEnv,
    bucketName,
    endpoint,
    region,
    accessKeyId,
    secretAccessKey,
    quotaBytes: parsePositiveInt(env.B2_QUOTA_BYTES, TEN_GB_BYTES),
    maxFileBytes,
  };
}

export function createS3Client(config: S3ProviderConfig): S3Client {
  return new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: true,
    // Prevent AWS SDK v3 from injecting CRC32 checksums unsupported by presigned browser PUTs on R2/B2
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

export async function probeS3Bucket(
  provider: CloudProviderId,
  userId: string,
  env: EnvRecord = process.env
): Promise<ProviderProbeResult> {
  const cfg = getProviderConfig(provider, env);
  if (!cfg.configured) {
    return {
      provider,
      label: cfg.label,
      configured: false,
      connected: false,
      missingEnv: cfg.missingEnv,
      bucketName: cfg.bucketName,
      quotaBytes: 0,
      configuredLimitBytes: cfg.quotaBytes,
      usedBytes: 0,
      remainingBytes: 0,
      userUsedBytes: 0,
      objectCount: 0,
      bucketObjectCount: 0,
    };
  }

  const client = createS3Client(cfg);
  try {
    await client.send(new HeadBucketCommand({ Bucket: cfg.bucketName }));

    let continuationToken: string | undefined;
    let bucketUsedBytes = 0;
    let userUsedBytes = 0;
    let userObjectCount = 0;
    let bucketObjectCount = 0;
    let pages = 0;
    const userPrefix = `${userId}/`;

    do {
      const listed = await client.send(
        new ListObjectsV2Command({
          Bucket: cfg.bucketName,
          ContinuationToken: continuationToken,
          MaxKeys: 1000,
        })
      );

      for (const obj of listed.Contents ?? []) {
        const size = Number(obj.Size ?? 0);
        bucketUsedBytes += size;
        bucketObjectCount += 1;
        if (obj.Key?.startsWith(userPrefix)) {
          userUsedBytes += size;
          userObjectCount += 1;
        }
      }

      continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
      pages += 1;
    } while (continuationToken && pages < 20);

    return {
      provider,
      label: cfg.label,
      configured: true,
      connected: true,
      missingEnv: [],
      bucketName: cfg.bucketName,
      quotaBytes: cfg.quotaBytes,
      configuredLimitBytes: cfg.quotaBytes,
      usedBytes: bucketUsedBytes,
      remainingBytes: Math.max(0, cfg.quotaBytes - bucketUsedBytes),
      userUsedBytes,
      objectCount: userObjectCount,
      bucketObjectCount,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Bucket verification failed';
    console.error(`[MATH LOK] ${cfg.label} probe failed:`, rawMsg);
    return {
      provider,
      label: cfg.label,
      configured: true,
      connected: false,
      missingEnv: [],
      bucketName: cfg.bucketName,
      quotaBytes: 0,
      configuredLimitBytes: cfg.quotaBytes,
      usedBytes: 0,
      remainingBytes: 0,
      userUsedBytes: 0,
      objectCount: 0,
      bucketObjectCount: 0,
      error: rawMsg,
    };
  }
}

export function getExtensionServer(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() ?? '' : '';
}

export function sanitizeFilenameServer(filename: string): string {
  const trimmed = filename.trim() || 'file';
  const cleaned = trimmed
    .replace(/[/\\]/g, '-')
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^\.+/, '');
  return cleaned.slice(0, 120) || 'file';
}

export function validateExtensionAndSize(params: {
  filename: string;
  sizeBytes: number;
  uploadKind: UploadKind;
  maxFileBytes: number;
}): string | null {
  const { filename, sizeBytes, uploadKind, maxFileBytes } = params;
  const ext = getExtensionServer(filename);
  const allowSet = ALLOWED_EXTENSIONS_BY_KIND[uploadKind];
  if (!allowSet.has(ext)) {
    return `Unsupported file extension ".${ext || 'unknown'}" for ${uploadKind}.`;
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return 'File cannot be empty (0 bytes).';
  }
  if (sizeBytes > maxFileBytes) {
    return `File size (${sizeBytes} bytes) exceeds the ${maxFileBytes} byte single-file limit.`;
  }
  return null;
}

export function generateObjectKey(userId: string, filename: string, uploadKind: UploadKind): string {
  const safe = sanitizeFilenameServer(filename);
  const id = crypto.randomUUID();
  if (uploadKind === 'cover') return `${userId}/_covers/${id}-${safe}`;
  if (uploadKind === 'backup') return `${userId}/_backups/${id}-${safe}`;
  return `${userId}/${id}-${safe}`;
}

export function assertSafeUserKey(userId: string, key: string): void {
  if (!key || typeof key !== 'string' || key.includes('..') || !key.startsWith(`${userId}/`)) {
    throw new Error('Access denied: invalid storage key ownership.');
  }
}

export interface AllocationDecision {
  ok: true;
  provider: AnyStorageProviderId;
  bucket: string;
  reason: 'primary_r2' | 'overflow_b2' | 'b2_primary' | 'supabase_fallback';
}

export interface AllocationFailure {
  ok: false;
  status: number;
  code: 'STORAGE_FULL' | 'PROVIDER_UNAVAILABLE';
  message: string;
}

export function allocateCloudTarget(params: {
  incomingBytes: number;
  uploadKind: UploadKind;
  r2Probe: ProviderProbeResult;
  b2Probe: ProviderProbeResult;
  supabaseRemainingBytes: number;
  supabaseMaxFileBytes: number;
}): AllocationDecision | AllocationFailure {
  const {
    incomingBytes,
    uploadKind,
    r2Probe,
    b2Probe,
    supabaseRemainingBytes,
    supabaseMaxFileBytes,
  } = params;

  // 1. Cloudflare R2 primary
  if (r2Probe.connected && r2Probe.remainingBytes >= incomingBytes) {
    return {
      ok: true,
      provider: 'r2',
      bucket: r2Probe.bucketName,
      reason: 'primary_r2',
    };
  }

  // 2. Automatic overflow to Backblaze B2 when R2 reaches limit (or is not yet configured)
  if (b2Probe.connected && b2Probe.remainingBytes >= incomingBytes) {
    return {
      ok: true,
      provider: 'b2',
      bucket: b2Probe.bucketName,
      reason: r2Probe.connected ? 'overflow_b2' : 'b2_primary',
    };
  }

  // 3. If R2 or B2 is configured & connected but out of space -> notify storage full cleanly
  if (r2Probe.connected || b2Probe.connected) {
    const details: string[] = [];
    if (r2Probe.connected) details.push(`Cloudflare R2: ${r2Probe.remainingBytes} B remaining`);
    if (b2Probe.connected) details.push(`Backblaze B2: ${b2Probe.remainingBytes} B remaining`);
    return {
      ok: false,
      status: 507,
      code: 'STORAGE_FULL',
      message: `Cloud storage full — cannot upload ${incomingBytes} B without deleting existing files (${details.join('; ')}). No existing files were deleted or overwritten.`,
    };
  }

  // 4. Configured external provider failed verification -> surface clear config error
  if (r2Probe.configured || b2Probe.configured) {
    const errParts: string[] = [];
    if (r2Probe.configured && !r2Probe.connected) errParts.push(`R2: ${r2Probe.error ?? 'Connection failed'}`);
    if (b2Probe.configured && !b2Probe.connected) errParts.push(`B2: ${b2Probe.error ?? 'Connection failed'}`);
    return {
      ok: false,
      status: 503,
      code: 'PROVIDER_UNAVAILABLE',
      message: `Configured cloud storage provider verification failed (${errParts.join('; ')}). Verify your R2/B2 environment credentials and bucket permissions.`,
    };
  }

  // 5. Neither R2 nor B2 configured yet -> preserve working Supabase Vault fallback
  const fallbackBucket = uploadKind === 'cover' ? 'story-covers' : 'vault-files';
  if (incomingBytes <= supabaseMaxFileBytes && incomingBytes <= supabaseRemainingBytes) {
    return {
      ok: true,
      provider: 'supabase',
      bucket: fallbackBucket,
      reason: 'supabase_fallback',
    };
  }

  return {
    ok: false,
    status: 507,
    code: 'STORAGE_FULL',
    message: `Storage limit reached on Supabase fallback (${supabaseRemainingBytes} B remaining). Configure Cloudflare R2 and Backblaze B2 credentials for up to 20 GB combined free storage.`,
  };
}

export async function putS3Object(params: {
  provider: CloudProviderId;
  key: string;
  body: Uint8Array;
  contentType: string;
  env?: EnvRecord;
}): Promise<{ etag: string | null }> {
  const cfg = getProviderConfig(params.provider, params.env);
  if (!cfg.configured) throw new Error(`${cfg.label} is not configured.`);
  const client = createS3Client(cfg);
  const res = await client.send(
    new PutObjectCommand({
      Bucket: cfg.bucketName,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType || 'application/octet-stream',
      ContentLength: params.body.byteLength,
    })
  );
  return { etag: res.ETag?.replace(/"/g, '') ?? null };
}

export async function createS3PresignedPutUrl(params: {
  provider: CloudProviderId;
  key: string;
  contentType: string;
  contentLength: number;
  expiresInSeconds?: number;
  env?: EnvRecord;
}): Promise<string> {
  const cfg = getProviderConfig(params.provider, params.env);
  if (!cfg.configured) throw new Error(`${cfg.label} is not configured.`);
  const client = createS3Client(cfg);
  const cmd = new PutObjectCommand({
    Bucket: cfg.bucketName,
    Key: params.key,
    ContentType: params.contentType || 'application/octet-stream',
    ContentLength: params.contentLength,
  });
  return s3GetSignedUrl(client, cmd, { expiresIn: params.expiresInSeconds ?? 300 });
}

export async function headS3Object(params: {
  provider: CloudProviderId;
  key: string;
  env?: EnvRecord;
}): Promise<{ contentLength: number; contentType: string; etag: string | null }> {
  const cfg = getProviderConfig(params.provider, params.env);
  if (!cfg.configured) throw new Error(`${cfg.label} is not configured.`);
  const client = createS3Client(cfg);
  const res = await client.send(new HeadObjectCommand({ Bucket: cfg.bucketName, Key: params.key }));
  return {
    contentLength: Number(res.ContentLength ?? 0),
    contentType: res.ContentType ?? 'application/octet-stream',
    etag: res.ETag?.replace(/"/g, '') ?? null,
  };
}

export async function createS3SignedGetUrl(params: {
  provider: CloudProviderId;
  key: string;
  expiresInSeconds?: number;
  downloadFilename?: string;
  env?: EnvRecord;
}): Promise<string> {
  const cfg = getProviderConfig(params.provider, params.env);
  if (!cfg.configured) throw new Error(`${cfg.label} is not configured.`);
  const client = createS3Client(cfg);
  const safeExpires = Math.min(604800, Math.max(60, params.expiresInSeconds ?? 900));
  const cmd = new GetObjectCommand({
    Bucket: cfg.bucketName,
    Key: params.key,
    ...(params.downloadFilename
      ? {
          ResponseContentDisposition: `attachment; filename="${sanitizeFilenameServer(params.downloadFilename)}"`,
        }
      : {}),
  });
  return s3GetSignedUrl(client, cmd, { expiresIn: safeExpires });
}

export async function getS3ObjectBytes(params: {
  provider: CloudProviderId;
  key: string;
  env?: EnvRecord;
}): Promise<{ bytes: Uint8Array; contentType: string }> {
  const cfg = getProviderConfig(params.provider, params.env);
  if (!cfg.configured) throw new Error(`${cfg.label} is not configured.`);
  const client = createS3Client(cfg);
  const res = await client.send(new GetObjectCommand({ Bucket: cfg.bucketName, Key: params.key }));
  if (!res.Body) throw new Error('Empty object stream returned from cloud storage.');
  const bytes = await res.Body.transformToByteArray();
  return {
    bytes,
    contentType: res.ContentType ?? 'application/octet-stream',
  };
}

export async function copyS3ObjectSameProvider(params: {
  provider: CloudProviderId;
  sourceKey: string;
  destKey: string;
  env?: EnvRecord;
}): Promise<{ etag: string | null }> {
  const cfg = getProviderConfig(params.provider, params.env);
  if (!cfg.configured) throw new Error(`${cfg.label} is not configured.`);
  const client = createS3Client(cfg);
  const encodedSource = `${cfg.bucketName}/${params.sourceKey.split('/').map(encodeURIComponent).join('/')}`;
  const res = await client.send(
    new CopyObjectCommand({
      Bucket: cfg.bucketName,
      CopySource: encodedSource,
      Key: params.destKey,
    })
  );
  return { etag: res.CopyObjectResult?.ETag?.replace(/"/g, '') ?? null };
}

export async function deleteS3Object(params: {
  provider: CloudProviderId;
  key: string;
  env?: EnvRecord;
}): Promise<void> {
  const cfg = getProviderConfig(params.provider, params.env);
  if (!cfg.configured) throw new Error(`${cfg.label} is not configured.`);
  const client = createS3Client(cfg);
  await client.send(new DeleteObjectCommand({ Bucket: cfg.bucketName, Key: params.key }));
}
