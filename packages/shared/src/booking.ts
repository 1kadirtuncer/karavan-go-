import { z } from "zod";
import { addDays, isDate, nightsBetween } from "./dates";
import type { Review } from "./review";
import type { BookingStatus, PaymentStatus } from "./states";

/** Sahibin talebi yanıtlama ve kiracının ödeme süresi */
export const RESPOND_HOURS = 24;
export const PAY_HOURS = 24;
/** Teslimden sonra itiraz süresi; dolunca ödeme onaylanır. */
export const DISPUTE_HOURS = 24;
export const MAX_RENTAL_DAYS = 90;
export const MIN_RENTER_NOTE = 20;

const date = z.string({ error: "Tarih seçin." }).refine(isDate, "Tarih seçin.");

export function isTcIdentity(value: string): boolean {
  if (!/^[1-9]\d{10}$/.test(value)) return false;
  const d = [...value].map(Number);
  const odd = d[0]! + d[2]! + d[4]! + d[6]! + d[8]!;
  const even = d[1]! + d[3]! + d[5]! + d[7]!;
  return (((odd * 7 - even) % 10) + 10) % 10 === d[9] && d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

export const identityNumber = z
  .string({ error: "T.C. kimlik numaranızı yazın." })
  .trim()
  .refine(isTcIdentity, "Geçerli bir T.C. kimlik numarası yazın.");

export const addressText = z
  .string({ error: "Adresinizi yazın." })
  .trim()
  .min(10, "Açık adresinizi yazın.")
  .max(300, "Adres en fazla 300 karakter olabilir.");

export const bookingRequestSchema = z.object({
  listingId: z.uuid("İlanı seçin."),
  from: date,
  to: date,
  guests: z.coerce.number("Kişi sayısını yazın.").int("Kişi sayısını yazın.").min(1, "Kişi sayısını yazın.").max(12),
  acceptLicense: z.coerce.boolean().refine((v) => v, "Gereken ehliyete sahip olduğunuzu onaylayın."),
});

export const checkoutSchema = z.object({
  identityNumber,
  address: addressText,
  city: z.string({ error: "Şehir yazın." }).trim().min(2, "Şehir yazın.").max(40),
});

const optionalNumber = (max: number, message: string) =>
  z.preprocess((v) => (v === "" || v === null ? undefined : v), z.coerce.number().int().min(0).max(max, message).optional());

export const handoverSchema = z.object({
  code: z.string({ error: "Kiracının kodunu yazın." }).trim().regex(/^\d{6}$/, "Kod 6 rakamdır."),
  odometerKm: optionalNumber(3_000_000, "Kilometreyi kontrol edin."),
  fuelPercent: optionalNumber(100, "Yakıt 0 ile 100 arasında olmalı."),
});

export const reasonSchema = z.object({
  reason: z
    .string({ error: "Nedenini yazın." })
    .trim()
    .min(MIN_RENTER_NOTE, `En az ${MIN_RENTER_NOTE} karakterle anlatın.`)
    .max(2000),
});

export const decisionSchema = z.object({
  favor: z.enum(["renter", "owner"], "Karar seçin."),
  note: z.string({ error: "Karar notu yazın." }).trim().min(5, "Karar notu yazın.").max(1000),
});

/**
 * İptalde kiracıya iade edilecek tutar. Sahip iptal ederse her zaman tamamı;
 * kiracı iptal ederse teslime 7 günden fazla varsa tamamı, 2-7 gün arası yarısı, daha az kala hiçbiri.
 */
export function cancellationRefund(amount: number, startsOn: string, todayDate: string, by: "renter" | "owner") {
  if (by === "owner") return amount;
  const days = nightsBetween(todayDate, startsOn);
  return days > 7 ? amount : days >= 2 ? Math.floor(amount / 2) : 0;
}

/** Ödemeden 21 gün sonraki ilk çarşamba. Kesin süre ödeme kuruluşu sözleşmesine bağlıdır. */
export function estimatedPayout(paidOn: string) {
  let day = addDays(paidOn, 21);
  while (new Date(`${day}T00:00:00Z`).getUTCDay() !== 3) day = addDays(day, 1);
  return day;
}

export type BookingRole = "renter" | "owner";

export interface BookingSummary {
  id: string;
  role: BookingRole;
  status: BookingStatus;
  from: string;
  to: string;
  amount: number;
  listing: { id: string; title: string; vehicleCode: string; coverUrl: string | null };
  otherName: string;
}

export interface BookingDetail extends BookingSummary {
  guests: number;
  nights: { date: string; price: number }[];
  respondBy: string | null;
  cancelReason: string | null;
  otherId: string;
  /** Yalnızca kesinleşen kiralamada karşı tarafın telefonu */
  otherPhone: string | null;
  payment: {
    status: PaymentStatus;
    refunded: number;
    refundPending: boolean;
    estimatedPayout: string | null;
  } | null;
  /** Kiracıya gösterilen, sahibe söylenecek kod */
  code: { kind: "pickup" | "return"; value: string } | null;
  handovers: {
    kind: "pickup" | "return";
    confirmedAt: string | null;
    odometerKm: number | null;
    fuelPercent: number | null;
    photos: string[];
  }[];
  dispute: {
    id: string;
    status: "open" | "owner_favored" | "renter_favored" | "withdrawn";
    reason: string;
    mine: boolean;
    decisionNote: string | null;
    evidence: string[];
  } | null;
  review: Review | null;
  /** Şu an yapılabilecek işlemler; sunucu belirler. */
  actions: {
    accept: boolean;
    cancel: boolean;
    pay: boolean;
    pickup: boolean;
    return: boolean;
    dispute: boolean;
    addPhoto: ("pickup" | "return")[];
    review: boolean;
    reply: boolean;
  };
  /** İptal edilirse kiracıya dönecek tutar; ödeme yoksa null */
  refundIfCancelled: number | null;
}

export interface AdminPayments {
  disputes: { id: string; bookingId: string; reason: string; openedBy: string; amount: number; evidence: string[] }[];
  /** Teslim kaydı olmadan süresi geçen kiralamalar */
  stuck: { bookingId: string; title: string; from: string; to: string; amount: number }[];
  /** Sonucu ödeme kuruluşundan teyit edilmesi gereken iadeler */
  pendingRefunds: { id: string; bookingId: string; amount: number; createdAt: string }[];
  payments: { bookingId: string; title: string; amount: number; status: PaymentStatus; createdAt: string }[];
}
