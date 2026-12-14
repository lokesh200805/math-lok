import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  allocateCloudTarget,
  assertSafeUserKey,
  copyS3ObjectSameProvider,
  createS3PresignedPutUrl,
  createS3SignedGetUrl,
  DEFAULT_MAX_MULTI_CLOUD_FILE_BYTES,
  deleteS3Object,
  generateObjectKey,
  getProviderConfig,
  getS3ObjectBytes,
  headS3Object,
  probeS3Bucket,
  putS3Object,
  TEN_GB_BYTES,
  validateExtensionAndSize,
  type AnyStorageProviderId,
  type EnvRecord,
  type ProviderProbeResult,
  type UploadKind,
} from './storageProviders.ts';

interface DbStorageSummary {
  provider: string;
  plan: 'free' | 'pro';
  quota_bytes: number;
  target_quota_bytes: number;
  max_file_bytes: number;
  used_bytes: number;
  remaining_bytes: number;
  active_files_bytes: number;
  trashed_files_bytes: number;
  backups_bytes: number;
  covers_bytes: number;
  total_file_count: number;
  active_file_count: number;
  trashed_file_count: number;
  r2_used_bytes: number;
  r2_file_count: number;
  b2_used_bytes: number;
  b2_file_count: number;
  supabase_used_bytes: number;
  supabase_file_count: number;
  by_category: Record<string, { bytes: number; count: number }>;
}

function getSupabaseEnv(env: EnvRecord): { url: string; publishableKey: string } {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim();
  const publishableKey = (
    env.SUPABASE_PUBLISHABLE_KEY ||
    env.SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  if (!url || !publishableKey) {
    throw new Error('Server is missing SUPABASE_URL / VITE_SUPABASE_URL configuration.');
  }
  return { url, publishableKey };
}

async function authenticateRequest(
  request: Request,
  env: EnvRecord
): Promise<{ userId: string; supabase: SupabaseClient; accessToken: string }> {
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const accessToken = match?.[1]?.trim();
  if (!accessToken) {
    throw Object.assign(new Error('Missing authorization bearer token.'), { status: 401 });
  }

  const { url, publishableKey } = getSupabaseEnv(env);
  const supabase = createClient(url, publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });

  const { data, error } = await supabase.auth.getUser(accessToken);
  if (error || !data.user) {
    throw Object.assign(new Error('Invalid or expired authentication session.'), { status: 401 });
  }

  return { userId: data.user.id, supabase, accessToken };
}

async function fetchDbSummary(supabase: SupabaseClient): Promise<DbStorageSummary> {
  const { data, error } = await supabase.rpc('get_storage_summary');
  if (error || !data || (data as Record<string, unknown>).error) {
    throw new Error(error?.message ?? 'Could not query Supabase storage accounting.');
  }
  return data as DbStorageSummary;
}

function parseProviderParam(raw: string | null): AnyStorageProviderId | null {
  if (raw === 'r2' || raw === 'b2' || raw === 'supabase') return raw;
  return null;
}

function parseUploadKind(raw: string | null | undefined): UploadKind {
  if (raw === 'cover' || raw === 'backup') return raw;
  return 'vault';
}

