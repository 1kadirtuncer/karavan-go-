import type { Metadata } from "next";
import { VehicleForm } from "@/components/vehicle-form";
import { requireMe } from "@/lib/session";

export const metadata: Metadata = { title: "Karavan ekle" };

export default async function Page() {
  await requireMe("/karavanlarim/yeni");
  return (
    <div className="medium">
      <h1>Karavan ekle</h1>
      <VehicleForm />
    </div>
  );
}
