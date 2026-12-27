/** Giriş sonrası yalnızca site içi adreslere dönülür. */
export function safePath(value: string | string[] | undefined, fallback = "/hesabim"): string {
  return typeof value === "string" && /^\/(?![/\\])[\w\-/?=&%.]*$/.test(value) ? value : fallback;
}
