/** Kiralama ve ödeme durumları. Geçişler yalnızca bu tablolardan okunur. */

export const PAYMENT_TRANSITIONS = {
  pending: ["held", "failed"],
  held: ["approved", "refunded"],
  // approved → held: iyzico onayı, para aktarılmadan geri çekilirse
  approved: ["transferred", "held"],
  transferred: [],
  refunded: [],
  failed: [],
} as const satisfies Record<string, readonly string[]>;

export type PaymentStatus = keyof typeof PAYMENT_TRANSITIONS;

export const PAYMENT_LABELS: Record<PaymentStatus, string> = {
  pending: "Beklemede",
  held: "Havuzda",
  approved: "Onaylandı",
  transferred: "Sahibine aktarıldı",
  refunded: "İade",
  failed: "Başarısız",
};

export const BOOKING_TRANSITIONS = {
  requested: ["awaiting_payment", "rejected", "expired", "cancelled"],
  awaiting_payment: ["confirmed", "expired", "cancelled"],
  confirmed: ["active", "cancelled"],
  // active → cancelled: teslim sonrası itirazda kiracı haklı bulunursa
  active: ["completed", "cancelled"],
  completed: [],
  rejected: [],
  expired: [],
  cancelled: [],
} as const satisfies Record<string, readonly string[]>;

export type BookingStatus = keyof typeof BOOKING_TRANSITIONS;

export const BOOKING_LABELS: Record<BookingStatus, string> = {
  requested: "Sahibin yanıtı bekleniyor",
  awaiting_payment: "Ödeme bekleniyor",
  confirmed: "Kesinleşti",
  active: "Kiralama sürüyor",
  completed: "Tamamlandı",
  rejected: "Reddedildi",
  expired: "Süresi doldu",
  cancelled: "İptal edildi",
};

export function canTransition<S extends string>(
  table: Record<S, readonly string[]>,
  from: S,
  to: S,
): boolean {
  return table[from].includes(to);
}
