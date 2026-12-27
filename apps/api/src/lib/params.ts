import { z } from "zod";
import { AppError } from "./errors";

export const notFound = () => new AppError(404, "not_found", "Kayıt bulunamadı.");

/** Adresteki kimlik geçerli bir UUID değilse kayıt yok sayılır. */
export function idParam(params: unknown, name = "id"): string {
  const value = (params as Record<string, unknown>)[name];
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw notFound();
  return parsed.data;
}
