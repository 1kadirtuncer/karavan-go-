import type { Metadata } from "next";
import { LegalDraft } from "@/components/legal";

export const metadata: Metadata = { title: "Üyelik sözleşmesi" };

export default function Page() {
  return (
    <LegalDraft title="Üyelik sözleşmesi">
      <h2>1. Taraflar ve konu</h2>
      <p>
        Bu sözleşme [şirket unvanı] (platform) ile üye arasındadır. Platform, karavan sahipleri ile kiracıları buluşturan
        aracı hizmet sağlayıcıdır; kendi karavanı yoktur ve kiralama sözleşmesinin tarafı değildir. Kiralama, karavan
        sahibi ile kiracı arasında kurulur.
      </p>
      <h2>2. Üyelik</h2>
      <p>
        Üye 18 yaşını doldurduğunu ve verdiği bilgilerin doğru olduğunu kabul eder. Hesabın ve parolanın güvenliğinden üye
        sorumludur. Platform, bu sözleşmeye aykırı davranan üyeliği askıya alabilir.
      </p>
      <h2>3. Karavan sahibinin yükümlülükleri</h2>
      <p>
        Sahip, aracı kiraya verme hakkına sahip olduğunu; ruhsat, muayene, sigorta ve vergi yükümlülüklerini yerine
        getirdiğini; ilan bilgilerinin doğru olduğunu kabul eder. Kimlik ve ruhsat onaylanmadan ilan yayınlanmaz.
      </p>
      <h2>4. Kiracının yükümlülükleri</h2>
      <p>
        Kiracı, araca uygun ve geçerli ehliyeti olduğunu, aracı teslim aldığı durumda (olağan kullanım dışında) iade
        edeceğini ve trafik cezalarının kendisine ait olduğunu kabul eder.
      </p>
      <h2>5. Ödeme ve ücretler</h2>
      <p>
        Platform komisyon almaz. Kira bedeli ödeme kuruluşunda tutulur ve teslimden 24 saat sonra, açık itiraz yoksa,
        sahibine aktarılır. Depozito platform tarafından tahsil edilmez; taraflar arasındadır.
      </p>
      <h2>6. İptal ve iade</h2>
      <p>
        Kiracı iptalinde teslime 7 günden fazla varsa tam, 2-7 gün varsa yarı iade yapılır; 2 günden az kala iade yapılmaz.
        Sahip iptalinde her zaman tam iade yapılır. [Tüketici mevzuatı ve cayma hakkı istisnası hukukçu tarafından eklenecek.]
      </p>
      <h2>7. Teslim ve itiraz</h2>
      <p>
        Teslim ve iade, uygulamadaki fotoğraf ve kodla kayıt altına alınır. İtiraz süresi teslimden itibaren 24 saattir;
        itiraz sürerken ödeme sahibine onaylanmaz.
      </p>
      <h2>8. Yorumlar ve mesajlar</h2>
      <p>
        Yorumu yalnızca kiralamayı tamamlayan kiracı yazar. Hakaret, yanıltıcı bilgi ve platform dışı ödemeye yönlendirme
        yasaktır.
      </p>
      <h2>9. Kamp indirimleri ve asistan</h2>
      <p>
        Kamp alanı indirimini işletme uygular; platform indirimin veya kamp hizmetinin garantörü değildir. Yapay zeka
        asistanının yanıtları bilgilendirme amaçlıdır ve bağlayıcı değildir.
      </p>
      <h2>10. Sorumluluk, sigorta ve uyuşmazlık</h2>
      <p>[Hasar, kaza, sigorta kapsamı, sorumluluk sınırı, yetkili mahkeme ve tüketici hakem heyeti hükümleri.]</p>
    </LegalDraft>
  );
}
