import { env } from "../../config/env";
import { LocalStorageDriver } from "./localStorage";
import { S3StorageDriver } from "./s3Storage";
import type { StorageDriver } from "./types";

let storageInstance: StorageDriver | null = null;

export function getStorage(): StorageDriver {
  if (!storageInstance) {
    storageInstance =
      env.STORAGE_DRIVER === "s3" ? new S3StorageDriver() : new LocalStorageDriver();
  }
  return storageInstance;
}

export type { StorageDriver, StoredObject } from "./types";
