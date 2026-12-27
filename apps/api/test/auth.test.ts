import { createDb, eq, schema as s } from "@karavan/db";
import { createTestDatabase } from "@karavan/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig } from "../src/config";
import { testProvider } from "../src/integrations/payments/test";
import { diskStorage } from "../src/integrations/storage";
import { createLimiter } from "../src/lib/rate-limit";

let test: Awaited<ReturnType<typeof createTestDatabase>>;
let conn: ReturnType<typeof createDb>;
let app: Awaited<ReturnType<typeof buildApp>>;
let clock = Date.now();
let n = 0;
const sent: { to: string; text: string }[] = [];

beforeAll(async () => {
  test = await createTestDatabase();
  conn = createDb(test.url);
  app = await buildApp({
    config: loadConfig({ NODE_ENV: "test", DATABASE_URL: test.url }),
    db: conn.db,
    messenger: {
      sms: async (to, text) => void sent.push({ to, text }),
      email: async (to, _subject, text) => void sent.push({ to, text }),
    },
    limit: createLimiter(() => clock),
    storage: diskStorage("/tmp/karavan-auth-test"),
    payments: testProvider("http://localhost:3000"),
    assistant: null,
  });
});
afterAll(async () => {
  await app.close();
  await conn.pool.end();
  await test.drop();
});

function person() {
  n++;
  return {
    firstName: "Ayşe",
    lastName: "Yılmaz",
    email: `ayse${n}@ornek.com`,
    phone: `0532${String(n).padStart(7, "0")}`,
    password: "uzun-bir-parola",
    acceptTerms: true,
    acknowledgePrivacy: true,
  };
}

function call(method: "GET" | "POST" | "PATCH", url: string, payload?: object, cookie?: string, headers = {}) {
  clock += 3_600_001; // IP sınırı testleri birbirini etkilemesin
  return app.inject({
    method,
    url: `/api/v1${url}`,
    payload,
    headers: { ...(cookie && { cookie }), ...headers },
  });
}

const cookieOf = (res: Awaited<ReturnType<typeof call>>) => {
  const c = res.cookies.find((x) => x.name === "karavan_oturum");
  return c ? `${c.name}=${c.value}` : "";
};
const lastCode = (phone: string) => sent.findLast((m) => m.to === `+90${phone.slice(1)}`)!.text.match(/\d{6}/)![0];
const wrong = (code: string) => (code === "000000" ? "111111" : "000000");

async function register() {
  const p = person();
  const res = await call("POST", "/auth/register", p);
  expect(res.statusCode).toBe(201);
  return { p, cookie: cookieOf(res), me: res.json() };
}

/** Bekleme süresini atlamak için eski kodları geçmişe alır. */
const age = () => conn.db.update(s.verificationTokens).set({ createdAt: new Date(Date.now() - 2 * 3_600_000) });

describe("kayıt ve giriş", () => {
  it("üyelik açar, onayları kaydeder, parolayı açık saklamaz", async () => {
    const { p, cookie, me } = await register();
    expect(me).toMatchObject({ email: p.email, phoneVerified: false, role: "member" });
    expect(me).not.toHaveProperty("passwordHash");
    const [row] = await conn.db.select().from(s.users).where(eq(s.users.id, me.id));
    expect(row!.passwordHash).toMatch(/^scrypt\$/);
    expect(row!.passwordHash).not.toContain(p.password);
    const consents = await conn.db.select().from(s.consents).where(eq(s.consents.userId, me.id));
    expect(consents.map((c) => c.kind).sort()).toEqual(["privacy_notice", "terms"]);
    expect((await call("GET", "/me", undefined, cookie)).json().id).toBe(me.id);
  });

  it("oturum çerezi tarayıcı betiklerine kapalıdır", async () => {
    const res = await call("POST", "/auth/register", person());
    expect(res.cookies[0]).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
  });

  it("aynı e-posta ikinci kez kullanılamaz", async () => {
    const { p } = await register();
    const res = await call("POST", "/auth/register", { ...person(), email: p.email.toUpperCase() });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.fields.email).toContain("üyelik var");
  });

  it("hataları alan alan Türkçe döndürür", async () => {
    const res = await call("POST", "/auth/register", { email: "x", password: "kısa" });
    expect(res.statusCode).toBe(400);
    const { fields } = res.json().error;
    expect(Object.keys(fields)).toEqual(
      expect.arrayContaining(["firstName", "email", "phone", "password", "acceptTerms"]),
    );
    expect(fields.password).toBe("Parola en az 10 karakter olmalı.");
  });

  it("yanlış parola ve olmayan hesap aynı yanıtı verir", async () => {
    const { p } = await register();
    const a = await call("POST", "/auth/login", { email: p.email, password: "yanlis-parola" });
    const b = await call("POST", "/auth/login", { email: "yok@ornek.com", password: "yanlis-parola" });
    expect([a.statusCode, a.json()]).toEqual([401, b.json()]);
  });

  it("giriş yapar, çıkışta oturum sunucuda da kapanır", async () => {
    const { p } = await register();
    const cookie = cookieOf(await call("POST", "/auth/login", { email: p.email, password: p.password }));
    expect((await call("GET", "/me", undefined, cookie)).statusCode).toBe(200);
    expect((await call("POST", "/auth/logout", undefined, cookie)).statusCode).toBe(204);
    expect((await call("GET", "/me", undefined, cookie)).statusCode).toBe(401);
  });

  it("bir hesaba art arda parola denemesi engellenir", async () => {
    const { p } = await register();
    const attempt = () =>
      app.inject({ method: "POST", url: "/api/v1/auth/login", payload: { email: p.email, password: "yanlis" } });
    clock += 3_600_001;
    for (let i = 0; i < 10; i++) expect((await attempt()).statusCode).toBe(401);
    const res = await attempt();
    expect(res.statusCode).toBe(429);
    expect(res.headers["retry-after"]).toBeDefined();
  });

  it("başka siteden gelen isteği reddeder", async () => {
    const res = await call("POST", "/auth/logout", undefined, undefined, { origin: "https://kotu.example" });
    expect(res.statusCode).toBe(403);
    const ok = await call("POST", "/auth/logout", undefined, undefined, { origin: "http://localhost:3000" });
    expect(ok.statusCode).toBe(204);
  });
});

