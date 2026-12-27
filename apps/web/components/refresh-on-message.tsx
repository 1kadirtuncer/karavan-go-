"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { subscribe } from "@/lib/chat-socket";

export function RefreshOnMessage() {
  const router = useRouter();
  useEffect(
    () =>
      subscribe((e) => {
        if (e.type !== "typing") router.refresh();
      }),
    [router],
  );
  return null;
}
