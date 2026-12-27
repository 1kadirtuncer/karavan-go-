import type { z } from "zod";
import { AppError } from "./errors";

export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value ?? {});
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join(".") || "form";
    fields[key] ??= issue.message;
  }
  throw new AppError(400, "invalid_input", Object.values(fields)[0] ?? "Bilgileri kontrol edin.", fields);
}
