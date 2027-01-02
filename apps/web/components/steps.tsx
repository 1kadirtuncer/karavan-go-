/** Numaralı adım listesi. */
export function Steps({ items }: { items: readonly (readonly [string, string])[] }) {
  return (
    <ol className="how">
      {items.map(([title, text], i) => (
        <li key={title} className="card">
          <span className="number" aria-hidden="true">
            {i + 1}
          </span>
          <h3>{title}</h3>
          <p>{text}</p>
        </li>
      ))}
    </ol>
  );
}

export const RENTER_STEPS = [
  ["Karavanını seç", "Şehir, tarih ve kişi sayısına göre ara, sahibine talep gönder. Sahibin yanıtlamak için 24 saati var."],
  ["Güvenle öde", "Talep kabul edilince 24 saat içinde öde. Paran teslimden sonrasına kadar ödeme kuruluşunda bekler."],
  ["Teslim al, yola çık", "Aracı fotoğrafla, 6 haneli kodunu sahibine söyle. İadede de aynı kod kullanılır."],
] as const;

export const OWNER_STEPS = [
  ["Aracını ekle", "Karavanının bilgilerini ve belgelerini yükle. Kimliğin ve ruhsatın onaylanınca KRV numarası verilir."],
  ["İlanını yayınla", "Fotoğrafları, günlük ücreti, takvimi ve kurallarını sen belirle."],
  ["Talebi kabul et", "Gelen talebi 24 saat içinde yanıtla. Teslimden sonra kira bedelinin tamamı sana aktarılır."],
] as const;
