import type { ChatEvent } from "@karavan/shared";
import type { WebSocket } from "ws";

/** Açık bağlantılar. Bellektedir; API tek süreç çalıştığı sürece yeterli. */
export function createHub() {
  const sockets = new Map<string, Set<WebSocket>>();
  return {
    add(userId: string, socket: WebSocket) {
      const set = sockets.get(userId) ?? new Set();
      sockets.set(userId, set.add(socket));
      // Kullanıcı başına en fazla 10 açık sekme; en eskisi kapatılır.
      if (set.size > 10) set.values().next().value!.close();
      socket.on("close", () => {
        set.delete(socket);
        if (!set.size) sockets.delete(userId);
      });
    },
    send(userId: string, event: ChatEvent) {
      for (const socket of sockets.get(userId) ?? []) socket.send(JSON.stringify(event));
    },
  };
}
