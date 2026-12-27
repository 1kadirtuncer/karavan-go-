"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { subscribe } from "@/lib/chat-socket";

export function UnreadLink() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    const load = async () => {
      const res = await fetch("/api/v1/me/unread").catch(() => null);
      if (res?.ok) setCount(((await res.json()) as { count: number }).count);
    };
    void load();
    return subscribe((e) => {
      if (e.type !== "typing") void load();
    });
  }, []);

  return (
    <Link href="/mesajlar">
      Mesajlar {count > 0 && <span className="count" aria-label={`${count} okunmamış`}>{count}</span>}
    </Link>
  );
}
