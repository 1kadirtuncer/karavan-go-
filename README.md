# Karavan

Sahibinden karavan kiralama pazaryeri. Hazır olanlar: **1. modül** (veritabanı şeması, üyelik) ve **2. modül** (karavan kaydı, belge ve yönetici onayı,
araç numarası, ilan, fotoğraf, takvim, arama) ve **3. modül** (sahip profili, canlı sohbet, yanıt süresi) ve **4. modül** (kiralama, "Paran Güvende" ödeme,
teslim kodu, itiraz, iade). 4. modül yalnızca deneme ödeme sürücüsüyle denendi; iyzico sürücüsü yazıldı ama
sandbox hesabıyla çalıştırılmadı. **5. modül** (yorum ve puan), **6. modül** (kamp alanları, indirim kartı) ve **7. modül**
(yapay zeka asistanı) de hazır.

## Çalıştırma

Gerekenler: Node.js 22+, pnpm 10 (`corepack enable`), Docker (veya PostGIS eklentili PostgreSQL 16).

```bash
cp .env.example .env
docker compose up -d        # veritabanı
pnpm install
pnpm db:migrate
pnpm dev                    # web: http://localhost:3000, API: 4000
```

SMS kodları ve parola yenileme bağlantıları şimdilik **API'nin çalıştığı pencereye** yazılır.

## Yönetici hesabı

Siteden üye olun, sonra:

```bash
pnpm admin:grant sizin@eposta.com
```

Üst menüde **Yönetim** görünür; kimlik ve karavan onayları oradan yapılır. Yüklenen fotoğraf ve belgeler
`.storage/` klasöründe durur ve depoya girmez.

## Sohbet

Mesajlar veritabanında saklanır; canlı bildirim `/api/v1/ws` WebSocket adresinden gelir ve mesaj metni taşımaz.
Bağlantılar API belleğinde tutulduğundan API tek süreç çalışmalıdır. Yeni mesaj e-postası, o sohbette okunmamış
mesaj yokken gönderilir.

## Ödeme

`PAYMENT_DRIVER=test` (varsayılan) para hareketi yapmaz; ödeme adımı `/odeme-deneme/…` sayfasında tamamlanır.
iyzico sandbox için `.env` içinde `PAYMENT_DRIVER=iyzico`, `IYZICO_API_KEY` ve `IYZICO_SECRET_KEY` doldurulur
(pazaryeri özelliği açık hesap gerekir). iyzico panelinde bildirim adresi `…/api/v1/webhooks/iyzico` yapılır;
iyzico dönüş adresinde geçerli SSL sertifikası istediğinden `WEB_URL` HTTPS olmalıdır. Sahiplerin ödeme hesabını sürücü değiştikten sonra yeniden kaydetmesi gerekir.
`WEB_URL` iyzico'nun yönlendireceği adrestir.

Süre aşımı, teslimden 24 saat sonraki onay, iade denemeleri ve aktarım takibi API içinde dakikada bir çalışır.
Kurallar: sahip 24 saatte yanıtlar, kiracı kabulden sonra 24 saatte öder. Kiracı iptalinde teslime 7 günden fazla
varsa tam, 2-7 gün kala yarı iade; daha sonra iade yok. Sahip iptalinde her zaman tam iade.

## Yorum ve puan

Yalnızca tamamlanan kiralamanın kiracısı, o kiralama için bir kez 1-5 puan ve yorum yazar (API ve veritabanı
tetikleyicisi). İlan ve sahip ortalamaları veritabanında güncellenir. Sahip her yoruma bir kez yanıt verir;
yorum ve yanıt sonradan düzenlenemez, yayından kaldırma ekranı yoktur.

## Kamp alanları ve indirim kartı

Yönetici `/yonetim/kamp-alanlari` ekranından kamp alanı ekler, fotoğraf yükler, yayınlar ve üye olan işletmeyi
e-postasıyla atar. Kiracının kartı (`/kamp-karti`) yalnızca araç teslim alınmış ve kiralama günleri içindeyken açılır;
QR kodu 60 saniyede bir yenilenir. İşletme `/dogrulama` ekranında QR veya araç numarasıyla kontrol eder; aynı kiralama
bir kamp alanında günde bir kez kaydedilir. İndirim işletmede uygulanır, platform bu parayı tahsil etmez.

