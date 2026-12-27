/** Ödeme kuruluşu arayüzü. Tutarlar kuruştur. */
export interface PaymentProvider {
  readonly name: "iyzico" | "test";
  /** Sahibi alt üye olarak kaydeder; key verilirse kaydı günceller. */
  registerSubMerchant(input: {
    key: string | null;
    ownerId: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    address: string;
    identityNumber: string;
    iban: string;
  }): Promise<{ key: string }>;
  /** Ödeme formunu açar; kart bilgisi platforma gelmez. */
  startCheckout(input: {
    paymentId: string;
    amount: number;
    subMerchantKey: string;
    itemName: string;
    callbackUrl: string;
    buyer: {
      id: string;
      firstName: string;
      lastName: string;
      email: string;
      phone: string;
      identityNumber: string;
      address: string;
      city: string;
      ip: string;
    };
  }): Promise<{ token: string; url: string }>;
  /** Formun sonucunu kuruluştan sorar. */
  checkout(token: string): Promise<CheckoutResult>;
  /** Havuzdaki tutarın sahibine aktarılmasına onay verir. */
  approve(transactionId: string): Promise<void>;
  disapprove(transactionId: string): Promise<void>;
  refund(transactionId: string, amount: number, ip: string): Promise<{ refundId: string | null }>;
  /** Verilen günde sahiplere gönderilen işlem numaraları */
  paidOut(date: string): Promise<string[]>;
}

export type CheckoutResult =
  | { paid: false }
  | { paid: true; reference: string; paymentId: string; transactionId: string; amount: number; fee: number | null; raw: unknown };

/** Kuruluş isteği açıkça reddetti: işlem yapılmadı, yeniden denenebilir. */
export class ProviderRejected extends Error {}
