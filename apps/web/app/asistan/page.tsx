import type { AssistantState } from "@karavan/shared";
import type { Metadata } from "next";
import { get } from "@/lib/server-api";
import { Chat } from "./chat";

export const metadata: Metadata = { title: "Karavan asistanı" };

export default async function Page() {
  const state = await get<AssistantState>("/assistant");
  return (
    <div className="medium stack">
      <h1>Karavan asistanı</h1>
      {state.available ? (
        <>
          <p>Nereye, ne zaman, kaç kişi gideceğinizi yazın; uygun karavanları birlikte bulalım.</p>
          <Chat initial={state} />
        </>
      ) : (
        <p className="notice">Asistan şu an kapalı.</p>
      )}
    </div>
  );
}
