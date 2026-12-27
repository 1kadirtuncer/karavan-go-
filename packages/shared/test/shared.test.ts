import { describe, expect, it } from "vitest";
import {
  BOOKING_TRANSITIONS,
  PAYMENT_TRANSITIONS,
  canTransition,
  formatPhone,
  normalizePhone,
  registerSchema,
} from "../src/index";

describe("telefon", () => {
  it.each(["05321234567", "0532 123 45 67", "+90 532 123 45 67", "905321234567", "(532) 123-4567"])(
    "%s tek biçime çevrilir",
    (v) => expect(normalizePhone(v)).toBe("+905321234567"),
  );
  it.each(["02121234567", "0532123456", "+4915112345678", "", "05321234567a"])("%s reddedilir", (v) =>
    expect(normalizePhone(v)).toBeNull(),
  );
  it("okunur biçimde yazılır", () => expect(formatPhone("+905321234567")).toBe("0532 123 45 67"));
});

describe("kayıt formu", () => {
  const valid = {
    firstName: "Ayşe",
    lastName: "Yılmaz",
    email: " Ayse@Ornek.com ",
    phone: "0532 123 45 67",
    password: "uzun-bir-parola",
    acceptTerms: true,
    acknowledgePrivacy: true,
  };
  it("e-posta ve telefonu düzenler", () => {
    const out = registerSchema.parse(valid);
    expect(out.email).toBe("ayse@ornek.com");
    expect(out.phone).toBe("+905321234567");
  });
  it("onay kutuları olmadan geçmez", () => {
    expect(registerSchema.safeParse({ ...valid, acceptTerms: false }).success).toBe(false);
    expect(registerSchema.safeParse({ ...valid, acknowledgePrivacy: undefined }).success).toBe(false);
  });
});

describe("durum geçişleri", () => {
  it("para havuza girmeden onaylanamaz veya aktarılamaz", () => {
    expect(canTransition(PAYMENT_TRANSITIONS, "pending", "approved")).toBe(false);
    expect(canTransition(PAYMENT_TRANSITIONS, "held", "transferred")).toBe(false);
    expect(canTransition(PAYMENT_TRANSITIONS, "held", "approved")).toBe(true);
  });
  it("ödenmemiş kiralama başlayamaz", () => {
    expect(canTransition(BOOKING_TRANSITIONS, "awaiting_payment", "active")).toBe(false);
  });
});
