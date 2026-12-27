"use client";

import { type ChatMessage, type ConversationThread, MESSAGE_MAX } from "@karavan/shared";
import { type FormEvent, type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { sendTyping, subscribe } from "@/lib/chat-socket";
import { formatMoment } from "@/lib/moment";

/** Aynı kimlikli mesajın yeni hali eskisinin yerini alır. */
function merge(current: ChatMessage[], incoming: ChatMessage[]) {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function Chat({ initial }: { initial: ConversationThread }) {
  const { id, other } = initial;
  const url = `/conversations/${id}/messages`;
  const [messages, setMessages] = useState(initial.messages);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastTypingSent = useRef(0);

  const markRead = useCallback(() => {
    if (document.visibilityState === "visible") void api("POST", `/conversations/${id}/read`);
  }, [id]);

  const reload = useCallback(async () => {
    const res = await api<ConversationThread>("GET", url);
    if (!res.ok) return;
    setMessages((current) => {
      const overlaps = res.data.messages.some((m) => current.some((c) => c.id === m.id));
      // Arada kaçan mesaj olabilecekse eski liste atılır; boşluklu geçmiş gösterilmez.
      if (!overlaps && res.data.hasMore) {
        setHasMore(true);
        return res.data.messages;
      }
      return merge(current, res.data.messages);
    });
    markRead();
  }, [url, markRead]);

  useEffect(() => {
    markRead();
    document.addEventListener("visibilitychange", markRead);
    const unsubscribe = subscribe((e) => {
      if (e.type === "open") return void reload();
      if (e.conversationId !== id) return;
      if (e.type === "typing") {
        setTyping(true);
        clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setTyping(false), 4000);
      } else {
        if (e.type === "message") setTyping(false);
        void reload();
      }
    });
    return () => {
      document.removeEventListener("visibilitychange", markRead);
      clearTimeout(typingTimer.current);
      unsubscribe();
    };
  }, [id, markRead, reload]);

  // Yeni mesaj gelince liste sona kayar; eski mesaj yüklenince yerinde kalır.
  const lastId = messages.at(-1)?.id;
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [lastId]);

  async function older() {
    const res = await api<ConversationThread>("GET", `${url}?before=${messages[0]!.id}`);
    if (!res.ok) return setError(res.error.message);
    setMessages((current) => merge(current, res.data.messages));
    setHasMore(res.data.hasMore);
  }

  async function send(event?: FormEvent) {
    event?.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true);
    setError("");
    const res = await api<ChatMessage>("POST", url, { body: text });
    setBusy(false);
    if (!res.ok) return setError(res.error.fields?.body ?? res.error.message);
    setText("");
    setMessages((current) => merge(current, [res.data]));
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  }

  return (
    <section className="card chat">
      <ol ref={list} className="messages">
        {hasMore && (
          <li className="older">
            <button type="button" className="link" onClick={older}>
              Daha eski mesajlar
            </button>
          </li>
        )}
        {messages.map((m) => (
          <li key={m.id} className={m.mine ? "mine" : ""}>
            <div className="bubble">{m.body}</div>
            <span className="meta">
              {formatMoment(m.createdAt)}
              {m.mine && (m.readAt ? " · Okundu" : " · Gönderildi")}
            </span>
          </li>
        ))}
      </ol>
      <p className="meta typing" aria-live="polite">
        {typing ? `${other.name} yazıyor…` : ""}
      </p>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <form onSubmit={send}>
        <label htmlFor="body" className="sr-only">
          Mesajınız
        </label>
        <textarea
          id="body"
          rows={2}
          maxLength={MESSAGE_MAX}
          placeholder="Mesajınızı yazın"
          value={text}
          onKeyDown={onKeyDown}
          onChange={(e) => {
            setText(e.target.value);
            if (Date.now() - lastTypingSent.current > 2000) {
              lastTypingSent.current = Date.now();
              sendTyping(id);
            }
          }}
        />
        <button type="submit" className="button" disabled={busy || !text.trim()}>
          Gönder
        </button>
      </form>
    </section>
  );
}