function buildStatusPayload(
  db: DbStorageSummary,
  r2Probe: ProviderProbeResult,
  b2Probe: ProviderProbeResult,
  env: EnvRecord
) {
  const r2UsedBytes = r2Probe.connected
    ? Math.max(r2Probe.usedBytes, Number(db.r2_used_bytes ?? 0))
    : Number(db.r2_used_bytes ?? 0);
  const r2QuotaBytes = r2Probe.connected ? r2Probe.quotaBytes : 0;
  const r2RemainingBytes = r2Probe.connected ? Math.max(0, r2QuotaBytes - r2UsedBytes) : 0;

  const b2UsedBytes = b2Probe.connected
    ? Math.max(b2Probe.usedBytes, Number(db.b2_used_bytes ?? 0))
    : Number(db.b2_used_bytes ?? 0);
  const b2QuotaBytes = b2Probe.connected ? b2Probe.quotaBytes : 0;
  const b2RemainingBytes = b2Probe.connected ? Math.max(0, b2QuotaBytes - b2UsedBytes) : 0;

  const supabaseQuotaBytes = Number(db.quota_bytes ?? 1073741824);
  const supabaseUsedBytes = Number(db.supabase_used_bytes ?? 0);
  const supabaseRemainingBytes = Math.max(0, supabaseQuotaBytes - supabaseUsedBytes);

  const combinedExternalQuotaBytes = r2QuotaBytes + b2QuotaBytes;
  const combinedExternalUsedBytes =
    (r2Probe.connected ? r2UsedBytes : 0) + (b2Probe.connected ? b2UsedBytes : 0);
  const combinedExternalRemainingBytes = r2RemainingBytes + b2RemainingBytes;

  const hasExternalStorage = combinedExternalQuotaBytes > 0;
  const totalAvailableBytes = hasExternalStorage ? combinedExternalQuotaBytes : supabaseQuotaBytes;
  const activePoolUsedBytes = hasExternalStorage ? combinedExternalUsedBytes : supabaseUsedBytes;
  const activePoolRemainingBytes = hasExternalStorage
    ? combinedExternalRemainingBytes
    : supabaseRemainingBytes;

  const multiCloudMaxFile = Number(env.MAX_UPLOAD_FILE_BYTES) || DEFAULT_MAX_MULTI_CLOUD_FILE_BYTES;
  const maxFileBytes = hasExternalStorage
    ? multiCloudMaxFile
    : Number(db.max_file_bytes ?? 52428800);

  let allocationMode: 'multi_cloud_r2_b2' | 'r2_only' | 'b2_only' | 'supabase_fallback' =
    'supabase_fallback';
  if (r2Probe.connected && b2Probe.connected) allocationMode = 'multi_cloud_r2_b2';
  else if (r2Probe.connected) allocationMode = 'r2_only';
  else if (b2Probe.connected) allocationMode = 'b2_only';

  const usagePercent =
    totalAvailableBytes > 0
      ? Math.min(100, (activePoolUsedBytes / totalAvailableBytes) * 100)
      : 0;

  return {
    allocationMode,
    totalAvailableBytes,
    totalUsedBytes: activePoolUsedBytes,
    totalRemainingBytes: activePoolRemainingBytes,
    allProvidersUsedBytes: r2UsedBytes + b2UsedBytes + supabaseUsedBytes,
    combinedExternalQuotaBytes,
    combinedExternalTargetBytes: TEN_GB_BYTES * 2,
    maxFileBytes,
    usagePercent,
    totalFileCount: Number(db.total_file_count ?? 0),
    activeFileCount: Number(db.active_file_count ?? 0),
    trashedFileCount: Number(db.trashed_file_count ?? 0),
    activeFilesBytes: Number(db.active_files_bytes ?? 0),
    trashedFilesBytes: Number(db.trashed_files_bytes ?? 0),
    backupsBytes: Number(db.backups_bytes ?? 0),
    coversBytes: Number(db.covers_bytes ?? 0),
    byCategory: db.by_category ?? {
      documents: { bytes: 0, count: 0 },
      spreadsheets: { bytes: 0, count: 0 },
      images: { bytes: 0, count: 0 },
      archives: { bytes: 0, count: 0 },
      other: { bytes: 0, count: 0 },
    },
    r2: {
      ...r2Probe,
      usedBytes: r2UsedBytes,
      remainingBytes: r2RemainingBytes,
      fileCount: Math.max(Number(db.r2_file_count ?? 0), r2Probe.objectCount),
    },
    b2: {
      ...b2Probe,
      usedBytes: b2UsedBytes,
      remainingBytes: b2RemainingBytes,
      fileCount: Math.max(Number(db.b2_file_count ?? 0), b2Probe.objectCount),
    },
    supabase: {
      provider: 'supabase' as const,
      label: 'Supabase Storage',
      plan: db.plan ?? 'free',
      configured: true,
      connected: true,
      quotaBytes: supabaseQuotaBytes,
      targetQuotaBytes: Number(db.target_quota_bytes ?? 107374182400),
      maxFileBytes: Number(db.max_file_bytes ?? 52428800),
      usedBytes: supabaseUsedBytes,
      remainingBytes: supabaseRemainingBytes,
      fileCount: Number(db.supabase_file_count ?? 0),
    },
  };
}

