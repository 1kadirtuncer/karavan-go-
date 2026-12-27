/** Ödeme kuruluşundaki alt üye kaydı. iyzico uygulaması ödeme modülünde yazılacak. */
export interface PayoutProvider {
  register(input: { ownerId: string; iban: string }): Promise<{ subMerchantKey: string; active: boolean }>;
}

/** Yalnızca geliştirme: hiçbir yere bilgi göndermez. Canlıda kullanılamaz (bkz. config.ts). */
export const testPayouts: PayoutProvider = {
  async register({ ownerId }) {
    return { subMerchantKey: `test-${ownerId}`, active: true };
  },
};
