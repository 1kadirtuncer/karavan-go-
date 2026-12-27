import type { Metadata } from "next";
import { LegalDraft } from "@/components/legal";

export const metadata: Metadata = { title: "Aydınlatma metni" };

export default function Page() {
  return (
    <LegalDraft title="Kişisel verilerin korunmasına ilişkin aydınlatma metni">
      <p>
        Veri sorumlusu [şirket unvanı], [adres], MERSİS no [numara], e-posta [iletişim adresi]. Bu metin 6698 sayılı
        Kanun&apos;un (KVKK) 10. maddesi uyarınca hazırlanmıştır.
      </p>

      <h2>Hangi verileri işliyoruz?</h2>
      <ul>
        <li>Üyelik: ad, soyad, e-posta, cep telefonu, parolanızın geri döndürülemez özeti, oturum kayıtları.</li>
        <li>Karavan sahipliği: kimlik ve ruhsat görselleri, araç bilgileri, ilan metni ve fotoğrafları, IBAN (şifreli).</li>
        <li>Ödeme ve alt üyelik: T.C. kimlik numarası ve adres ödeme kuruluşuna iletilir, veritabanımızda saklanmaz. Kart bilgileriniz bize ulaşmaz.</li>
        <li>Kiralama: tarihler, ehliyet beyanı, teslim ve iade fotoğrafları, itiraz kayıtları, ödeme durumu.</li>
        <li>İletişim ve içerik: üyeler arası mesajlar, yorum ve puanlar, asistana yazdıklarınız.</li>
        <li>Teknik kayıtlar: IP adresi, istek zamanı ve adresi.</li>
      </ul>

      <h2>Neden işliyoruz?</h2>
      <p>
        Üyelik ve kiralama sözleşmesini kurmak ve yerine getirmek (KVKK m.5/2-c), yasal yükümlülükleri karşılamak (m.5/2-ç),
        bir hakkı korumak (m.5/2-e) ve temel haklarınıza zarar vermeden platformun güvenliğini sağlamak (m.5/2-f) için.
      </p>

      <h2>Kimlerle paylaşıyoruz?</h2>
      <ul>
        <li>Kiralamanın karşı tarafı: adınız ve kiralama için gereken bilgiler.</li>
        <li>Anlaşmalı kamp alanı: indirim doğrulamasında adınız, soyadınızın baş harfi ve kiralamanın araç bilgisi.</li>
        <li>iyzico (ödeme), Netgsm (SMS), [e-posta sağlayıcısı], [barındırma sağlayıcısı].</li>
        <li>Anthropic (yapay zeka asistanı): asistana yazdıklarınız yanıt üretmek için iletilir.</li>
        <li>Harita görselleri için [harita sağlayıcısı]: harita açıldığında tarayıcınızın IP adresi sağlayıcıya ulaşır.</li>
        <li>Talep halinde yetkili kamu kurumları.</li>
      </ul>

      <h2>Yurt dışına aktarım</h2>
      <p>
        Asistana yazdıklarınız yurt dışında bulunan Anthropic&apos;e, KVKK m.9 uyarınca [standart sözleşme / diğer güvence]
        çerçevesinde aktarılır. Asistana kimlik, kart veya sağlık bilgisi yazmayın. Asistanı kullanmadan da platformun
        bütün özelliklerinden yararlanabilirsiniz.
      </p>

      <h2>Ne kadar saklıyoruz?</h2>
      <ul>
        <li>Asistan sohbetleri: üye olmayanlarda son mesajdan itibaren 30 gün, üyelerde 1 yıl.</li>
        <li>Oturum kayıtları süresi dolunca, doğrulama kodları süresi dolduktan bir gün sonra silinir.</li>
        <li>Üyelik, kiralama ve ödeme kayıtları: ilgili mevzuattaki zamanaşımı süreleri boyunca, [süre].</li>
        <li>Kimlik ve ruhsat görselleri: [süre]. Sunucu kayıtları: [süre].</li>
      </ul>

      <h2>Çerezler</h2>
      <p>
        Yalnızca zorunlu iki çerez kullanılır: oturumunuzu açık tutan <code>karavan_oturum</code> (30 gün) ve üye olmadan
        asistan sohbetinizi size bağlayan <code>karavan_ziyaretci</code> (1 yıl). Reklam veya takip çerezi yoktur.
      </p>

      <h2>Haklarınız</h2>
      <p>
        KVKK m.11 uyarınca verilerinize erişme, düzeltilmesini veya silinmesini isteme, aktarıldığı kişileri öğrenme ve
        itiraz etme haklarınız vardır. Başvurunuzu [başvuru adresi] adresine iletebilirsiniz; en geç 30 gün içinde yanıtlanır.
      </p>
    </LegalDraft>
  );
}
