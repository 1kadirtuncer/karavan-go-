# Karavan

Sahibinden karavan kiralama pazaryeri. Hazır olanlar: **1. modül** (veritabanı şeması, üyelik) ve **2. modül** (karavan kaydı, belge ve yönetici onayı,
araç numarası, ilan, fotoğraf, takvim, arama) ve **3. modül** (sahip profili, canlı sohbet, yanıt süresi).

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
- [ ] iyzico alt üye kaydı (`PAYOUT_DRIVER=test` canlıda reddedilir)
- [ ] `STORAGE_DIR` yedeklenen bir diske ayarlanmalı; kimlik ve ruhsat dosyaları için saklama ve silme süresi belirlenmeli
- [ ] `APP_SECRET` için rastgele değer (IBAN'lar bununla şifrelenir; kaybolur veya değişirse okunamaz)
- [ ] `deploy/Caddyfile` benzeri, `X-Forwarded-For` başlığını kendisi yazan bir ters vekil
- [ ] İstek sınırları bellekte tutulur; birden fazla API sunucusu gerekirse ortak depoya taşınmalı
