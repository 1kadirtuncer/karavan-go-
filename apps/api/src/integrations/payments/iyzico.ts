import { createHmac, randomBytes } from "node:crypto";
import { type CheckoutResult, type PaymentProvider, ProviderRejected } from "./types";

/**
 * iyzico pazaryeri. İstek biçimi ve imza, iyzico'nun resmî iyzipay-node 2.0.72 kütüphanesinden alındı.
 * İmza, ödeme formu, onay, iade, alt üye ve webhook biçimi docs.iyzico.com ile karşılaştırıldı (27 Aralık 2026).
 * Aktarım raporu ucu (paidOut) yalnızca kütüphanede var, belgelerde bulunamadı. Sandbox hesabıyla henüz denenmedi.
 */
export function iyzicoProvider(config: { apiKey: string; secretKey: string; baseUrl: string }, send: typeof fetch = fetch): PaymentProvider {
  const lira = (kurus: number) => (kurus / 100).toFixed(2);
  const kurus = (value: unknown) => Math.round(Number(value) * 100);

  async function call<T>(path: string, body: Record<string, unknown>, method = "POST"): Promise<T> {
    const random = `${Date.now()}${randomBytes(8).toString("hex")}`;
    const json = JSON.stringify({ locale: "tr", ...body });
    const signature = createHmac("sha256", config.secretKey).update(random + path + json).digest("hex");
    const auth = Buffer.from(`apiKey:${config.apiKey}&randomKey:${random}&signature:${signature}`).toString("base64");
    // Ağ hatası ve zaman aşımı ProviderRejected değildir: işlemin yapılıp yapılmadığı bilinmez.
    const res = await send(new URL(path, config.baseUrl), {
      method,
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        authorization: `IYZWSv2 ${auth}`,
        "x-iyzi-rnd": random,
      },
      body: json,
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await res.json()) as T & { status?: string; errorCode?: string; errorMessage?: string };
    if (data.status === "failure") throw new ProviderRejected(`iyzico ${data.errorCode}: ${data.errorMessage}`);
    if (data.status !== "success") throw new Error(`iyzico beklenmeyen yanıt (${res.status})`);
    return data;
  }

  return {
    name: "iyzico",
    async registerSubMerchant({ key, ownerId, firstName, lastName, email, phone, address, identityNumber, iban }) {
      const person = {
        contactName: firstName,
        contactSurname: lastName,
        name: `${firstName} ${lastName}`,
        email,
        gsmNumber: phone,
        address,
        identityNumber,
        iban,
        currency: "TRY",
      };
      if (key) {
        await call("/onboarding/submerchant", { subMerchantKey: key, ...person }, "PUT");
        return { key };
      }
      const res = await call<{ subMerchantKey: string }>("/onboarding/submerchant", {
        subMerchantExternalId: ownerId,
        subMerchantType: "PERSONAL",
        ...person,
      });
      return { key: res.subMerchantKey };
    },

    async startCheckout({ paymentId, amount, subMerchantKey, itemName, callbackUrl, buyer }) {
      const address = {
        contactName: `${buyer.firstName} ${buyer.lastName}`,
        city: buyer.city,
        country: "Turkey",
        address: buyer.address,
      };
      const res = await call<{ token: string; paymentPageUrl: string }>(
        "/payment/iyzipos/checkoutform/initialize/auth/ecom",
        {
          conversationId: paymentId,
          basketId: paymentId,
          price: lira(amount),
          paidPrice: lira(amount),
          currency: "TRY",
          paymentGroup: "LISTING",
          callbackUrl,
          buyer: {
            id: buyer.id,
            name: buyer.firstName,
            surname: buyer.lastName,
            identityNumber: buyer.identityNumber,
            email: buyer.email,
            gsmNumber: buyer.phone,
            registrationAddress: buyer.address,
            city: buyer.city,
            country: "Turkey",
            ip: buyer.ip,
          },
          billingAddress: address,
          shippingAddress: address,
          basketItems: [
            {
              id: paymentId,
              name: itemName,
              category1: "Karavan kiralama",
              itemType: "VIRTUAL",
              price: lira(amount),
              subMerchantKey,
              // %0 komisyon: sahibin payı kira bedelinin tamamıdır.
              subMerchantPrice: lira(amount),
            },
          ],
        },
      );
      return { token: res.token, url: res.paymentPageUrl };
    },

    async checkout(token): Promise<CheckoutResult> {
      let res: {
        paymentStatus?: string;
        paymentId: string;
        conversationId?: string;
        basketId?: string;
        paidPrice: unknown;
        fraudStatus?: number;
        iyziCommissionRateAmount?: number;
        iyziCommissionFee?: number;
        itemTransactions?: { paymentTransactionId: string }[];
      };
      try {
        res = await call("/payment/iyzipos/checkoutform/auth/ecom/detail", { token });
      } catch (err) {
        // Form henüz tamamlanmadıysa kuruluş hata döndürür.
        if (err instanceof ProviderRejected) return { paid: false };
        throw err;
      }
      const transaction = res.itemTransactions?.[0]?.paymentTransactionId;
      // fraudStatus 1: risk incelemesinden geçti. 0 incelemede, -1 reddedildi.
      if (res.paymentStatus !== "SUCCESS" || res.fraudStatus !== 1 || !transaction) return { paid: false };
      const fee = (res.iyziCommissionRateAmount ?? 0) + (res.iyziCommissionFee ?? 0);
      return {
        paid: true,
        reference: res.basketId ?? res.conversationId ?? "",
        paymentId: String(res.paymentId),
        transactionId: String(transaction),
        amount: kurus(res.paidPrice),
        fee: fee ? kurus(fee) : null,
        raw: res,
      };
    },

    async approve(paymentTransactionId) {
      await call("/payment/iyzipos/item/approve", { paymentTransactionId });
    },
    async disapprove(paymentTransactionId) {
      await call("/payment/iyzipos/item/disapprove", { paymentTransactionId });
    },
    async refund(paymentTransactionId, amount, ip) {
      const res = await call<{ paymentTransactionId?: string; hostReference?: string }>("/payment/refund", {
        paymentTransactionId,
        price: lira(amount),
        currency: "TRY",
        ip,
      });
      return { refundId: res.hostReference ?? null };
    },
    async paidOut(date) {
      const res = await call<{ payoutCompletedTransactions?: { paymentTransactionId: string }[] }>(
        "/reporting/settlement/payoutcompleted",
        { date },
      );
      return (res.payoutCompletedTransactions ?? []).map((t) => String(t.paymentTransactionId));
    },
  };
}
