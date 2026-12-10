import { AppError } from "../../lib/errors";
import { env } from "../../config/env";
import { LocalStorageDriver } from "./localStorage";
import type { StorageDriver } from "./types";

let storageInstance: StorageDriver | null = null;

export function getStorage(): StorageDriver {
  if (!storageInstance) {
    if (env.STORAGE_DRIVER === "s3") {
      throw new AppError(
        "S3 storage is not implemented (SigV4/SDK required). Use STORAGE_DRIVER=local.",
        { statusCode: 500, code: "STORAGE_NOT_IMPLEMENTED" },
      );
    }
    storageInstance = new LocalStorageDriver();
  }
  return storageInstance;
}

export type { StorageDriver, StoredObject } from "./types";