Harita karoları varsayılan olarak `tile.openstreetmap.org` adresinden gelir. Canlıda kullanım koşulları uygun bir
sağlayıcının adresi web derlemesinde `NEXT_PUBLIC_MAP_TILES` ile verilmelidir.

## Yapay zeka asistanı

`/asistan` sayfasındaki Türkçe asistan Claude API'sini kullanır. API sunucusuna `ASSISTANT_API_KEY` (veya
`ANTHROPIC_API_KEY`) verilmezse sayfa "kapalı" görünür. Ayarlar:

| Değişken | Varsayılan | Anlamı |
| --- | --- | --- |
| `ASSISTANT_MODEL` | `claude-opus-5-6` | Model adı. Bu model 30 gün veri saklama gerektirir |
| `ASSISTANT_DAILY_LIMIT` | `1000` | Bütün kullanıcıların toplam günlük mesajı |

Kişi başı sınır ziyaretçide günde 10, üyede 50 mesajdır. Asistan veritabanına doğrudan erişmez; yalnızca ilan arama,
kamp alanı arama, onaylı kural metinleri (`apps/api/src/modules/assistant/knowledge.ts`) ve ilan kartı gösterme
araçlarını çağırabilir. Kurallar (ödeme, iptal, ehliyet) değişirse bu metinler de güncellenmelidir. Model güvenlik
süzgeci yüzünden bir isteği geri çevirirse API aynı çağrıda yedek modeli dener (`fallbacks`).

Asistan henüz gerçek modelle denenmedi; testler sahte modelle çalışır.

## Denetim

```bash
pnpm typecheck
pnpm test                   # veritabanı çalışıyor olmalı; her test dosyası geçici bir veritabanı açar
pnpm build
```

## Klasörler

| Klasör | İçerik |
| --- | --- |
| `apps/web` | Next.js arayüzü |
| `apps/api` | Fastify API (`src/modules/<alan>`) |
| `packages/db` | Drizzle şeması, göçler, veritabanı kural testleri |
| `packages/shared` | Form kuralları, durum geçişleri, ortak türler |

Para alanları kuruş cinsinden tam sayıdır. Tarih aralıklarında bitiş günü dahil değildir.

## Canlıya çıkmadan önce

API, `NODE_ENV=production` iken geliştirme ayarlarıyla **bilerek açılmaz**. Gerekenler:

- [ ] SMS ve e-posta sağlayıcısı (`apps/api/src/integrations/messenger.ts` arayüzünü uygular)
- [ ] Hukukçunun yazdığı üyelik sözleşmesi ve aydınlatma metni (sayfalar şu an boş; `CONSENT_VERSIONS` güncellenmeli)
- [ ] Aydınlatma metni, sohbet mesajlarının saklanma süresini de kapsamalı
- [ ] Aydınlatma metni ve açık rıza, asistan yazışmalarının yurt dışındaki Anthropic'e aktarılmasını (KVKK m.9) kapsamalı;
      asistan sohbetlerinin silinme süresi belirlenmeli
- [ ] Asistanı gerçek anahtarla deneyip Türkçe yanıt kalitesine ve maliyete bakmak
- [ ] iyzico sandbox'ta uçtan uca deneme: alt üye, ödeme formu, onay, kısmi iade, aktarım raporu
- [ ] iyzico'dan yazılı teyit: alt üye payının tutarın %100'ü olması, kısmi iadede alt üye payının davranışı
- [ ] Şirket sahibi karavan sahipleri için alt üye türleri (şu an yalnızca bireysel)
- [ ] Kiracı ehliyeti yalnızca beyanla alınıyor; belge doğrulaması istenirse eklenmeli
- [ ] `STORAGE_DIR` yedeklenen bir diske ayarlanmalı; kimlik ve ruhsat dosyaları için saklama ve silme süresi belirlenmeli
- [ ] `APP_SECRET` için rastgele değer (IBAN'lar bununla şifrelenir; kaybolur veya değişirse okunamaz)
- [ ] `deploy/Caddyfile` benzeri, `X-Forwarded-For` başlığını kendisi yazan bir ters vekil
- [ ] İstek sınırları bellekte tutulur; birden fazla API sunucusu gerekirse ortak depoya taşınmalı
