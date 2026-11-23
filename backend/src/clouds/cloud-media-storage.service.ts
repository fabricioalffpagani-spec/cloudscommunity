import {
  DeleteObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';

type R2MediaConfig = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicBaseUrl: string;
};

export type PresignedUploadParams = {
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  expiresInSeconds?: number;
};

export type PresignedUploadResult = {
  uploadUrl: string;
  expiresAt: string;
};

export type HeadMediaObjectResult = {
  exists: boolean;
  contentLength: number | null;
  contentType: string | null;
};

const DEFAULT_PRESIGN_EXPIRES_SECONDS = 300;

@Injectable()
export class CloudMediaStorageService {
  private readonly logger = new Logger(CloudMediaStorageService.name);
  private cachedClientKey: string | null = null;
  private cachedClient: S3Client | null = null;

  private resolveConfig(): R2MediaConfig | null {
    const accountId = process.env.R2_MEDIA_ACCOUNT_ID?.trim() || '';
    const accessKeyId = process.env.R2_MEDIA_ACCESS_KEY_ID?.trim() || '';
    const secretAccessKey =
      process.env.R2_MEDIA_SECRET_ACCESS_KEY?.trim() || '';
    const bucket = process.env.R2_MEDIA_BUCKET?.trim() || '';
    const publicBaseUrl = process.env.R2_MEDIA_PUBLIC_BASE_URL?.trim() || '';

    if (
      !accountId ||
      !accessKeyId ||
      !secretAccessKey ||
      !bucket ||
      !publicBaseUrl
    ) {
      return null;
    }

    return {
      accountId,
      accessKeyId,
      secretAccessKey,
      bucket,
      publicBaseUrl,
    };
  }

  isConfigured(): boolean {
    return this.resolveConfig() !== null;
  }

  private requireConfig(): R2MediaConfig {
    const config = this.resolveConfig();
    if (!config) {
      throw new ServiceUnavailableException({
        message: 'Armazenamento de mídia não configurado no servidor.',
      });
    }
    return config;
  }

  private getClient(config: R2MediaConfig): S3Client {
    const cacheKey = `${config.accountId}|${config.accessKeyId}|${config.secretAccessKey}`;
    if (this.cachedClient && this.cachedClientKey === cacheKey) {
      return this.cachedClient;
    }

    const client = new S3Client({
      region: 'auto',
      endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });

    this.cachedClientKey = cacheKey;
    this.cachedClient = client;
    return client;
  }

  buildPublicUrl(storageKey: string): string {
    const config = this.requireConfig();
    const base = config.publicBaseUrl.replace(/\/+$/, '');
    const key = storageKey.replace(/^\/+/, '');
    return `${base}/${key}`;
  }

  async createPresignedUploadUrl(
    params: PresignedUploadParams,
  ): Promise<PresignedUploadResult> {
    const config = this.requireConfig();
    const client = this.getClient(config);
    const expiresInSeconds =
      params.expiresInSeconds ?? DEFAULT_PRESIGN_EXPIRES_SECONDS;

    const command = new PutObjectCommand({
      Bucket: config.bucket,
      Key: params.storageKey,
      ContentType: params.mimeType,
      ContentLength: params.sizeBytes,
    });

    const uploadUrl = await getSignedUrl(client, command, {
      expiresIn: expiresInSeconds,
    });
    const expiresAt = new Date(
      Date.now() + expiresInSeconds * 1000,
    ).toISOString();

    return { uploadUrl, expiresAt };
  }

  async headObject(storageKey: string): Promise<HeadMediaObjectResult> {
    const config = this.requireConfig();
    const client = this.getClient(config);

    try {
      const response = await client.send(
        new HeadObjectCommand({
          Bucket: config.bucket,
          Key: storageKey,
        }),
      );
      return {
        exists: true,
        contentLength:
          typeof response.ContentLength === 'number'
            ? response.ContentLength
            : null,
        contentType: response.ContentType ?? null,
      };
    } catch (error: unknown) {
      const s3Error = error as {
        name?: string;
        $metadata?: { httpStatusCode?: number };
      };
      if (
        s3Error?.name === 'NotFound' ||
        s3Error?.name === 'NoSuchKey' ||
        s3Error?.$metadata?.httpStatusCode === 404
      ) {
        return {
          exists: false,
          contentLength: null,
          contentType: null,
        };
      }
      this.logger.error(
        `Failed to inspect R2 media object "${storageKey}": ${String(error)}`,
      );
      throw new ServiceUnavailableException({
        message: 'Não foi possível validar a mídia no armazenamento.',
      });
    }
  }

  async deleteObject(storageKey: string): Promise<void> {
    const config = this.resolveConfig();
    if (!config) {
      this.logger.warn(
        `Skipping R2 media delete for "${storageKey}" because R2 storage is not configured.`,
      );
      return;
    }

    try {
      const client = this.getClient(config);
      await client.send(
        new DeleteObjectCommand({
          Bucket: config.bucket,
          Key: storageKey,
        }),
      );
    } catch (error) {
      this.logger.error(
        `Best-effort delete failed for R2 media object "${storageKey}": ${String(error)}`,
      );
    }
  }
}
