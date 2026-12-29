import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { constants } from 'node:fs';
import {
  access,
  mkdir,
  readFile,
  rename,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import type { EnvironmentVariables, StorageDriver } from '../config/env.validation.js';

export interface SignedDownload {
  url: string;
  expiresAt: Date;
}

export interface PutObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
}

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

/**
 * Object storage facade. Uses an S3-compatible bucket (ArvanCloud, AWS,
 * MinIO) in production and a local directory for development and tests.
 *
 * Downloads are always served through short-lived signed URLs — the bucket
 * is never assumed to be public, and private educational files are never
 * exposed by a predictable key.
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private s3: S3Client | null = null;

  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.driver === 'local') {
      // Ensure the local upload root exists so readiness checks and the
      // first upload do not race on directory creation.
      await mkdir(this.config.get('STORAGE_LOCAL_DIR', { infer: true }), {
        recursive: true,
      });
    }
  }

  get driver(): StorageDriver {
    return this.config.get('STORAGE_DRIVER', { infer: true });
  }

  /**
   * Readiness probe: the local upload directory must be writable, or the
   * S3 credentials must be present. (A live S3 round-trip is intentionally
   * avoided on every probe to keep readiness fast and provider-friendly.)
   */
  async isReady(): Promise<boolean> {
    if (this.driver === 's3') {
      return Boolean(
        this.config.get('S3_BUCKET', { infer: true }) &&
          this.config.get('S3_ACCESS_KEY_ID', { infer: true }) &&
          this.config.get('S3_SECRET_ACCESS_KEY', { infer: true }),
      );
    }
    try {
      await access(
        this.config.get('STORAGE_LOCAL_DIR', { infer: true }),
        constants.W_OK,
      );
      return true;
    } catch {
      return false;
    }
  }

  /* ------------------------------ write/delete ------------------------------ */

  async putObject(input: PutObjectInput): Promise<void> {
    if (this.driver === 's3') {
      await this.s3Client().send(
        new PutObjectCommand({
          Bucket: this.bucket(),
          Key: input.key,
          Body: input.body,
          ContentType: input.contentType,
        }),
      );
      return;
    }
    const target = this.localPath(input.key);
    await mkdir(dirname(target), { recursive: true });
    const tmp = `${target}.${Date.now()}.tmp`;
    await writeFile(tmp, input.body);
    await rename(tmp, target);
  }

  async deleteObject(key: string): Promise<void> {
    if (this.driver === 's3') {
      await this.s3Client().send(
        new DeleteObjectCommand({ Bucket: this.bucket(), Key: key }),
      );
      return;
    }
    try {
      await unlink(this.localPath(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  /* ------------------------------ signed downloads ------------------------------ */

  async getSignedDownloadUrl(
    key: string,
    options: { expiresInSeconds?: number; downloadName?: string } = {},
  ): Promise<SignedDownload> {
    const ttl =
      options.expiresInSeconds ??
      this.config.get('STORAGE_DOWNLOAD_TTL_SECONDS', { infer: true });
    const expiresAt = new Date(Date.now() + ttl * 1000);

    if (this.driver === 's3') {
      const command = new GetObjectCommand({
        Bucket: this.bucket(),
        Key: key,
        ...(options.downloadName
          ? {
              ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(
                options.downloadName,
              )}`,
            }
          : {}),
      });
      const url = await getSignedUrl(this.s3Client(), command, {
        expiresIn: ttl,
      });
      return { url, expiresAt };
    }

    const expires = Math.floor(expiresAt.getTime() / 1000);
    const sig = this.signLocal(key, expires);
    const params = new URLSearchParams({
      key,
      expires: String(expires),
      sig,
    });
    return {
      url: `/api/v1/files/local-download?${params.toString()}`,
      expiresAt,
    };
  }

  /** Verifies a local signed-download request (HMAC + expiry). */
  verifyLocalSignature(key: string, expires: number, sig: string): boolean {
    if (!Number.isFinite(expires) || expires * 1000 < Date.now()) return false;
    const expected = this.signLocal(key, expires);
    const a = Buffer.from(expected);
    const b = Buffer.from(sig);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  /** Absolute path for a key under the local storage root (traversal-safe). */
  localPath(key: string): string {
    const base = resolve(
      this.config.get('STORAGE_LOCAL_DIR', { infer: true }),
    );
    const target = resolve(base, key);
    if (target !== base && !target.startsWith(base + sep)) {
      throw new Error('Invalid storage key');
    }
    return target;
  }

  /* ------------------------------ public images ------------------------------ */

  /** Stable URL used to render article images (served through our API). */
  publicImageUrl(key: string): string {
    return `/api/v1/content/image?key=${encodeURIComponent(key)}`;
  }

  /**
   * Resolves a public image request. Local files are read from disk; S3
   * objects are served via a short-lived presigned redirect.
   */
  async resolveImage(
    key: string,
  ): Promise<
    | { kind: 'file'; body: Buffer; contentType: string }
    | { kind: 'redirect'; url: string }
    | null
  > {
    if (!isSafeImageKey(key)) return null;
    if (this.driver === 's3') {
      const command = new GetObjectCommand({ Bucket: this.bucket(), Key: key });
      const url = await getSignedUrl(this.s3Client(), command, {
        expiresIn: 300,
      });
      return { kind: 'redirect', url };
    }
    try {
      const body = await readFile(this.localPath(key));
      const ext = extname(key).toLowerCase();
      return {
        kind: 'file',
        body,
        contentType: IMAGE_MIME_BY_EXT[ext] ?? 'application/octet-stream',
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  /* ------------------------------ internals ------------------------------ */

  private signLocal(key: string, expires: number): string {
    const secret = this.config.get('APP_SECRET', { infer: true });
    return createHmac('sha256', secret)
      .update(`${key}|${expires}`)
      .digest('hex');
  }

  private bucket(): string {
    const bucket = this.config.get('S3_BUCKET', { infer: true });
    if (!bucket) {
      throw new Error('S3_BUCKET is not configured');
    }
    return bucket;
  }

  private s3Client(): S3Client {
    if (this.s3) return this.s3;
    const endpoint = this.config.get('S3_ENDPOINT', { infer: true });
    this.s3 = new S3Client({
      region: this.config.get('S3_REGION', { infer: true }),
      ...(endpoint
        ? {
            endpoint,
            forcePathStyle: this.config.get('S3_FORCE_PATH_STYLE', {
              infer: true,
            }),
          }
        : {}),
      credentials: {
        accessKeyId: this.config.get('S3_ACCESS_KEY_ID', { infer: true }) ?? '',
        secretAccessKey:
          this.config.get('S3_SECRET_ACCESS_KEY', { infer: true }) ?? '',
      },
    });
    return this.s3;
  }
}

function isSafeImageKey(key: string): boolean {
  if (!key || key.includes('..') || key.startsWith('/')) return false;
  return key.startsWith('articles/');
}
