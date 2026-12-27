# Canlıya alma rehberi

Tek sunucu yeterlidir (öneri: 2 çekirdek, 4 GB bellek, 40 GB disk, Ubuntu 24.04, Docker yüklü). Kişisel veri
tutulduğu için sunucunun Türkiye'de olması KVKK açısından işi kolaylaştırır.

## 1. Önceden alınacaklar

Bunların bir kısmı günler sürer; erken başlayın.

- [ ] Şirket kaydı ve **iyzico pazaryeri sözleşmesi** (canlı ödeme için şart)
- [ ] iyzico'dan yazılı teyit: alt üye payının tutarın %100'ü olması, kısmi iadede alt üye payının davranışı
- [ ] Netgsm hesabı, onaylı gönderici adı ve API yetkisi (sunucunun IP'si izinli olmalı)
- [ ] E-posta gönderim hesabı (SMTP) ve alan adında SPF, DKIM, DMARC kayıtları
- [ ] Alan adı; A kaydı sunucuyu göstersin
- [ ] Anthropic API anahtarı (asistan için; aylık harcama sınırı koyun)
- [ ] Harita karosu sağlayıcısı (OpenStreetMap'in ücretsiz sunucusu ticari yoğun kullanıma uygun değildir)

Hukukçu ve mali müşavirle:

- [ ] Üyelik sözleşmesi ve aydınlatma metni (sitede **taslak** olarak duruyor; köşeli alanlar doldurulmalı)
- [ ] KVKK: VERBİS kaydı gerekip gerekmediği; Anthropic'e yurt dışı aktarım için standart sözleşme ve Kurum'a
      5 iş günü içinde bildirim
- [ ] ETBİS kaydı ve aracı hizmet sağlayıcı yükümlülükleri, sitede bulunması zorunlu şirket bilgileri
- [ ] Sigorta ve hasar sorumluluğu, cayma hakkı, saklama süreleri

## 2. Kurulum

```bash
git clone https://github.com/1kadirtuncer/karavan-go-.git karavan && cd karavan
cp deploy/env.ornek deploy/.env && chmod 600 deploy/.env
nano deploy/.env                      # değerleri doldurun
cd deploy
docker compose up -d --build          # veritabanı, göçler, API, web ve HTTPS
docker compose ps                     # api "healthy" olmalı
```

Eksik veya güvensiz ayar varsa API **açılmaz**; nedeni `docker compose logs api` çıktısında yazar.
Güvenlik duvarında yalnızca 22, 80 ve 443 açık olsun.

Yönetici hesabı: siteden üye olun, sonra `docker compose exec api pnpm admin:grant sizin@eposta.com`.

## 3. Açmadan önce deneme (sandbox ödemeyle)

- [ ] Üyelik: SMS kodu geliyor; parola yenileme e-postası geliyor ve spam'e düşmüyor
- [ ] Sahip: karavan, belge, yönetici onayı, ilan, IBAN
- [ ] Kiracı: talep, kabul, iyzico test kartıyla ödeme, teslim, iade, yorum
- [ ] İtiraz ve iptalde kısmi iade; ödeme aktarım raporu
- [ ] Kamp alanı ve QR doğrulama; harita görünüyor
- [ ] Asistan Türkçe ve doğru cevap veriyor

Hepsi geçince `deploy/.env` içinde canlı iyzico anahtarlarını ve `IYZICO_BASE_URL=https://api.iyzipay.com`
yazıp `docker compose up -d` çalıştırın. Deneme verisiyle açılmaması için önce veritabanını sıfırlayın
(`docker compose down -v` **bütün verileri siler**; yalnızca açılıştan önce).

## 4. İşletim

**Güncelleme:** `git pull && cd deploy && ./yedek.sh && docker compose up -d --build`

**Yedek:** her gece alın ve **sunucu dışına** da kopyalayın. `crontab -e`:

```
15 3 * * * /home/KULLANICI/karavan/deploy/yedek.sh >> /home/KULLANICI/yedek.log 2>&1
```

`APP_SECRET`'i ayrıca güvenli bir yerde saklayın; yedek onsuz eksiktir.

**Geri yükleme** (`deploy` klasöründe):

```bash
docker compose stop web api
docker compose exec -T db pg_restore -U karavan -d karavan --clean --if-exists < veritabani-....dump
docker compose up -d
docker compose exec -T api tar -C /data/storage -xz < dosyalar-....tar.gz
```

**İzleme:** bir çalışma süresi aracı (ör. UptimeRobot) `https://ALANADI/api/v1/health` adresini yoklasın; veritabanı
erişilemezse hata döner. Günlük bakın: `docker compose logs --since 24h api | grep '"level":50'` (hatalar; ödeme ve
arka plan işi hataları burada görünür).

**Sınırlar:** istek sınırları bellekte tutulduğu için API tek kopya çalışmalıdır.
