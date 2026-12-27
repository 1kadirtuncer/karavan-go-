"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { api } from "@/lib/api";

/** Tek tıkla API isteği; başarılıysa sayfayı tazeler, değilse nedeni yazar. */
export function Action({
  method = "POST",
  path,
  body,
  children,
  className = "button secondary small",
  confirm,
  goTo,
}: {
  method?: "POST" | "PUT" | "DELETE";
  path: string;
  body?: unknown;
  children: React.ReactNode;
  className?: string;
  confirm?: string;
  goTo?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [refreshing, startTransition] = useTransition();

  async function run() {
    if (confirm && !window.confirm(confirm)) return;
    setSending(true);
    setError("");
    const res = await api(method, path, body);
    setSending(false);
    if (!res.ok) return setError(res.error.message);
    startTransition(() => (goTo ? router.push(goTo) : router.refresh()));
  }

  return (
    <span className="action">
      <button type="button" className={className} disabled={sending || refreshing} onClick={run}>
        {children}
      </button>
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
