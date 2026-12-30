import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { config } from './env.js';

const TRANSIENT_ERROR_CODES = new Set([
  'RequestTimeout',
  'RequestTimeoutException',
  'SlowDown',
  'ServiceUnavailable',
  'InternalError',
  'Throttling',
  'ThrottlingException',
  'NetworkingError',
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'EPIPE',
]);

const MAX_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 200;

let cachedClient = null;
let cachedSignature = '';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isNotFoundError(error) {
  const status = error?.$metadata?.httpStatusCode;
  const code = error?.name || error?.Code || error?.code;
  return (
    status === 404 ||
    code === 'NoSuchKey' ||
    code === 'NotFound' ||
    code === 'NoSuchBucket'
  );
}

function isTransientError(error) {
  if (isNotFoundError(error)) return false;
  const status = error?.$metadata?.httpStatusCode;
  if (status === 408 || status === 429 || (status >= 500 && status <= 504)) {
    return true;
  }
  const code = error?.name || error?.Code || error?.code || '';
  return TRANSIENT_ERROR_CODES.has(code);
}

export function isB2NotFoundError(error) {
  return isNotFoundError(error);
}

/**
 * Strips credentials, signatures, access keys, and sensitive query parameters
 * from B2/S3 errors before returning API responses or logging.
 */
export function sanitizeB2ErrorMessage(error) {
  let message = String(error?.message || 'Backblaze B2 storage error');
  if (config.b2.keyId) {
    message = message.split(config.b2.keyId).join('[REDACTED]');
  }
  if (config.b2.applicationKey) {
    message = message.split(config.b2.applicationKey).join('[REDACTED]');
  }
  return message
    .replace(/(X-Amz-Signature|X-Amz-Credential|Authorization|keyId|applicationKey)=([^&\s]+)/gi, '$1=[REDACTED]')
    .replace(/AWS4-HMAC-SHA256[^\r\n]*/gi, '[REDACTED_SIGNATURE]')
    .slice(0, 260);
}

function validateEndpointUrl(rawEndpoint) {
  let parsed;
  try {
    parsed = new URL(String(rawEndpoint || '').trim());
  } catch {
    throw new Error('B2_ENDPOINT must be a valid URL (e.g. https://s3.us-west-004.backblazeb2.com).');
  }

  const allowedProtocol = config.isProduction
    ? parsed.protocol === 'https:'
    : parsed.protocol === 'https:' || parsed.protocol === 'http:';
  if (!allowedProtocol) {
    throw new Error(
      config.isProduction
        ? 'B2_ENDPOINT must use https:// in production.'
        : 'B2_ENDPOINT must use https:// or http://.'
    );
  }

  const host = parsed.hostname.toLowerCase();
  // Block link-local cloud metadata address unconditionally
  if (host === '169.254.169.254' || host === 'metadata.google.internal') {
    throw new Error('Invalid B2_ENDPOINT host.');
  }

  return parsed.origin + parsed.pathname.replace(/\/+$/, '');
}

export function getB2Client() {
  if (!config.b2.configured) {
    const error = new Error(
      'Backblaze B2 is not configured. Set B2_ENDPOINT, B2_REGION, B2_BUCKET_NAME, B2_KEY_ID, and B2_APPLICATION_KEY.'
    );
    error.code = 'B2_NOT_CONFIGURED';
    error.statusCode = 503;
    throw error;
  }

  const endpoint = validateEndpointUrl(config.b2.endpoint);
  const sig = `${endpoint}|${config.b2.region}|${config.b2.bucketName}|${config.b2.keyId}`;

  if (!cachedClient || cachedSignature !== sig) {
    cachedClient = new S3Client({
      endpoint,
      region: config.b2.region,
      credentials: {
        accessKeyId: config.b2.keyId,
        secretAccessKey: config.b2.applicationKey,
      },
      // Path-style addressing works reliably across all Backblaze B2 regions & S3-compatible endpoints
      forcePathStyle: true,
      maxAttempts: 2,
    });
    cachedSignature = sig;
  }

  return cachedClient;
}

