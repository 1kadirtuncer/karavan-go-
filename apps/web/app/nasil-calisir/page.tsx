import type { Metadata } from "next";
import { Faq } from "@/components/faq";
import { OWNER_STEPS, RENTER_STEPS, Steps } from "@/components/steps";

export const metadata: Metadata = { title: "Nasıl çalışır?" };

export default function Page() {
  return (
    <>
      <h1>Nasıl çalışır?</h1>
      <section className="section">
        <h2 className="section-title">Karavan kiralıyorsan</h2>
        <Steps items={RENTER_STEPS} />
      </section>
      <section className="section">
        <h2 className="section-title">Karavanını kiraya veriyorsan</h2>
        <Steps items={OWNER_STEPS} />
      </section>
      <section className="section">
        <h2 className="section-title">Sık sorulanlar</h2>
        <Faq />
      </section>
    </>
  );
}
