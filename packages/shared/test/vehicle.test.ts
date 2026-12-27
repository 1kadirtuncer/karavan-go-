import { describe, expect, it } from "vitest";
import {
  PROVINCES,
  formatTL,
  isDate,
  listingSchema,
  nightsBetween,
  normalizeIban,
  normalizePlate,
  priceBreakdown,
  requiredLicense,
  searchSchema,
  today,
} from "../src/index";

describe("karavan kuralları", () => {
  it("plakayı düzenler", () => {
    expect(normalizePlate("34abc123")).toBe("34 ABC 123");
    expect(normalizePlate("06 ih 4567")).toBe("06 IH 4567");
    for (const bad of ["82 A 123", "34 123", "ABC", "34 ABCD 12"]) expect(normalizePlate(bad)).toBeNull();
  });
  it("IBAN denetimi", () => {
    expect(normalizeIban("TR33 0006 1005 1978 6457 8413 26")).toBe("TR330006100519786457841326");
    expect(normalizeIban("TR33 0006 1005 1978 6457 8413 27")).toBeNull();
    expect(normalizeIban("DE89370400440532013000")).toBeNull();
  });
  it("ehliyet sınıfı ağırlığa göre", () => {
    expect(requiredLicense("alcove", 3500)).toBe("B");
    expect(requiredLicense("integrated", 4400)).toBe("C1");
    expect(requiredLicense("towed", 750)).toMatch(/^B /);
    expect(requiredLicense("towed", 1500)).toMatch(/^BE/);
  });
  it("81 il vardır", () => expect(new Set(PROVINCES.map((p) => p[0])).size).toBe(81));
});

describe("tarih ve fiyat", () => {
  it("geçersiz tarihleri reddeder", () => {
    expect(isDate("2027-02-28")).toBe(true);
    expect(isDate("2027-02-30")).toBe(false);
    expect(isDate("27-2-1")).toBe(false);
  });
  it("Türkiye saatine göre gün", () => expect(today(new Date("2027-01-01T22:30:00Z"))).toBe("2027-01-02"));
  it("sezon fiyatı yalnızca kendi günlerine uygulanır, iade günü sayılmaz", () => {
    const nights = priceBreakdown(100, [{ from: "2027-07-02", to: "2027-07-04", dailyPrice: 150 }], "2027-07-01", "2027-07-05");
    expect(nights.map((n) => n.price)).toEqual([100, 150, 150, 100]);
    expect(nightsBetween("2027-03-27", "2027-03-29")).toBe(2);
  });
  it("lira biçimi", () => {
    expect(formatTL(2_000_000)).toBe("20.000 TL");
    expect(formatTL(85825)).toBe("858,25 TL");
  });
});

describe("formlar", () => {
  it("ilan formundaki metinleri sayıya ve kuruşa çevirir", () => {
    const out = listingSchema.parse({
      title: "Aile için alkoven karavan",
      description: "Dört kişilik, bakımlı, güneş panelli alkoven karavan.",
      dailyPrice: "4500",
      depositInfo: "",
      minDays: "3",
      city: "İzmir",
      district: "Urla",
      beds: "4",
      seats: "",
      solarW: "",
      hasShower: "on",
    });
    expect(out).toMatchObject({ dailyPrice: 450000, depositInfo: null, seats: null, hasShower: true, hasToilet: false });
  });
  it("arama parametreleri tek veya çok değerli olabilir", () => {
    expect(searchSchema.parse({ type: "towed", city: "", guests: "" })).toMatchObject({ type: ["towed"], city: undefined });
    expect(searchSchema.parse({ feature: ["hasToilet", "hasShower"] }).feature).toHaveLength(2);
  });
});
