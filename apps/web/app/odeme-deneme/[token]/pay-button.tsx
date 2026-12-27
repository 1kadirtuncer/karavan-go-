"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";

export function PayButton({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        className="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const res = await api<{ bookingId: string }>("POST", `/payments/test/${token}`);
          if (res.ok) return router.push(`/kiralamalarim/${res.data.bookingId}`);
          setError(res.error.message);
          setBusy(false);
        }}
      >
        Ödemeyi başarılı say
      </button>
    </>
  );
}
