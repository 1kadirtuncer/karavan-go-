import { z } from "zod";
import { addressText, identityNumber } from "./booking";
import { isDate } from "./dates";
import { CITY_NAMES } from "./provinces";

export const VEHICLE_TYPES = {
  alcove: "Alkoven motokaravan",
  semi_integrated: "Yarı entegre motokaravan",
  integrated: "Entegre motokaravan",
  campervan: "Campervan",
  towed: "Çekme karavan",
} as const;
export type VehicleType = keyof typeof VEHICLE_TYPES;

export const VEHICLE_STATUS_LABELS = {
  draft: "Taslak",
  submitted: "Onay bekliyor",
  approved: "Onaylandı",
  rejected: "Reddedildi",
  suspended: "Askıda",
} as const;
export type VehicleStatus = keyof typeof VEHICLE_STATUS_LABELS;

export const LISTING_STATUS_LABELS = {
  draft: "Taslak",
  published: "Yayında",
  paused: "Durduruldu",
  archived: "Arşivde",
} as const;
export type ListingStatus = keyof typeof LISTING_STATUS_LABELS;

export const TRANSMISSIONS = { manual: "Manuel", automatic: "Otomatik" } as const;
export const FUELS = { diesel: "Dizel", petrol: "Benzin", lpg: "LPG", hybrid: "Hibrit", electric: "Elektrik" } as const;

export const FEATURES = {
  hasHeating: "Isıtma",
  hasAirConditioning: "Klima",
  hasToilet: "Tuvalet",
  hasShower: "Duş",
  hasKitchen: "Mutfak",
  petsAllowed: "Evcil hayvan kabul",
} as const;
export type Feature = keyof typeof FEATURES;

export const DOCUMENT_KINDS = {
  identity: "Kimlik",
  registration: "Ruhsat (tescil belgesi)",
  insurance: "Sigorta poliçesi",
  driver_license: "Ehliyet",
} as const;
export type DocumentKind = keyof typeof DOCUMENT_KINDS;

/** Karayolları Trafik Yönetmeliği'ndeki sınıflara göre yol gösterici bilgi. */
export function requiredLicense(type: VehicleType, maxMassKg: number): string {
  if (type === "towed") {
    if (maxMassKg <= 750) return "B (çekici araca göre)";
    if (maxMassKg <= 3500) return "BE (araçla toplamı 4.250 kg'a kadarsa eğitimli B de olabilir)";
    return "C1E";
  }
  if (maxMassKg <= 3500) return "B";
  if (maxMassKg <= 7500) return "C1";
  return "C";
}

const num = (label: string, min: number, max: number) =>
  z.coerce
    .number({ error: `${label} için sayı yazın.` })
    .int(`${label} tam sayı olmalı.`)
    .min(min, `${label} en az ${min} olmalı.`)
    .max(max, `${label} en fazla ${max} olabilir.`);

/** Boş bırakılan form alanları null olur. */
const optional = <S extends z.ZodType>(schema: S) =>
  z.preprocess((v) => (v === "" || v === undefined ? null : v), schema.nullable());

const text = (label: string, min: number, max: number) =>
  z
    .string({ error: `${label} yazın.` })
    .trim()
    .min(min, `${label} en az ${min} karakter olmalı.`)
    .max(max, `${label} en fazla ${max} karakter olabilir.`);

export const dateString = z.string({ error: "Tarih seçin." }).refine(isDate, "Geçerli bir tarih seçin.");

export function normalizePlate(input: string): string | null {
  const m = /^(0[1-9]|[1-7]\d|8[01])\s*([A-Z]{1,3})\s*(\d{2,5})$/.exec(input.trim().toLocaleUpperCase("en-US"));
  return m ? `${m[1]} ${m[2]} ${m[3]}` : null;
}

export const vehicleSchema = z.object({
  plate: z.string({ error: "Plaka yazın." }).transform((v, ctx) => {
    const plate = normalizePlate(v);
    if (!plate) {
      ctx.addIssue({ code: "custom", message: "Plakayı 34 ABC 123 biçiminde yazın." });
      return z.NEVER;
    }
    return plate;
  }),
  type: z.enum(Object.keys(VEHICLE_TYPES) as [VehicleType, ...VehicleType[]], { error: "Karavan tipini seçin." }),
  brand: text("Marka", 2, 40),
  model: text("Model", 1, 60),
  modelYear: num("Model yılı", 1970, 2100),
  bodyCode: optional(z.string().trim().toUpperCase().max(4, "Ruhsat kodu en fazla 4 harf.")),
  maxMassKg: num("Azami yüklü ağırlık", 100, 20000),
});

/** Fiyatlar formda TL, veritabanında kuruş. */
const tl = (label: string, min: number) => num(label, min, 1_000_000).transform((v) => v * 100);
const flag = z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean());

export const listingSchema = z.object({
  title: text("Başlık", 10, 100),
  description: text("Açıklama", 30, 4000),
  dailyPrice: tl("Günlük ücret", 100),
  depositInfo: optional(tl("Depozito", 0)),
  minDays: num("En az gün", 1, 90),
  rules: z.string().trim().max(2000, "Kurallar en fazla 2000 karakter olabilir.").default(""),
  city: z.string({ error: "İl seçin." }).refine((c) => CITY_NAMES.includes(c), "İl seçin."),
  district: text("İlçe", 2, 60),
  beds: num("Yatak sayısı", 1, 12),
  seats: optional(num("Yolcu koltuğu", 1, 12)),
  transmission: optional(z.enum(["manual", "automatic"])),
  fuel: optional(z.enum(["diesel", "petrol", "lpg", "hybrid", "electric"])),
  freshWaterL: optional(num("Temiz su tankı", 0, 1000)),
  greyWaterL: optional(num("Gri su tankı", 0, 1000)),
  solarW: optional(num("Güneş paneli", 0, 5000)),
  batteryAh: optional(num("Akü", 0, 5000)),
  hasHeating: flag,
  hasAirConditioning: flag,
  hasToilet: flag,
  hasShower: flag,
  hasKitchen: flag,
  petsAllowed: flag,
});