export function resetB2Client() {
  if (cachedClient) {
    try {
      cachedClient.destroy();
    } catch {
      // ignore destroy errors
    }
  }
  cachedClient = null;
  cachedSignature = '';
}

export function normalizeETag(etag) {
  if (!etag || typeof etag !== 'string') return '';
  return etag.trim().replace(/^W\//i, '').replace(/^"|"$/g, '');
}

export function normalizeObjectKey(...segments) {
  const joined = segments
    .filter((s) => s !== undefined && s !== null && String(s).length > 0)
    .map((s) => String(s).replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');
  if (!joined || joined.includes('..') || joined.includes('\0')) {
    throw new Error('Invalid Backblaze B2 object key.');
  }
  return joined;
}

export function buildB2Prefix(subPath = '') {
  return normalizeObjectKey(config.b2.prefix, subPath);
}

export function buildDatabaseObjectKey(fileName) {
  return normalizeObjectKey(config.b2.prefix, 'database', fileName);
}

export function buildBackupObjectKey(backupId, fileName = '') {
  return normalizeObjectKey(config.b2.prefix, 'backups', backupId, fileName);
}

export function buildExportObjectKey(relativePath) {
  return normalizeObjectKey(config.b2.prefix, 'exports', relativePath);
}

export function buildUploadObjectKey(relativePath) {
  return normalizeObjectKey(config.b2.prefix, 'uploads', relativePath);
}

export async function withB2Retry(operation, contextLabel = 'B2 operation') {
  let lastError;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isTransientError(error) || attempt === MAX_RETRIES) {
        break;
      }
      const jitter = Math.floor(Math.random() * 120);
      const delay = BASE_RETRY_DELAY_MS * 2 ** attempt + jitter;
      await sleep(delay);
    }
  }
  const wrapped = new Error(`${contextLabel}: ${sanitizeB2ErrorMessage(lastError)}`);
  wrapped.code = isNotFoundError(lastError) ? 'B2_NOT_FOUND' : 'B2_STORAGE_ERROR';
  wrapped.statusCode = isNotFoundError(lastError) ? 404 : 502;
  wrapped.causeName = lastError?.name || lastError?.Code || lastError?.code;
  wrapped.$metadata = lastError?.$metadata;
  throw wrapped;
}

async function streamToBuffer(body) {
  if (!body) return Buffer.alloc(0);
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body);
  if (typeof body.transformToByteArray === 'function') {
    const bytes = await body.transformToByteArray();
    return Buffer.from(bytes);
  }
  const chunks = [];
  for await (const chunk of body) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export async function checkB2BucketAccess() {
  const startedAt = Date.now();
  try {
    const client = getB2Client();
    await withB2Retry(
      () => client.send(new HeadBucketCommand({ Bucket: config.b2.bucketName })),
      'Backblaze B2 bucket check failed'
    );
    return {
      connected: true,
      status: 'connected',
      bucket: config.b2.bucketName,
      region: config.b2.region,
      prefix: config.b2.prefix,
      latencyMs: Date.now() - startedAt,
    };
  } catch (error) {
    return {
      connected: false,
      status: 'disconnected',
      bucket: config.b2.bucketName || null,
      region: config.b2.region || null,
      prefix: config.b2.prefix,
      latencyMs: null,
      error: sanitizeB2ErrorMessage(error),
    };
  }
}

