import { z } from "zod";
import { isDate } from "./dates";
import { CITY_NAMES } from "./provinces";

export const AMENITIES = {
  electricity: "Elektrik bağlantısı",
  water: "Temiz su",
  dump: "Atık su boşaltma",
  toilet: "Tuvalet",
  shower: "Sıcak duş",
  laundry: "Çamaşırhane",
  wifi: "Wi-Fi",
  market: "Market",
  restaurant: "Restoran",
  beach: "Denize kıyı",
  pets: "Evcil hayvan kabul edilir",
} as const;
export type Amenity = keyof typeof AMENITIES;

export const MAX_CAMPSITE_PHOTOS = 12;
export const CAMPSITE_STATUS = { draft: "Taslak", active: "Yayında", ended: "Anlaşma bitti" } as const;
export type CampsiteStatus = keyof typeof CAMPSITE_STATUS;

const text = (message: string, min: number, max: number) =>
  z.string({ error: message }).trim().min(min, message).max(max, `En fazla ${max} karakter yazın.`);
const coordinate = (message: string, min: number, max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? Number(v.trim().replace(",", ".") || Number.NaN) : v),
    z.number(message).min(min, message).max(max, message),
  );

export const campsiteSchema = z.object({
  name: text("Kamp alanının adını yazın.", 3, 100),
  description: text("Kısa bir açıklama yazın.", 10, 3000),
  city: z.string({ error: "İl seçin." }).refine((v) => CITY_NAMES.includes(v), "İl seçin."),
  district: text("İlçe yazın.", 2, 60),
  // Türkiye'nin sınır kutusu
  latitude: coordinate("Enlem 35.8 ile 42.2 arasında olmalı.", 35.8, 42.2),
  longitude: coordinate("Boylam 25.6 ile 44.9 arasında olmalı.", 25.6, 44.9),
  amenities: z.array(z.enum(Object.keys(AMENITIES) as [Amenity, ...Amenity[]])).default([]),
  discountPercent: z.coerce
    .number("İndirim oranını yazın.")
    .int("Tam sayı yazın.")
    .min(1, "İndirim 1 ile 100 arasında olmalı.")
    .max(100, "İndirim 1 ile 100 arasında olmalı."),
  phone: z.string().trim().max(30, "Telefon çok uzun.").default(""),
  agreementEndsOn: z
    .string()
    .default("")
    .refine((v) => v === "" || isDate(v), "Geçerli bir tarih seçin."),
});

export const campsiteStatusSchema = z.object({ status: z.enum(["draft", "active", "ended"]) });
export const operatorSchema = z.object({
  email: z.union([z.literal(""), z.email("Geçerli bir e-posta yazın.")]),
});

export const campCheckSchema = z.object({
  campsiteId: z.uuid("Kamp alanını seçin."),
  code: z.string({ error: "Araç numarasını yazın." }).trim().min(1, "Araç numarasını yazın.").max(500),
});

/** "krv 42", "KRV-0042" → "KRV-0042" */
export function normalizeVehicleCode(input: string): string | null {
  const m = /^\s*krv[\s-]*(\d{1,6})\s*$/i.exec(input);
  return m ? `KRV-${m[1]!.padStart(4, "0")}` : null;
}

export interface Campsite {
  id: string;
  name: string;
  description: string;
  city: string;
  district: string;
  latitude: number;
  longitude: number;
  amenities: Amenity[];
  discountPercent: number;
  phone: string | null;
  photos: { name: string; url: string }[];
}

export interface AdminCampsite extends Campsite {
  status: CampsiteStatus;
  agreementEndsOn: string | null;
  operatorEmail: string | null;
}

export interface CampCard {
  bookingId: string;
  vehicleCode: string;
  listingTitle: string;
  from: string;
  to: string;
  /** QR kodunun görseli (data: adresi); 60 saniyede bir değişir. */
  qr: string;
}

export interface CampCheck {
  vehicleCode: string;
  renter: string;
  from: string;
  to: string;
  discountPercent: number;
  usedToday: boolean;
  /** Onay için; 5 dakika geçerlidir. */
  token: string;
}

export interface CampDesk {
  id: string;
  name: string;
  discountPercent: number;
  open: boolean;
  uses: { vehicleCode: string; usedOn: string; discountPercent: number }[];
}
