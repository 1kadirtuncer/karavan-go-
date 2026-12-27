import nodemailer from "nodemailer";
import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config";
import { liveMessenger } from "../src/integrations/messenger";

const config = {
  netgsm: { userCode: "850000", password: "parola", header: "KARAVAN" },
  smtpUrl: "smtp://localhost:25",
  mailFrom: "Karavan <bilgi@ornek.com>",
};
const reply = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

describe("canlı ileti sürücüsü", () => {
  it("SMS'i Netgsm biçiminde gönderir", async () => {
    const send = reply({ code: "00", jobid: "1" });
    await liveMessenger(config, send).sms("+905321234567", "kod 123456");
    const [url, init] = send.mock.calls[0]!;
    expect(url).toBe("https://api.netgsm.com.tr/sms/rest/v2/send");
    expect(new Headers(init!.headers).get("authorization")).toBe(`Basic ${btoa("850000:parola")}`);
    expect(JSON.parse(init!.body as string)).toEqual({
      msgheader: "KARAVAN",
      encoding: "TR",
      iysfilter: "0",
      messages: [{ msg: "kod 123456", no: "5321234567" }],
    });
  });

  it("Netgsm hatasında kodu sızdırmadan hata verir", async () => {
    const sms = liveMessenger(config, reply({ code: "30" }, 401)).sms("+905321234567", "kod 123456");
    await expect(sms).rejects.toThrow(/kod 30/);
    await expect(sms).rejects.not.toThrow(/123456|532/);
  });

  it("e-postayı gönderen adresiyle yollar", async () => {
    const mailer = nodemailer.createTransport({ jsonTransport: true });
    const sent = vi.spyOn(mailer, "sendMail");
    await liveMessenger(config, fetch, mailer).email("uye@ornek.com", "Konu", "Metin");
    expect(sent).toHaveBeenCalledWith({ from: config.mailFrom, to: "uye@ornek.com", subject: "Konu", text: "Metin" });
  });
});

describe("canlı ayar denetimi", () => {
  const live = {
    NODE_ENV: "production",
    DATABASE_URL: "postgres://x",
    WEB_URL: "https://ornek.com",
    APP_SECRET: "a".repeat(64),
    MESSAGE_DRIVER: "live",
    NETGSM_USERCODE: "1",
    NETGSM_PASSWORD: "2",
    NETGSM_HEADER: "3",
    SMTP_URL: "smtps://a:b@ornek.com:465",
    MAIL_FROM: "bilgi@ornek.com",
    PAYMENT_DRIVER: "iyzico",
    IYZICO_API_KEY: "k",
    IYZICO_SECRET_KEY: "s",
  };
  const paths = (env: Record<string, string>) => {
    try {
      loadConfig(env);
      return [];
    } catch (err) {
      return (err as { issues: { path: string[] }[] }).issues.map((i) => i.path[0]);
    }
  };

  it("eksiksiz ayarla açılır; eksik veya güvensiz ayarla açılmaz", () => {
    expect(paths(live)).toEqual([]);
    expect(paths({ ...live, SMTP_URL: "" })).toEqual(["SMTP_URL"]);
    expect(paths({ ...live, WEB_URL: "http://ornek.com" })).toEqual(["WEB_URL"]);
    expect(paths({ ...live, MESSAGE_DRIVER: "console" })).toEqual(["MESSAGE_DRIVER"]);
  });
});
