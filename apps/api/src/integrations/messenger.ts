/** SMS ve e-posta gönderimi. Sağlayıcı seçilince bu arayüz uygulanacak. */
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
