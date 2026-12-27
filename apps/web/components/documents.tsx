import { DOCUMENT_KINDS, type DocumentInfo } from "@karavan/shared";

const STATUS = { none: "", pending: "İnceleniyor", approved: "Onaylandı", rejected: "Reddedildi" } as const;

export function Documents({ items }: { items: DocumentInfo[] }) {
  if (!items.length) return <p className="hint">Henüz belge yüklenmedi.</p>;
  return (
    <ul className="plain">
      {items.map((d) => (
        <li key={d.id}>
          <a href={d.url}>{DOCUMENT_KINDS[d.kind]}</a>{" "}
          <span className={d.status === "approved" ? "badge ok" : "badge"}>{STATUS[d.status]}</span>
          {d.note && <span className="field-error"> {d.note}</span>}
        </li>
      ))}
    </ul>
  );
}
