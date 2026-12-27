/** Tarihler "YYYY-MM-DD" biçimindedir. Aralıklarda bitiş günü dahil değildir. */

export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

export const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

export const nightsBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** Türkiye saatine göre bugün */
export const today = (now: Date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(now);

export const formatDate = (date: string) =>
  new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );

/** Kuruş → "1.250 TL" */
export const formatTL = (kurus: number) =>
  `${new Intl.NumberFormat("tr-TR", { minimumFractionDigits: kurus % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(kurus / 100)} TL`;

/** Gece gece fiyat dökümü; sezon fiyatı olan günlerde o fiyat geçerlidir. */
export function priceBreakdown(
  dailyPrice: number,
  rules: { from: string; to: string; dailyPrice: number }[],
  from: string,
  to: string,
): { date: string; price: number }[] {
  return Array.from({ length: nightsBetween(from, to) }, (_, i) => {
    const date = addDays(from, i);
    const rule = rules.find((r) => date >= r.from && date < r.to);
    return { date, price: rule?.dailyPrice ?? dailyPrice };
  });
}
