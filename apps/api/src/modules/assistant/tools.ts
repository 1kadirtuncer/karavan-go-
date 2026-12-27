import { and, asc, eq, inArray, schema as s } from "@karavan/db";
import {
  AMENITIES,
  type Amenity,
  type AssistantCards,
  CITY_NAMES,
  FEATURES,
  type Feature,
  requiredLicense,
  searchSchema,
  VEHICLE_TYPES,
  type VehicleType,
} from "@karavan/shared";
import { z } from "zod";
import type { Context } from "../../context";
import type { ModelTool } from "../../integrations/assistant";
import { AppError } from "../../lib/errors";
import { visible as visibleCampsite } from "../campsites/routes";
import { search } from "../listings/search";
import { KNOWLEDGE, type Topic } from "./knowledge";

const RESULT_LIMIT = 10;
export const CARD_LIMIT = 6;

const keys = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const city = z.enum(CITY_NAMES as [string, ...string[]]);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const inputs = {
  ilan_ara: z.object({
    il: city.optional(),
    yaricap_km: z.number().int().min(1).max(500).optional(),
    alis: date.optional(),
    iade: date.optional(),
    kisi: z.number().int().min(1).max(12).optional(),
    gunluk_en_cok_tl: z.number().int().min(0).max(1_000_000).optional(),
    tipler: z.array(z.enum(keys(VEHICLE_TYPES))).optional(),
    donanim: z.array(z.enum(keys(FEATURES))).optional(),
    otomatik: z.boolean().optional(),
    gunes_paneli: z.boolean().optional(),
    b_ehliyeti: z.boolean().optional(),
    siralama: z.enum(["newest", "price", "rating"]).optional(),
  }),
  kamp_alani_ara: z.object({ il: city.optional(), imkanlar: z.array(z.enum(keys(AMENITIES))).optional() }),
  bilgi_bankasi_ara: z.object({ konu: z.enum(keys(KNOWLEDGE)) }),
  ilan_kartlari_goster: z.object({
    ilan_idleri: z.array(z.uuid()).min(1).max(CARD_LIMIT),
    alis: date.optional(),
    iade: date.optional(),
  }),
};
export type ToolName = keyof typeof inputs;

const DESCRIPTIONS: Record<ToolName, string> = {
  ilan_ara:
    "Yayındaki karavan ilanlarını arar. Karavan önermeden önce her zaman bunu kullan. Tarih verilirse yalnızca o tarihlerde boş olanlar döner; alis ve iade birlikte verilir (iade günü kiralamaya dahil değildir). yaricap_km verilirse il merkezine uzaklığa göre arar, verilmezse yalnızca o ildekiler döner. En fazla 10 sonuç.",
  kamp_alani_ara: "Anlaşmalı (indirimli) kamp alanlarını listeler. il verilmezse hepsi döner.",
  bilgi_bankasi_ara: "Ehliyet, ödeme, iptal, teslim, indirim, yorum ve yayınlama kurallarının onaylı metnini getirir. Bu konularda cevap vermeden önce kullan.",
  ilan_kartlari_goster:
    "Seçtiğin ilanları kullanıcıya fotoğraflı kart olarak gösterir. Yalnızca ilan_ara sonuçlarındaki id'leri ver. Kartlar cevap metninin ALTINDA görünür. Fiyat ve puan kartta veritabanından yazılır. Tarih biliniyorsa alis ve iade ekle ki toplam fiyat görünsün.",
};

export const TOOLS: ModelTool[] = keys(inputs).map((name) => {
  const { $schema: _, ...input } = z.toJSONSchema(inputs[name]);
  return { name, description: DESCRIPTIONS[name], input_schema: input as ModelTool["input_schema"], eager_input_streaming: true };
});

export const STATUS: Record<ToolName, string> = {
  ilan_ara: "İlanlar aranıyor…",
  kamp_alani_ara: "Kamp alanları aranıyor…",
  bilgi_bankasi_ara: "Kurallar kontrol ediliyor…",
  ilan_kartlari_goster: "Kartlar hazırlanıyor…",
};

/** Seçilen ilanların güncel kartları; artık yayında olmayan veya o tarihte dolu olan düşer. */
export async function cards(ctx: Context, ids: string[], from?: string, to?: string): Promise<AssistantCards> {
  const dated = from && to;
  let found;
  try {
    found = await search(ctx, searchSchema.parse(dated ? { from, to } : {}), { ids });
  } catch (err) {
    // Geçmiş tarihli eski bir sohbet açıldığında kartlar tarihsiz gösterilir.
    if (!(err instanceof AppError) || !dated) throw err;
    return cards(ctx, ids);
  }
  const items = ids.flatMap((id) => found.items.find((i) => i.id === id) ?? []);
  return { from: dated ? from : null, to: dated ? to : null, items };
}

