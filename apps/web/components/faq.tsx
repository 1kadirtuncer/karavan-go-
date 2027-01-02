/** Sık sorulanlar. Yanıtlar platform kurallarıyla (asistanın onaylı metinleriyle) aynı olmalıdır. */
const QUESTIONS = [
  [
    "Hangi ehliyet gerekir?",
    "Motorlu karavanda azami yüklü ağırlık 3.500 kg'a kadarsa B sınıfı yeter; daha ağır araçlarda C1 veya C gerekir. Çekme karavanda ağırlığa göre B, BE veya C1E istenir. Her ilanda gereken ehliyet yazılıdır.",
  ],
  [
    "Param güvende mi?",
    "Ödemeniz teslimden 24 saat sonrasına kadar ödeme kuruluşunda bekler, sonra sahibine aktarılır. Sorun varsa kiralama sayfasından itiraz açabilirsiniz; itiraz açıkken ödeme sahibine onaylanmaz.",
  ],
  [
    "İptal edersem param geri gelir mi?",
    "Teslime 7 günden fazla varsa tamamı, 2-7 gün varsa yarısı iade edilir; 2 günden az kala iade yapılmaz. Sahip iptal ederse her zaman tamamı iade edilir.",
  ],
  [
    "Komisyon veya depozito alıyor musunuz?",
    "Platform komisyonu yoktur; ödeme kuruluşu ücretini de platform karşılar. Depozito uygulamadan tahsil edilmez.",
  ],
  [
    "Karavanımı nasıl kiraya veririm?",
    "Üye olup aracınızı ve belgelerinizi ekleyin. Kimliğiniz ve ruhsat onaylanınca ilanınızı yayınlayabilirsiniz. Motorlu karavanın ruhsatında SA (kamp taşıtı) kodu olmalıdır.",
  ],
] as const;

export function Faq() {
  return (
    <div className="faq">
      {QUESTIONS.map(([q, a]) => (
        <details key={q} className="card">
          <summary>{q}</summary>
          <p>{a}</p>
        </details>
      ))}
    </div>
  );
}
