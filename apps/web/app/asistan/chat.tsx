"use client";

import { type AssistantEvent, type AssistantMessage, type AssistantState, MAX_ASSISTANT_TEXT } from "@karavan/shared";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { ListingCard } from "@/components/listing-card";

const EXAMPLES = [
  "Temmuzda 4 kişi Fethiye'de 5 gün karavan kiralamak istiyoruz",
  "B sınıfı ehliyetle hangi karavanları kullanabilirim?",
  "İzmir'de denize yakın indirimli kamp alanı var mı?",
];

/** Sunucunun SSE akışını olay olay okur. */
async function* events(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop()!;
    for (const part of parts) if (part.startsWith("data: ")) yield JSON.parse(part.slice(6)) as AssistantEvent;
  }
}

export function Chat({ initial }: { initial: AssistantState }) {
  const [threadId, setThreadId] = useState(initial.threadId);
  const [messages, setMessages] = useState(initial.messages);
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (busy) end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, status, busy]);

  async function send(question: string) {
    if (busy || !question.trim()) return;
    setBusy(true);
    setError("");
    setText("");
    setStatus("Düşünüyor…");
    const before = messages;
    let answer: AssistantMessage = { role: "assistant", text: "", cards: null };
    const show = () => setMessages([...before, { role: "user", text: question, cards: null }, answer]);
    show();
    // Hata olursa soru yazı alanına geri döner; sunucu yarım turu kaydetmez.
    const fail = (message: string) => {
      setMessages(before);
      setText(question);
      setError(message);
    };
    try {
      const res = await fetch("/api/v1/assistant/messages", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: question, threadId: threadId ?? undefined }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        fail(data?.error?.message ?? "Asistan yanıt veremedi.");
        return;
      }
      let finished = false;
      for await (const event of events(res.body)) {
        if (event.type === "status") setStatus(event.text);
        else if (event.type === "text") {
          setStatus("");
          answer = { ...answer, text: answer.text + event.text };
          show();
        } else if (event.type === "cards") {
          answer = { ...answer, cards: event.cards };
          show();
        } else if (event.type === "done") {
          finished = true;
          setThreadId(event.threadId);
        } else {
          finished = true;
          fail(event.message);
        }
      }
      if (!finished) fail("Bağlantı koptu. Lütfen yeniden deneyin.");
    } catch {
      fail("Sunucuya ulaşılamadı. Bağlantınızı kontrol edip yeniden deneyin.");
    } finally {
      setStatus("");
      setBusy(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void send(text.trim());
  }

  return (
    <div className="stack">
      {messages.length === 0 ? (
        <div className="actions">
          {EXAMPLES.map((example) => (
            <button key={example} type="button" className="button secondary small" disabled={busy} onClick={() => void send(example)}>
              {example}
            </button>
          ))}
        </div>
      ) : (
        <ol className="assistant" aria-live="polite">
          {messages.map((m, i) => (
            <li key={i} className={m.role}>
              {m.text && <p className="pre">{m.text}</p>}
              {m.cards && (
                <ul className="listings">
                  {m.cards.items.map((item) => (
                    <ListingCard key={item.id} item={item} query={m.cards!.from ? `?from=${m.cards!.from}&to=${m.cards!.to}` : ""} />
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
      {status && (
        <p className="meta" role="status">
          {status}
        </p>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="soru">Sorunuz</label>
          <textarea
            id="soru"
            rows={3}
            maxLength={MAX_ASSISTANT_TEXT}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send(text.trim());
              }
            }}
          />
        </div>
        <div className="actions">
          <button type="submit" className="button" disabled={busy || !text.trim()}>
            {busy ? "Yanıtlanıyor…" : "Gönder"}
          </button>
          {threadId && (
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => {
                setThreadId(null);
                setMessages([]);
                setError("");
              }}
            >
              Yeni sohbet
            </button>
          )}
        </div>
      </form>
      <p className="hint">
        Yanıtları yapay zeka (Anthropic Claude) üretir ve yanılabilir; ilan sayfasındaki bilgileri kontrol edin. Yazdıklarınız yanıt
        için Anthropic&apos;e gönderilir. Kimlik, kart veya telefon bilgisi yazmayın.
      </p>
      <div ref={end} />
    </div>
  );
}