async function searchListings(ctx: Context, q: z.output<typeof inputs.ilan_ara>) {
  const query = searchSchema.parse({
    city: q.il,
    radiusKm: q.yaricap_km,
    from: q.alis,
    to: q.iade,
    guests: q.kisi,
    maxPrice: q.gunluk_en_cok_tl,
    type: q.tipler as VehicleType[] | undefined,
    feature: q.donanim as Feature[] | undefined,
    automatic: q.otomatik,
    solar: q.gunes_paneli,
    licenseB: q.b_ehliyeti,
    sort: q.siralama,
  });
  const result = await search(ctx, query);
  const items = result.items.slice(0, RESULT_LIMIT);
  const extra = items.length
    ? await ctx.db
        .select({ l: s.listings, spec: s.listingSpecs, type: s.vehicles.type, maxMassKg: s.vehicles.maxMassKg })
        .from(s.listings)
        .innerJoin(s.listingSpecs, eq(s.listingSpecs.listingId, s.listings.id))
        .innerJoin(s.vehicles, eq(s.vehicles.id, s.listings.vehicleId))
        .where(inArray(s.listings.id, items.map((i) => i.id)))
    : [];
  return {
    toplam: result.total,
    ilanlar: items.map((i) => {
      const e = extra.find((x) => x.l.id === i.id)!;
      return {
        id: i.id,
        baslik: i.title,
        tip: VEHICLE_TYPES[i.type],
        yer: `${i.district}, ${i.city}`,
        il_merkezine_km: i.distanceKm,
        gunluk_tl: i.dailyPrice / 100,
        toplam_tl: i.total === null ? null : i.total / 100,
        en_az_gun: e.l.minDays,
        yatak: i.beds,
        koltuk: e.spec.seats,
        ehliyet: requiredLicense(e.type, e.maxMassKg),
        donanim: Object.entries(FEATURES).filter(([k]) => e.spec[k as Feature]).map(([, label]) => label),
        puan: i.ratingAverage,
        yorum_sayisi: i.ratingCount,
        ilan_metni: e.l.description.slice(0, 300),
      };
    }),
  };
}

async function searchCampsites(ctx: Context, q: z.output<typeof inputs.kamp_alani_ara>) {
  const rows = await ctx.db
    .select()
    .from(s.campsites)
    .where(and(visibleCampsite(), q.il ? eq(s.campsites.city, q.il) : undefined))
    .orderBy(asc(s.campsites.name));
  return rows
    .filter((c) => (q.imkanlar ?? []).every((a) => c.amenities.includes(a)))
    .slice(0, 20)
    .map((c) => ({
      ad: c.name,
      yer: `${c.district}, ${c.city}`,
      indirim_yuzde: c.discountPercent,
      imkanlar: c.amenities.map((a) => AMENITIES[a as Amenity]),
      sayfa: `/kamp-alanlari/${c.id}`,
    }));
}

export interface ToolOutcome {
  content: string;
  isError?: boolean;
  cards?: AssistantCards;
}

const fail = (content: string): ToolOutcome => ({ content, isError: true });
const json = (value: unknown): ToolOutcome => ({ content: JSON.stringify(value) });

/** Modelin verdiği girdi güvenilmezdir; her araç önce şemayla denetlenir. */
export async function runTool(ctx: Context, name: string, input: unknown): Promise<ToolOutcome> {
  if (!Object.hasOwn(inputs, name)) return fail("Böyle bir araç yok.");
  const parsed = inputs[name as ToolName].safeParse(input);
  if (!parsed.success) return fail(`Geçersiz girdi: ${z.prettifyError(parsed.error)}`);
  try {
    switch (name as ToolName) {
      case "ilan_ara":
        return json(await searchListings(ctx, parsed.data as z.output<typeof inputs.ilan_ara>));
      case "kamp_alani_ara":
        return json({ kamp_alanlari: await searchCampsites(ctx, parsed.data as z.output<typeof inputs.kamp_alani_ara>) });
      case "bilgi_bankasi_ara":
        return json(KNOWLEDGE[(parsed.data as { konu: Topic }).konu]);
      case "ilan_kartlari_goster": {
        const q = parsed.data as z.output<typeof inputs.ilan_kartlari_goster>;
        const shown = await cards(ctx, q.ilan_idleri, q.alis, q.iade);
        if (!shown.items.length) return fail("Bu id'lerle yayında ve uygun ilan yok. Önce ilan_ara ile ara.");
        return { ...json({ gosterilen: shown.items.map((i) => i.id) }), cards: shown };
      }
    }
  } catch (err) {
    if (err instanceof AppError) return fail(err.message);
    if (err instanceof z.ZodError) return fail(err.issues[0]?.message ?? "Geçersiz girdi.");
    throw err;
  }
}
