import { randomUUID } from "node:crypto";
import { type CheckoutResult, type PaymentProvider, ProviderRejected } from "./types";

/**
 * Yalnızca geliştirme ve test: para hareketi yoktur, kayıtlar bellektedir.
 * Canlıda kullanılamaz (bkz. config.ts).
 */
export function testProvider(webUrl: string) {
  const forms = new Map<string, { paymentId: string; amount: number; paid: boolean }>();
  const transactions = new Map<string, { amount: number; refunded: number; approved: boolean }>();
  const transferred = new Set<string>();
  const find = (id: string) => {
    const t = transactions.get(id);
    if (!t) throw new ProviderRejected("İşlem bulunamadı.");
    return t;
  };

  const provider: PaymentProvider & {
    form(token: string): { amount: number; paid: boolean } | undefined;
    pay(token: string): boolean;
    transfer(transactionId: string): void;
    transactions: typeof transactions;
  } = {
    name: "test",
    transactions,
    async registerSubMerchant({ key, ownerId }) {
      return { key: key ?? `test-${ownerId}` };
    },
    async startCheckout({ paymentId, amount }) {
      const token = randomUUID();
      forms.set(token, { paymentId, amount, paid: false });
      return { token, url: new URL(`/odeme-deneme/${token}`, webUrl).toString() };
    },
    form: (token) => forms.get(token),
    pay(token) {
      const form = forms.get(token);
      if (!form) return false;
      form.paid = true;
      transactions.set(`t-${token}`, { amount: form.amount, refunded: 0, approved: false });
      return true;
    },
    async checkout(token): Promise<CheckoutResult> {
      const form = forms.get(token);
      if (!form?.paid) return { paid: false };
      return {
        paid: true,
        reference: form.paymentId,
        paymentId: `p-${token}`,
        transactionId: `t-${token}`,
        amount: form.amount,
        fee: null,
        raw: { test: true },
      };
    },
    async approve(id) {
      find(id).approved = true;
    },
    async disapprove(id) {
      if (transferred.has(id)) throw new ProviderRejected("Tutar aktarılmış.");
      find(id).approved = false;
    },
    async refund(id, amount) {
      const t = find(id);
      if (t.refunded + amount > t.amount) throw new ProviderRejected("İade tutarı ödemeyi aşıyor.");
      t.refunded += amount;
      return { refundId: randomUUID() };
    },
    transfer: (id) => void transferred.add(id),
    async paidOut() {
      return [...transferred];
    },
  };
  return provider;
}

export type TestProvider = ReturnType<typeof testProvider>;
