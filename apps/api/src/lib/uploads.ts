import type { FastifyRequest } from "fastify";
import sharp from "sharp";
import { AppError } from "./errors";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const tooLarge = () => new AppError(413, "file_too_large", "Dosya en fazla 10 MB olabilir.");

/** Tek dosyalı form isteğini okur. */
export async function readUpload(request: FastifyRequest) {
  if (!request.isMultipart()) throw new AppError(400, "no_file", "Bir dosya seçin.");
  const part = await request.file();
  if (!part) throw new AppError(400, "no_file", "Bir dosya seçin.");
  let data: Buffer;
  try {
    data = await part.toBuffer();
  } catch (err) {
    if ((err as { code?: string }).code === "FST_REQ_FILE_TOO_LARGE") throw tooLarge();
    throw err;
  }
  const fields: Record<string, string> = {};
  for (const [name, field] of Object.entries(part.fields)) {
    if (field && !Array.isArray(field) && field.type === "field") fields[name] = String(field.value);
  }
  return { data, fields };
}

/** Türü dosya adından değil içeriğin ilk baytlarından anlar. */
export function sniff(data: Buffer): { ext: "jpg" | "png" | "webp" | "pdf"; mime: string } | null {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return { ext: "jpg", mime: "image/jpeg" };
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: "png", mime: "image/png" };
  }
  if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") {
    return { ext: "webp", mime: "image/webp" };
  }
  if (data.toString("latin1", 0, 5) === "%PDF-") return { ext: "pdf", mime: "application/pdf" };
  return null;
}

/**
 * İlan fotoğrafını yeniden kodlar. Konum (GPS) dahil bütün üst veriler atılır;
 * sahibin ev adresi fotoğraftan okunamaz.
 */
export async function processPhoto(data: Buffer): Promise<Buffer> {
  const bad = new AppError(400, "bad_image", "JPEG, PNG veya WebP biçiminde bir fotoğraf yükleyin.");
  const type = sniff(data);
  if (!type || type.ext === "pdf") throw bad;
  try {
    return await sharp(data, { limitInputPixels: 50_000_000 })
      .rotate()
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw bad;
  }
}
