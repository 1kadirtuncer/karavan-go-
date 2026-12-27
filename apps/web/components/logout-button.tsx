"use client";

import { api } from "@/lib/api";

export function LogoutButton() {
  async function logout() {
    const res = await api("POST", "/auth/logout");
    if (res.ok) window.location.assign("/");
  }
  return (
    <button type="button" className="link" onClick={logout}>
      Çıkış
    </button>
  );
}
