import nodemailer, { type Transporter } from "nodemailer";

/** SMS ve e-posta gönderimi. */
export interface Messenger {
  sms(to: string, text: string): Promise<void>;
  email(to: string, subject: string, text: string): Promise<void>;
}

/** Geliştirme ortamı: iletileri API penceresine yazar. Canlıda kullanılamaz (bkz. config.ts). */
export const consoleMessenger: Messenger = {
  async sms(to, text) {
    console.log(`\n[SMS → ${to}] ${text}\n`);
  },
  async email(to, subject, text) {
    console.log(`\n[E-POSTA → ${to}] ${subject}\n${text}\n`);
  },
};

export interface LiveMessengerConfig {
  netgsm: { userCode: string; password: string; header: string };
  smtpUrl: string;
  mailFrom: string;
}

/** SMS Netgsm (REST v2), e-posta SMTP ile gider. */
export function liveMessenger(
  { netgsm, smtpUrl, mailFrom }: LiveMessengerConfig,
  send: typeof fetch = fetch,
  mailer: Transporter = nodemailer.createTransport(smtpUrl),
): Messenger {
  const auth = `Basic ${Buffer.from(`${netgsm.userCode}:${netgsm.password}`).toString("base64")}`;
  return {
    async sms(to, text) {
      const res = await send("https://api.netgsm.com.tr/sms/rest/v2/send", {
        method: "POST",
        headers: { authorization: auth, "content-type": "application/json" },
        body: JSON.stringify({
          msgheader: netgsm.header,
          encoding: "TR",
          // Doğrulama kodu ticari ileti değildir; İYS süzgecinden geçmez.
          iysfilter: "0",
          messages: [{ msg: text, no: to.replace(/^\+90/, "") }],
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await res.json().catch(() => null)) as { code?: string; description?: string } | null;
      // Numara ve mesaj (doğrulama kodu) hata kaydına yazılmaz.
      if (!res.ok || body?.code !== "00") {
        throw new Error(`Netgsm SMS gönderilemedi: HTTP ${res.status}, kod ${body?.code ?? "yok"} ${body?.description ?? ""}`);
      }
    },
    async email(to, subject, text) {
      await mailer.sendMail({ from: mailFrom, to, subject, text });
    },
  };
}
