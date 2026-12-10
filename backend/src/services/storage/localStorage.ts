import fs from "fs/promises";
import path from "path";
import { env } from "../../config/env";
import { AppError, NotFoundError } from "../../lib/errors";
import type { StorageDriver, StoredObject } from "./types";

function resolveSafePath(key: string): string {
  const root = env.storageLocalPath;
  const resolved = path.resolve(root, key);
  if (!resolved.startsWith(root + path.sep) && resolved !== root) {
    throw new AppError("Invalid storage key", { statusCode: 400, code: "INVALID_STORAGE_KEY" });
  }
  return resolved;
}

export class LocalStorageDriver implements StorageDriver {
  readonly name = "local";

  async put(key: string, data: Buffer, _contentType: string): Promise<StoredObject> {
    const filePath = resolveSafePath(key);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, data);
    return { key, sizeBytes: data.byteLength };
  }

  async get(key: string): Promise<Buffer> {
    const filePath = resolveSafePath(key);
    try {
      return await fs.readFile(filePath);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT") {
        throw new NotFoundError("Stored file not found");
      }
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    const filePath = resolveSafePath(key);
    try {
      await fs.unlink(filePath);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "ENOENT") {
        throw err;
      }
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await fs.access(resolveSafePath(key));
      return true;
    } catch {
      return false;
    }
  }
}