async function resolveTargetFromRequest(params: {
  supabase: SupabaseClient;
  userId: string;
  fileId: string | null;
  providerParam: string | null;
  bucketParam: string | null;
  keyParam: string | null;
}): Promise<{
  provider: AnyStorageProviderId;
  bucket: string;
  storagePath: string;
  filename?: string;
  mimeType?: string;
}> {
  const { supabase, userId, fileId, providerParam, bucketParam, keyParam } = params;

  if (fileId) {
    const { data, error } = await supabase
      .from('files')
      .select('id, user_id, name, mime_type, storage_path, storage_provider, storage_bucket')
      .eq('id', fileId)
      .eq('user_id', userId)
      .single();

    if (error || !data) {
      throw Object.assign(new Error('File not found or access denied.'), { status: 404 });
    }

    const storagePath = String(data.storage_path);
    assertSafeUserKey(userId, storagePath);
    return {
      provider: (parseProviderParam(data.storage_provider) ?? 'supabase') as AnyStorageProviderId,
      bucket: String(data.storage_bucket || 'vault-files'),
      storagePath,
      filename: String(data.name),
      mimeType: String(data.mime_type || 'application/octet-stream'),
    };
  }

  const provider = parseProviderParam(providerParam) ?? 'supabase';
  const storagePath = keyParam?.trim() ?? '';
  assertSafeUserKey(userId, storagePath);

  const bucket =
    bucketParam?.trim() ||
    (provider === 'supabase' ? 'vault-files' : getProviderConfig(provider).bucketName);

  return { provider, bucket, storagePath };
}

