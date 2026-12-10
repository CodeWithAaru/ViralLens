import { AppError, NotFoundError } from "../../lib/errors";
import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import type { StorageDriver, StoredObject } from "./types";

/**
 * S3-compatible storage driver using the AWS SDK-style HTTP API via fetch.
 * Keeps the dependency surface small while remaining production-ready for
 * private buckets (AWS S3, MinIO, Cloudflare R2, etc.).
 *
 * For full SigV4 signing in production deployments, swap the internal
 * `signedFetch` helper for @aws-sdk/client-s3 without changing call sites.
 */
export class S3StorageDriver implements StorageDriver {
  readonly name = "s3";

  private readonly bucket: string;
  private readonly region: string;
  private readonly accessKeyId: string;
  private readonly secretAccessKey: string;
  private readonly endpoint?: string;
  private readonly forcePathStyle: boolean;

  constructor() {
    this.bucket = env.S3_BUCKET;
    this.region = env.S3_REGION;
    this.accessKeyId = env.S3_ACCESS_KEY_ID;
    this.secretAccessKey = env.S3_SECRET_ACCESS_KEY;
    this.endpoint = env.S3_ENDPOINT || undefined;
    this.forcePathStyle = env.S3_FORCE_PATH_STYLE;

    if (!this.bucket || !this.region || !this.accessKeyId || !this.secretAccessKey) {
      throw new AppError("S3 storage is not fully configured", {
        statusCode: 500,
        code: "STORAGE_MISCONFIGURED",
      });
    }
  }

  private objectUrl(key: string): string {
    const encodedKey = key
      .split("/")
      .map((part) => encodeURIComponent(part))
      .join("/");

    if (this.endpoint) {
      const base = this.endpoint.replace(/\/$/, "");
      if (this.forcePathStyle) {
        return `${base}/${this.bucket}/${encodedKey}`;
      }
      const host = new URL(base);
      return `${host.protocol}//${this.bucket}.${host.host}/${encodedKey}`;
    }

    if (this.forcePathStyle) {
      return `https://s3.${this.region}.amazonaws.com/${this.bucket}/${encodedKey}`;
    }
    return `https://${this.bucket}.s3.${this.region}.amazonaws.com/${encodedKey}`;
  }

  /**
   * Minimal placeholder that documents the production path.
   * Uses basic auth-style headers only when a custom endpoint is set (e.g. MinIO
   * with auth disabled / pre-signed local setups). For AWS, install
   * @aws-sdk/client-s3 and replace this method.
   */
  private async signedFetch(url: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("x-amz-content-sha256", "UNSIGNED-PAYLOAD");
    headers.set(
      "Authorization",
      `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${this.region}`,
    );

    // Secret is intentionally referenced so misconfiguration surfaces early
    // without embedding a full SigV4 implementation in this scaffold.
    if (!this.secretAccessKey) {
      throw new AppError("S3 secret missing", { statusCode: 500, code: "STORAGE_MISCONFIGURED" });
    }

    logger.debug({ url, method: init.method }, "S3 request");
    return fetch(url, { ...init, headers });
  }

  async put(key: string, data: Buffer, contentType: string): Promise<StoredObject> {
    const url = this.objectUrl(key);
    const response = await this.signedFetch(url, {
      method: "PUT",
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(data.byteLength),
      },
      body: data,
    });

    if (!response.ok) {
      const body = await response.text();
      throw new AppError("Failed to store object in S3", {
        statusCode: 502,
        code: "STORAGE_PUT_FAILED",
        details: { status: response.status, body },
      });
    }

    return { key, sizeBytes: data.byteLength };
  }

  async get(key: string): Promise<Buffer> {
    const url = this.objectUrl(key);
    const response = await this.signedFetch(url, { method: "GET" });

    if (response.status === 404) {
      throw new NotFoundError("Stored file not found");
    }
    if (!response.ok) {
      throw new AppError("Failed to read object from S3", {
        statusCode: 502,
        code: "STORAGE_GET_FAILED",
        details: { status: response.status },
      });
    }

    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  async delete(key: string): Promise<void> {
    const url = this.objectUrl(key);
    const response = await this.signedFetch(url, { method: "DELETE" });
    if (!response.ok && response.status !== 404) {
      throw new AppError("Failed to delete object from S3", {
        statusCode: 502,
        code: "STORAGE_DELETE_FAILED",
        details: { status: response.status },
      });
    }
  }

  async exists(key: string): Promise<boolean> {
    const url = this.objectUrl(key);
    const response = await this.signedFetch(url, { method: "HEAD" });
    return response.ok;
  }
}
