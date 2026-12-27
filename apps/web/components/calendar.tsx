"use client";

import { addDays, type CalendarEntry, today } from "@karavan/shared";
import { useState } from "react";

const monthName = new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "UTC" });

/** Dolu günleri gösteren aylık takvim. Aralıkların bitiş günü boş sayılır. */
export function Calendar({ entries }: { entries: CalendarEntry[] }) {
  const [offset, setOffset] = useState(0);
  const now = today();
  const year = Number(now.slice(0, 4));
  const month = Number(now.slice(5, 7)) - 1;

  return (
    <div>
      <div className="calendar-nav">
        <button type="button" className="link" disabled={offset === 0} onClick={() => setOffset(offset - 1)}>
          ‹ Önceki
        </button>
        <button type="button" className="link" disabled={offset >= 22} onClick={() => setOffset(offset + 1)}>
          Sonraki ›
        </button>
      </div>
      <div className="months">
        {[offset, offset + 1].map((i) => {
          const first = new Date(Date.UTC(year, month + i, 1));
          const start = first.toISOString().slice(0, 10);
          const count = new Date(Date.UTC(year, month + i + 1, 0)).getUTCDate();
          const blank = (first.getUTCDay() + 6) % 7;
          return (
            <div key={start}>
              <h3>{monthName.format(first)}</h3>
              <div className="days">
                {["Pt", "Sa", "Ça", "Pe", "Cu", "Ct", "Pz"].map((d) => (
                  <b key={d}>{d}</b>
                ))}
                {Array.from({ length: blank }, (_, k) => (
                  <span key={`b${k}`} />
                ))}
                {Array.from({ length: count }, (_, k) => {
                  const date = addDays(start, k);
                  const busy = entries.some((e) => date >= e.from && date < e.to);
                  return (
                    <span
                      key={date}
                      className={date < now ? "past" : busy ? "busy" : ""}
                      aria-label={busy ? `${k + 1}, dolu` : undefined}
                    >
                      {k + 1}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <p className="hint">Üstü çizili günler dolu.</p>
    </div>
  );
}