export const periodSchema = z
  .object({ from: dateString, to: dateString })
  .refine((v) => v.to > v.from, { message: "Bitiş tarihi başlangıçtan sonra olmalı.", path: ["to"] });

export const priceRuleSchema = z
  .object({ from: dateString, to: dateString, dailyPrice: tl("Günlük ücret", 100) })
  .refine((v) => v.to > v.from, { message: "Bitiş tarihi başlangıçtan sonra olmalı.", path: ["to"] });

/** Geçerli bir IBAN ise boşluksuz biçimini, değilse null döndürür (mod 97 denetimi). */
export function normalizeIban(input: string): string | null {
  const iban = input.replace(/\s/g, "").toUpperCase();
  if (!/^TR\d{24}$/.test(iban)) return null;
  const digits = `${iban.slice(4)}2927${iban.slice(2, 4)}`; // T=29, R=27
  return BigInt(digits) % 97n === 1n ? iban : null;
}

export const payoutAccountSchema = z.object({
  identityNumber,
  address: addressText,
  iban: z.string({ error: "IBAN yazın." }).transform((v, ctx) => {
    const iban = normalizeIban(v);
    if (!iban) {
      ctx.addIssue({ code: "custom", message: "Geçerli bir TR IBAN yazın." });
      return z.NEVER;
    }
    return iban;
  }),
});

const list = <S extends z.ZodType>(item: S) =>
  z.preprocess((v) => (v === undefined || v === "" ? [] : Array.isArray(v) ? v : [v]), z.array(item));
const blank = <S extends z.ZodType>(schema: S) => z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

export const searchSchema = z.object({
  city: blank(z.string().refine((c) => CITY_NAMES.includes(c), "İl seçin.")),
  radiusKm: blank(num("Uzaklık", 0, 500)),
  from: blank(dateString),
  to: blank(dateString),
  guests: blank(num("Kişi sayısı", 1, 12)),
  minPrice: blank(tl("En az ücret", 0)),
  maxPrice: blank(tl("En çok ücret", 0)),
  type: list(z.enum(Object.keys(VEHICLE_TYPES) as [VehicleType, ...VehicleType[]])),
  feature: list(z.enum(Object.keys(FEATURES) as [Feature, ...Feature[]])),
  automatic: blank(flag),
  solar: blank(flag),
  /** Yalnızca B sınıfı ehliyetle kullanılabilen veya çekilebilen (750 kg altı) karavanlar */
  licenseB: blank(flag),
  sort: blank(z.enum(["newest", "price", "rating"])),
  page: blank(num("Sayfa", 1, 500)),
});

/** API yanıt türleri */
export interface ListingCard {
  id: string;
  title: string;
  vehicleCode: string;
  type: VehicleType;
  city: string;
  district: string;
  dailyPrice: number;
  beds: number;
  coverUrl: string | null;
  ratingAverage: number | null;
  ratingCount: number;
  distanceKm: number | null;
  /** Arama tarihleri verildiyse o tarihlerin toplamı */
  total: number | null;
}

export interface ListingDetail extends ListingCard {
  description: string;
  rules: string;
  depositInfo: number | null;
  minDays: number;
  status: ListingStatus;
  brand: string;
  model: string;
  modelYear: number;
  license: string;
  specs: {
    beds: number;
    seats: number | null;
    transmission: keyof typeof TRANSMISSIONS | null;
    fuel: keyof typeof FUELS | null;
    freshWaterL: number | null;
    greyWaterL: number | null;
    solarW: number | null;
    batteryAh: number | null;
  } & Record<Feature, boolean>;
  photos: { id: string; url: string; isCover: boolean }[];
  owner: { id: string; name: string; verified: boolean };
  favorite: boolean;
  /** Bakan kişinin bu ilan için sahiple açtığı sohbet */
  conversationId: string | null;
}

export interface Quote {
  from: string;
  to: string;
  nights: { date: string; price: number }[];
  total: number;
  available: boolean;
  reason: string | null;
}

export interface DocumentInfo {
  id: string;
  kind: DocumentKind;
  status: "none" | "pending" | "approved" | "rejected";
  note: string | null;
  url: string;
  createdAt: string;
}

export interface OwnerVehicle {
  id: string;
  code: string | null;
  plate: string;
  type: VehicleType;
  brand: string;
  model: string;
  modelYear: number;
  bodyCode: string | null;
  maxMassKg: number;
  status: VehicleStatus;
  reviewNote: string | null;
  documents: DocumentInfo[];
  listing: (ListingDetail & { priceRules: { id: string; from: string; to: string; dailyPrice: number }[] }) | null;
}

export interface CalendarEntry {
  id: string;
  from: string;
  to: string;
  kind: "booking" | "owner";
}

export interface ReviewQueue {
  vehicles: (Omit<OwnerVehicle, "listing"> & { owner: { id: string; name: string; phone: string } })[];
  identities: (DocumentInfo & { owner: { id: string; name: string; phone: string } })[];
}
