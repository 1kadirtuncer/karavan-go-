# Karavan

Sahibinden karavan kiralama pazaryeri. Şu an **1. modül** hazır: veritabanı şeması ve üyelik.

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
- [ ] `APP_SECRET` için rastgele değer
- [ ] `deploy/Caddyfile` benzeri, `X-Forwarded-For` başlığını kendisi yazan bir ters vekil
- [ ] İstek sınırları bellekte tutulur; birden fazla API sunucusu gerekirse ortak depoya taşınmalı