export async function getB2Object(key) {
  const client = getB2Client();
  const safeKey = normalizeObjectKey(key);
  const response = await withB2Retry(
    () =>
      client.send(
        new GetObjectCommand({
          Bucket: config.b2.bucketName,
          Key: safeKey,
        })
      ),
    `Failed to read B2 object "${safeKey}"`
  );
  const buffer = await streamToBuffer(response.Body);
  return {
    key: safeKey,
    buffer,
    text: buffer.toString('utf8'),
    etag: normalizeETag(response.ETag),
    contentType: response.ContentType || 'application/octet-stream',
    contentLength: Number(response.ContentLength ?? buffer.length),
    lastModified: response.LastModified ? response.LastModified.toISOString() : null,
  };
}

export async function headB2Object(key) {
  const client = getB2Client();
  const safeKey = normalizeObjectKey(key);
  try {
    const response = await withB2Retry(
      () =>
        client.send(
          new HeadObjectCommand({
            Bucket: config.b2.bucketName,
            Key: safeKey,
          })
        ),
      `Failed to stat B2 object "${safeKey}"`
    );
    return {
      exists: true,
      key: safeKey,
      etag: normalizeETag(response.ETag),
      contentType: response.ContentType || 'application/octet-stream',
      contentLength: Number(response.ContentLength || 0),
      lastModified: response.LastModified ? response.LastModified.toISOString() : null,
    };
  } catch (error) {
    if (error.code === 'B2_NOT_FOUND' || isNotFoundError(error)) {
      return { exists: false, key: safeKey, etag: '', contentLength: 0, lastModified: null };
    }
    throw error;
  }
}

export async function putB2Object(key, body, options = {}) {
  const client = getB2Client();
  const safeKey = normalizeObjectKey(key);
  const buffer = Buffer.isBuffer(body)
    ? body
    : body instanceof Uint8Array
      ? Buffer.from(body)
      : Buffer.from(String(body), 'utf8');

  const params = {
    Bucket: config.b2.bucketName,
    Key: safeKey,
    Body: buffer,
    ContentType: options.contentType || 'application/octet-stream',
  };
  if (options.cacheControl) {
    params.CacheControl = options.cacheControl;
  }
  if (options.metadata && typeof options.metadata === 'object') {
    const cleanMeta = {};
    for (const [k, v] of Object.entries(options.metadata)) {
      const safeMetaKey = String(k).toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (safeMetaKey && v !== undefined && v !== null) {
        cleanMeta[safeMetaKey] = String(v).slice(0, 512);
      }
    }
    if (Object.keys(cleanMeta).length > 0) {
      params.Metadata = cleanMeta;
    }
  }

  const response = await withB2Retry(
    () => client.send(new PutObjectCommand(params)),
    `Failed to write B2 object "${safeKey}"`
  );

  return {
    key: safeKey,
    etag: normalizeETag(response.ETag),
    sizeBytes: buffer.length,
    versionId: response.VersionId || null,
  };
}

export async function deleteB2Object(key) {
  const client = getB2Client();
  const safeKey = normalizeObjectKey(key);
  await withB2Retry(
    () =>
      client.send(
        new DeleteObjectCommand({
          Bucket: config.b2.bucketName,
          Key: safeKey,
        })
      ),
    `Failed to delete B2 object "${safeKey}"`
  );
  return { deleted: true, key: safeKey };
}

export async function listB2Objects(prefix = '') {
  const client = getB2Client();
  const safePrefix = prefix ? normalizeObjectKey(prefix) : '';
  const items = [];
  let continuationToken;

  do {
    const response = await withB2Retry(
      () =>
        client.send(
          new ListObjectsV2Command({
            Bucket: config.b2.bucketName,
            Prefix: safePrefix || undefined,
            ContinuationToken: continuationToken,
            MaxKeys: 1000,
          })
        ),
      `Failed to list B2 objects under "${safePrefix}"`
    );

    for (const obj of response.Contents || []) {
      items.push({
        key: obj.Key,
        sizeBytes: Number(obj.Size || 0),
        etag: normalizeETag(obj.ETag),
        lastModified: obj.LastModified ? obj.LastModified.toISOString() : null,
      });
    }

    continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined;
  } while (continuationToken);

  return items;
}
