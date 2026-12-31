/**
 * Asistanın kural sorularında kullanacağı onaylı metinler. Model bu konularda hafızasından konuşmaz.
 * Yeni kayıt kaynağıyla ve doğrulama tarihiyle eklenir; kural değişirse burası da güncellenir.
 */
export const KNOWLEDGE = {
  ehliyet: {
    title: "Karavan için gereken ehliyet",
    text: "Motorlu karavanda azami yüklü ağırlık 3.500 kg'a kadarsa B, 3.500-7.500 kg arası C1, daha ağırsa C sınıfı gerekir. Çekme karavan 750 kg'a kadarsa çekici araca uyan B yeterlidir; 750-3.500 kg arası BE gerekir (araçla toplam 4.250 kg'a kadarsa eğitim almış B de olabilir); 3.500 kg üstü C1E gerekir. Her ilanda gereken ehliyet ruhsattaki ağırlıktan hesaplanıp yazılır.",
    source: "Karayolları Trafik Yönetmeliği ehliyet sınıfları",
    date: "2026-12-27",
  },
  odeme: {
    title: "Paran Güvende ödeme",
    text: "Kiracı talep gönderir, sahibin yanıtlamak için 24 saati vardır. Sahip kabul edince kiracı 24 saat içinde öder. Para teslimden 24 saat sonrasına kadar ödeme kuruluşunda bekler, sonra sahibine aktarılır. Platform komisyonu yoktur; ödeme kuruluşu ücretini platform karşılar. Depozito uygulamadan tahsil edilmez.",
    source: "Karavan Go platform kuralları",
    date: "2026-12-27",
  },
  iptal: {
    title: "İptal ve iade",
    text: "Kiracı iptal ederse teslime 7 günden fazla varsa tam, 2-7 gün varsa yarı iade yapılır; 2 günden az kala iade yoktur. Sahip iptal ederse kiracıya her zaman tam iade yapılır.",
    source: "Karavan Go platform kuralları",
    date: "2026-12-27",
  },
  teslim: {
    title: "Teslim, iade ve itiraz",
    text: "Teslimde kiracı aracı fotoğraflar ve 6 haneli kodunu sahibine söyler; iadede de kod kullanılır. Sorun varsa kiralama sayfasından itiraz açılır; itiraz açıkken ödeme sahibine onaylanmaz, kararı yönetici verir.",
    source: "Karavan Go platform kuralları",
    date: "2026-12-27",
  },
  kamp_indirimi: {
    title: "Kamp alanı indirimi",
    text: "Karavanı teslim alan kiracı, kiralama günlerinde anlaşmalı kamp alanlarında indirimden yararlanır. Kamp indirim kartı ekranındaki QR kod veya araç numarası işletmede doğrulanır. Aynı kamp alanında günde bir kez kaydedilir.",
    source: "Karavan Go platform kuralları",
    date: "2026-12-27",
  },
  yorum: {
    title: "Yorum ve puan",
    text: "Yalnızca kiralamayı tamamlayan kiracı 1-5 puan ve yorum yazabilir. Sahip bir kez yanıtlar.",
    source: "Karavan Go platform kuralları",
    date: "2026-12-27",
  },
  ilan_sartlari: {
    title: "Karavan yayınlama şartları",
    text: "Karavan yayınlanmadan önce sahibin kimliği ve aracın ruhsatı yönetici tarafından onaylanır. Motorlu karavanın ruhsatında SA (kamp taşıtı) kodu olmalıdır. Onaylanan karavana KRV ile başlayan araç numarası verilir.",
    source: "Karavan Go platform kuralları",
    date: "2026-12-27",
  },
} as const;
export type Topic = keyof typeof KNOWLEDGE;