export async function handleStorageRequest(
  request: Request,
  env: EnvRecord = process.env
): Promise<Response> {
  try {
    const url = new URL(request.url, 'http://localhost');
    const action = url.searchParams.get('action') || '';
    const { userId, supabase } = await authenticateRequest(request, env);

    // ─── GET ──────────────────────────────────────────────────────────────────
    if (request.method === 'GET') {
      if (action === 'status' || action === '') {
        const [db, r2Probe, b2Probe] = await Promise.all([
          fetchDbSummary(supabase),
          probeS3Bucket('r2', userId, env),
          probeS3Bucket('b2', userId, env),
        ]);
        return Response.json(buildStatusPayload(db, r2Probe, b2Probe, env));
      }

      if (action === 'signed-url') {
        const target = await resolveTargetFromRequest({
          supabase,
          userId,
          fileId: url.searchParams.get('fileId'),
          providerParam: url.searchParams.get('provider'),
          bucketParam: url.searchParams.get('bucket'),
          keyParam: url.searchParams.get('key'),
        });

        const expiresIn = Number(url.searchParams.get('expiresIn') || 900);
        const isDownload = url.searchParams.get('download') === '1';
        const downloadName = url.searchParams.get('filename') || target.filename;

        if (target.provider === 'supabase') {
          const { data, error } = await supabase.storage
            .from(target.bucket)
            .createSignedUrl(target.storagePath, expiresIn, isDownload ? { download: downloadName || true } : undefined);
          if (error || !data?.signedUrl) {
            throw new Error(error?.message ?? 'Could not sign Supabase URL.');
          }
          return Response.json({
            signedUrl: data.signedUrl,
            provider: 'supabase',
            proxyPath: `/api/storage?action=stream&provider=supabase&bucket=${encodeURIComponent(
              target.bucket
            )}&key=${encodeURIComponent(target.storagePath)}`,
          });
        }

        const signedUrl = await createS3SignedGetUrl({
          provider: target.provider,
          key: target.storagePath,
          expiresInSeconds: expiresIn,
          downloadFilename: isDownload ? downloadName : undefined,
          env,
        });

        return Response.json({
          signedUrl,
          provider: target.provider,
          proxyPath: `/api/storage?action=stream&provider=${target.provider}&bucket=${encodeURIComponent(
            target.bucket
          )}&key=${encodeURIComponent(target.storagePath)}`,
        });
      }

      if (action === 'stream') {
        const target = await resolveTargetFromRequest({
          supabase,
          userId,
          fileId: url.searchParams.get('fileId'),
          providerParam: url.searchParams.get('provider'),
          bucketParam: url.searchParams.get('bucket'),
          keyParam: url.searchParams.get('key'),
        });

        const isDownload = url.searchParams.get('download') === '1';
        const filename = url.searchParams.get('filename') || target.filename || 'download';

        if (target.provider === 'supabase') {
          const { data, error } = await supabase.storage
            .from(target.bucket)
            .download(target.storagePath);
          if (error || !data) throw new Error(error?.message ?? 'Object not found.');
          const arr = new Uint8Array(await data.arrayBuffer());
          return new Response(arr, {
            status: 200,
            headers: {
              'Content-Type': target.mimeType || data.type || 'application/octet-stream',
              'Content-Length': String(arr.byteLength),
              'Cache-Control': 'private, max-age=300',
              ...(isDownload
                ? { 'Content-Disposition': `attachment; filename="${filename.replace(/"/g, '')}"` }
                : {}),
            },
          });
        }

        const { bytes, contentType } = await getS3ObjectBytes({
          provider: target.provider,
          key: target.storagePath,
          env,
        });

        return new Response(Buffer.from(bytes), {
          status: 200,
          headers: {
            'Content-Type': target.mimeType || contentType || 'application/octet-stream',
            'Content-Length': String(bytes.byteLength),
            'Cache-Control': 'private, max-age=300',
            ...(isDownload
              ? { 'Content-Disposition': `attachment; filename="${filename.replace(/"/g, '')}"` }
              : {}),
          },
        });
      }

      return Response.json({ error: `Unknown GET action "${action}"` }, { status: 400 });
    }

    // ─── POST ─────────────────────────────────────────────────────────────────
    if (request.method === 'POST') {
      if (action === 'upload') {
        const encodedName = request.headers.get('x-file-name') || 'file.bin';
        const filename = decodeURIComponent(encodedName);
        const contentType = request.headers.get('x-content-type') || 'application/octet-stream';
        const uploadKind = parseUploadKind(request.headers.get('x-upload-kind'));

        const buffer = new Uint8Array(await request.arrayBuffer());
        const sizeBytes = buffer.byteLength;

        const [db, r2Probe, b2Probe] = await Promise.all([
          fetchDbSummary(supabase),
          probeS3Bucket('r2', userId, env),
          probeS3Bucket('b2', userId, env),
        ]);

        const status = buildStatusPayload(db, r2Probe, b2Probe, env);
        const validationError = validateExtensionAndSize({
          filename,
          sizeBytes,
          uploadKind,
          maxFileBytes: status.maxFileBytes,
        });
        if (validationError) {
          return Response.json({ error: validationError }, { status: 400 });
        }

        const allocation = allocateCloudTarget({
          incomingBytes: sizeBytes,
          uploadKind,
          r2Probe,
          b2Probe,
          supabaseRemainingBytes: status.supabase.remainingBytes,
          supabaseMaxFileBytes: status.supabase.maxFileBytes,
        });

        if (!allocation.ok) {
          return Response.json(
            { error: allocation.message, code: allocation.code },
            { status: allocation.status }
          );
        }

        const storagePath = generateObjectKey(userId, filename, uploadKind);
        let etag: string | null = null;

        if (allocation.provider === 'supabase') {
          const { error: sbErr } = await supabase.storage
            .from(allocation.bucket)
            .upload(storagePath, buffer, { contentType, upsert: false });
          if (sbErr) throw new Error(sbErr.message);
        } else {
          const res = await putS3Object({
            provider: allocation.provider,
            key: storagePath,
            body: buffer,
            contentType,
            env,
          });
          etag = res.etag;
        }

        return Response.json({
          provider: allocation.provider,
          bucket: allocation.bucket,
          storagePath,
          sizeBytes,
          etag,
          allocationReason: allocation.reason,
        });
      }

      if (action === 'presign-upload') {
        const body = (await request.json()) as {
          filename?: string;
          contentType?: string;
          sizeBytes?: number;
          uploadKind?: UploadKind;
        };

        const filename = String(body.filename || 'file.bin');
        const contentType = String(body.contentType || 'application/octet-stream');
        const sizeBytes = Number(body.sizeBytes || 0);
        const uploadKind = parseUploadKind(body.uploadKind);

        const [db, r2Probe, b2Probe] = await Promise.all([
          fetchDbSummary(supabase),
          probeS3Bucket('r2', userId, env),
          probeS3Bucket('b2', userId, env),
        ]);
        const status = buildStatusPayload(db, r2Probe, b2Probe, env);

        const validationError = validateExtensionAndSize({
          filename,
          sizeBytes,
          uploadKind,
          maxFileBytes: status.maxFileBytes,
        });
        if (validationError) {
          return Response.json({ error: validationError }, { status: 400 });
        }

        const allocation = allocateCloudTarget({
          incomingBytes: sizeBytes,
          uploadKind,
          r2Probe,
          b2Probe,
          supabaseRemainingBytes: status.supabase.remainingBytes,
          supabaseMaxFileBytes: status.supabase.maxFileBytes,
        });

        if (!allocation.ok) {
          return Response.json(
            { error: allocation.message, code: allocation.code },
            { status: allocation.status }
          );
        }

        const storagePath = generateObjectKey(userId, filename, uploadKind);

        if (allocation.provider === 'supabase') {
          const { data, error } = await supabase.storage
            .from(allocation.bucket)
            .createSignedUploadUrl(storagePath);
          if (error || !data?.signedUrl) {
            throw new Error(error?.message ?? 'Could not create Supabase signed upload URL.');
          }
          return Response.json({
            mode: 'presigned-supabase',
            provider: 'supabase',
            bucket: allocation.bucket,
            storagePath,
            uploadUrl: data.signedUrl,
            token: data.token,
            allocationReason: allocation.reason,
          });
        }

        const uploadUrl = await createS3PresignedPutUrl({
          provider: allocation.provider,
          key: storagePath,
          contentType,
          contentLength: sizeBytes,
          expiresInSeconds: 600,
          env,
        });

        return Response.json({
          mode: 'presigned-s3',
          provider: allocation.provider,
          bucket: allocation.bucket,
          storagePath,
          uploadUrl,
          contentType,
          allocationReason: allocation.reason,
        });
      }

      if (action === 'confirm-upload') {
        const body = (await request.json()) as {
          provider?: AnyStorageProviderId;
          bucket?: string;
          storagePath?: string;
        };

        const provider = parseProviderParam(body.provider ?? null);
        const storagePath = String(body.storagePath || '');
        assertSafeUserKey(userId, storagePath);

        if (!provider) {
          return Response.json({ error: 'Invalid provider.' }, { status: 400 });
        }

        if (provider === 'supabase') {
          return Response.json({ verified: true, provider, etag: null });
        }

        const head = await headS3Object({ provider, key: storagePath, env });
        return Response.json({
          verified: true,
          provider,
          sizeBytes: head.contentLength,
          etag: head.etag,
        });
      }

      if (action === 'copy') {
        const body = (await request.json()) as { fileId?: string };
        const fileId = String(body.fileId || '');
        if (!fileId) {
          return Response.json({ error: 'Missing fileId.' }, { status: 400 });
        }

        const { data: source, error: srcErr } = await supabase
          .from('files')
          .select('*')
          .eq('id', fileId)
          .eq('user_id', userId)
          .single();

        if (srcErr || !source) {
          return Response.json({ error: 'Source file not found or access denied.' }, { status: 404 });
        }

        const sourcePath = String(source.storage_path);
        assertSafeUserKey(userId, sourcePath);
        const sourceProvider = (parseProviderParam(source.storage_provider) ?? 'supabase') as AnyStorageProviderId;
        const sourceBucket = String(source.storage_bucket || 'vault-files');
        const sizeBytes = Number(source.size_bytes ?? 0);

        const [db, r2Probe, b2Probe] = await Promise.all([
          fetchDbSummary(supabase),
          probeS3Bucket('r2', userId, env),
          probeS3Bucket('b2', userId, env),
        ]);
        const status = buildStatusPayload(db, r2Probe, b2Probe, env);

        const allocation = allocateCloudTarget({
          incomingBytes: sizeBytes,
          uploadKind: 'vault',
          r2Probe,
          b2Probe,
          supabaseRemainingBytes: status.supabase.remainingBytes,
          supabaseMaxFileBytes: status.supabase.maxFileBytes,
        });

        if (!allocation.ok) {
          return Response.json(
            { error: allocation.message, code: allocation.code },
            { status: allocation.status }
          );
        }

        const destKey = generateObjectKey(userId, `copy-${String(source.original_name)}`, 'vault');
        let etag: string | null = null;

        if (sourceProvider === allocation.provider && sourceProvider !== 'supabase') {
          const copied = await copyS3ObjectSameProvider({
            provider: sourceProvider,
            sourceKey: sourcePath,
            destKey,
            env,
          });
          etag = copied.etag;
        } else if (sourceProvider === 'supabase' && allocation.provider === 'supabase') {
          const { error: sbCopyErr } = await supabase.storage
            .from(sourceBucket)
            .copy(sourcePath, destKey);
          if (sbCopyErr) throw new Error(sbCopyErr.message);
        } else {
          // Cross-provider copy (e.g. R2 full -> copies automatically into B2 overflow!)
          let bytes: Uint8Array;
          if (sourceProvider === 'supabase') {
            const { data: blob, error: dlErr } = await supabase.storage
              .from(sourceBucket)
              .download(sourcePath);
            if (dlErr || !blob) throw new Error(dlErr?.message ?? 'Could not read source blob.');
            bytes = new Uint8Array(await blob.arrayBuffer());
          } else {
            const res = await getS3ObjectBytes({ provider: sourceProvider, key: sourcePath, env });
            bytes = res.bytes;
          }

          if (allocation.provider === 'supabase') {
            const { error: upErr } = await supabase.storage
              .from(allocation.bucket)
              .upload(destKey, bytes, {
                contentType: String(source.mime_type || 'application/octet-stream'),
                upsert: false,
              });
            if (upErr) throw new Error(upErr.message);
          } else {
            const up = await putS3Object({
              provider: allocation.provider,
              key: destKey,
              body: bytes,
              contentType: String(source.mime_type || 'application/octet-stream'),
              env,
            });
            etag = up.etag;
          }
        }

        const copyName = `Copy of ${String(source.name)}`;
        const { data: inserted, error: insertErr } = await supabase
          .from('files')
          .insert({
            user_id: userId,
            folder_id: source.folder_id,
            name: copyName,
            original_name: source.original_name,
            storage_path: destKey,
            storage_provider: allocation.provider,
            storage_bucket: allocation.bucket,
            object_etag: etag,
            mime_type: source.mime_type,
            extension: source.extension,
            size_bytes: sizeBytes,
            tags: source.tags,
            description: source.description,
          })
          .select()
          .single();

        if (insertErr || !inserted) {
          throw new Error(insertErr?.message ?? 'Could not save copied file metadata.');
        }

        return Response.json({
          file: inserted,
          allocationReason: allocation.reason,
        });
      }

      return Response.json({ error: `Unknown POST action "${action}"` }, { status: 400 });
    }

    // ─── DELETE ───────────────────────────────────────────────────────────────
    if (request.method === 'DELETE') {
      const body = (await request.json()) as {
        items?: Array<{
          provider?: AnyStorageProviderId;
          bucket?: string;
          storagePath?: string;
        }>;
      };

      const items = Array.isArray(body.items) ? body.items : [];
      if (items.length === 0) {
        return Response.json({ deletedCount: 0 });
      }

      const supabaseBuckets = new Map<string, string[]>();
      const s3Deletes: Array<Promise<void>> = [];

      for (const item of items) {
        const key = String(item.storagePath || '').trim();
        if (!key) continue;
        assertSafeUserKey(userId, key);

        const provider = parseProviderParam(item.provider ?? null) ?? 'supabase';
        if (provider === 'supabase') {
          const bucket = String(item.bucket || 'vault-files');
          const list = supabaseBuckets.get(bucket) ?? [];
          list.push(key);
          supabaseBuckets.set(bucket, list);
        } else {
          s3Deletes.push(deleteS3Object({ provider, key, env }));
        }
      }

      const sbDeletes: Array<Promise<unknown>> = [];
      for (const [bucket, keys] of supabaseBuckets.entries()) {
        sbDeletes.push(supabase.storage.from(bucket).remove(keys));
      }

      await Promise.all([...s3Deletes, ...sbDeletes]);
      return Response.json({ deletedCount: items.length });
    }

    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  } catch (err) {
    const status = Number((err as { status?: number })?.status || 500);
    const message = err instanceof Error ? err.message : 'Internal cloud storage error';
    console.error('[MATH LOK] Storage API error:', message);
    return Response.json({ error: message }, { status });
  }
}
