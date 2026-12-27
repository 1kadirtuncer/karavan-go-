import type { ChatEvent } from "@karavan/shared";

type Listener = (event: ChatEvent | { type: "open" }) => void;

const listeners = new Set<Listener>();
let socket: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;
let delay = 1000;

function connect() {
  socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/v1/ws`);
  socket.onopen = () => {
    delay = 1000;
    // Bağlantı kopukken kaçan mesajlar için dinleyiciler yeniden okur.
    for (const l of listeners) l({ type: "open" });
  };
  socket.onmessage = (e) => {
    const event = JSON.parse(e.data) as ChatEvent;
    for (const l of listeners) l(event);
  };
  socket.onclose = () => {
    socket = null;
    if (!listeners.size) return;
    retry = setTimeout(connect, delay);
    delay = Math.min(delay * 2, 30_000);
  };
}

/** Sekme başına tek bağlantı; son dinleyici ayrılınca kapanır. */
export function subscribe(listener: Listener) {
  listeners.add(listener);
  if (!socket) {
    clearTimeout(retry);
    connect();
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      clearTimeout(retry);
      socket?.close();
    }
  };
}

export function sendTyping(conversationId: string) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "typing", conversationId }));
}