describe("telefon doğrulama", () => {
  it("kayıtta gönderilen kodla doğrular; numara değişince yeniden ister", async () => {
    const { p, cookie } = await register();
    const code = lastCode(p.phone);
    expect((await call("POST", "/auth/phone/verify", { code: wrong(code) }, cookie)).json().error.code).toBe("wrong_code");
    expect((await call("POST", "/auth/phone/verify", { code }, cookie)).json().phoneVerified).toBe(true);
    const changed = await call("PATCH", "/me", { phone: "0533 999 88 77" }, cookie);
    expect(changed.json()).toMatchObject({ phone: "+905339998877", phoneVerified: false, firstName: "Ayşe" });
  });

  it("beş yanlış denemeden sonra doğru kod da geçmez", async () => {
    const { p, cookie } = await register();
    const code = lastCode(p.phone);
    await Promise.all(
      Array.from({ length: 5 }, () => call("POST", "/auth/phone/verify", { code: wrong(code) }, cookie)),
    );
    expect((await call("POST", "/auth/phone/verify", { code }, cookie)).json().error.code).toBe("code_expired");
  });

  it("art arda SMS istenemez ve saatlik sınır vardır", async () => {
    const { cookie } = await register();
    const send = () => call("POST", "/auth/phone/send-code", undefined, cookie);
    expect((await send()).statusCode).toBe(429);
    await age();
    const results = await Promise.all([send(), send(), send()]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([204, 429, 429]);
  });

  it("bir numara yalnızca bir üyelikte doğrulanır", async () => {
    const first = await register();
    await call("POST", "/auth/phone/verify", { code: lastCode(first.p.phone) }, first.cookie);
    await age();
    const res = await call("POST", "/auth/register", { ...person(), phone: first.p.phone });
    const second = await call("POST", "/auth/phone/verify", { code: lastCode(first.p.phone) }, cookieOf(res));
    expect(second.json().error.code).toBe("phone_taken");
  });
});

describe("parola yenileme", () => {
  it("bağlantı bir kez çalışır ve eski oturumları kapatır", async () => {
    const { p, cookie } = await register();
    expect((await call("POST", "/auth/password/forgot", { email: p.email })).statusCode).toBe(202);
    const mail = await expect.poll(() => sent.find((m) => m.to === p.email)).toBeDefined().then(() => sent.find((m) => m.to === p.email)!);
    const token = mail.text.match(/parola-yenile#([\w-]+)/)![1]!;
    const reset = () => call("POST", "/auth/password/reset", { token, password: "yepyeni-bir-parola" });
    expect((await reset()).statusCode).toBe(204);
    expect((await reset()).json().error.code).toBe("link_invalid");
    expect((await call("GET", "/me", undefined, cookie)).statusCode).toBe(401);
    expect((await call("POST", "/auth/login", { email: p.email, password: "yepyeni-bir-parola" })).statusCode).toBe(200);
  });

  it("olmayan e-posta için de aynı yanıtı verir", async () => {
    expect((await call("POST", "/auth/password/forgot", { email: "kimse@ornek.com" })).statusCode).toBe(202);
  });
});

describe("canlı ortam", () => {
  it("geliştirme ayarlarıyla açılmaz", () => {
    expect(() => loadConfig({ NODE_ENV: "production", DATABASE_URL: "x" })).toThrow(/APP_SECRET/);
    expect(() => loadConfig({ NODE_ENV: "production", DATABASE_URL: "x" })).toThrow(/MESSAGE_DRIVER/);
  });
});
