import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";

// OWASP'ın önerdiği scrypt ayarlarından biri: N=2^15, r=8, p=3
const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, 32, COST, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${(await derive(password, salt)).toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64");
  const actual = await derive(password, Buffer.from(salt, "base64"));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export const randomToken = () => randomBytes(32).toString("base64url");
export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
export const smsCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** 6 haneli kod kolay denendiği için özet, sunucudaki gizli anahtarla alınır. */
export const codeHash = (secret: string, userId: string, code: string) =>
  createHmac("sha256", secret).update(`${userId}:${code}`).digest("hex");

const ibanKey = (secret: string) => createHash("sha256").update(`iban:${secret}`).digest();

/** IBAN veritabanında AES-256-GCM ile şifreli durur. */
export function encrypt(secret: string, value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", ibanKey(secret), iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}

export function decrypt(secret: string, value: string): string {
  const [iv, tag, data] = value.split(".").map((p) => Buffer.from(p, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", ibanKey(secret), iv!);
  decipher.setAuthTag(tag!);
  return Buffer.concat([decipher.update(data!), decipher.final()]).toString("utf8");
}

/** Teslim ve iade kodu; saklanmaz, gizli anahtardan her seferinde üretilir. */
export function handoverCode(secret: string, bookingId: string, kind: "pickup" | "return") {
  const digest = createHmac("sha256", secret).update(`handover:${bookingId}:${kind}`).digest();
  return String(digest.readUInt32BE(0) % 1_000_000).padStart(6, "0");
}

/**
 * Kamp indirim kartının süreli imzalı jetonu. `card` kiracının QR kodu, `confirm` işletmenin
 * onay adımı içindir; biri diğerinin yerine geçmez.
 */
export function campToken(secret: string, purpose: "card" | "confirm", bookingId: string, expiresAt: number) {
  const body = `${bookingId}.${expiresAt}`;
  return `${body}.${createHmac("sha256", secret).update(`camp:${purpose}:${body}`).digest("base64url").slice(0, 22)}`;
}

export function readCampToken(secret: string, purpose: "card" | "confirm", token: string, now = Date.now()) {
  const [bookingId, expires] = token.split(".");
  if (!bookingId || !/^\d+$/.test(expires ?? "") || Number(expires) < now) return null;
  const expected = Buffer.from(campToken(secret, purpose, bookingId, Number(expires)));
  const actual = Buffer.from(token);
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? bookingId : null;
}
