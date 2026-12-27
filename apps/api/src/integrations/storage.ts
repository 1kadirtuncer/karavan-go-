import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";

/** Dosya deposu. Canlıda birden fazla sunucu gerekirse S3 uyumlu bir sürücü yazılır. */
export interface Storage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  remove(key: string): Promise<void>;
}

export function diskStorage(dir: string): Storage {
  const root = resolve(dir);
  const path = (key: string) => {
    const full = resolve(root, key);
    if (!full.startsWith(root + sep)) throw new Error("geçersiz dosya anahtarı");
    return full;
  };
  return {
    async put(key, data) {
      await mkdir(dirname(path(key)), { recursive: true });
      await writeFile(path(key), data);
    },
    async get(key) {
      return readFile(path(key)).catch((err: NodeJS.ErrnoException) => {
        if (err.code === "ENOENT") return null;
        throw err;
      });
    },
    async remove(key) {
      await rm(path(key), { force: true });
    },
  };
}
