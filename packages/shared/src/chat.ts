import { z } from "zod";
import type { ListingCard } from "./vehicle";

export const MESSAGE_MAX = 4000;
export const BIO_MAX = 1000;

export const messageSchema = z.object({
  body: z
    .string("Mesajınızı yazın.")
    .trim()
    .min(1, "Mesajınızı yazın.")
    .max(MESSAGE_MAX, `Mesaj en fazla ${MESSAGE_MAX} karakter olabilir.`),
});

export const ownerBioSchema = z.object({
  bio: z.string().trim().max(BIO_MAX, `Tanıtım en fazla ${BIO_MAX} karakter olabilir.`),
});

export interface OwnerProfile {
  id: string;
  name: string;
  bio: string;
  verified: boolean;
  memberSince: string;
  /** Son 90 gündeki ilk yanıt sürelerinin ortancası; veri yoksa null. */
  responseMinutes: number | null;
  ratingAverage: number | null;
  ratingCount: number;
  completedRentals: number;
  listings: ListingCard[];
}

export interface ChatMessage {
  id: string;
  body: string;
  mine: boolean;
  createdAt: string;
  readAt: string | null;
}

export interface ConversationInfo {
  id: string;
  listing: { id: string; title: string; coverUrl: string | null };
  other: { id: string; name: string; isOwner: boolean };
}

export interface ConversationSummary extends ConversationInfo {
  lastMessage: { body: string; mine: boolean; createdAt: string } | null;
  unread: number;
}

export interface ConversationThread extends ConversationInfo {
  messages: ChatMessage[];
  /** Daha eski mesaj var mı */
  hasMore: boolean;
}

/** Canlı bildirim. Mesaj metni taşımaz; istemci yetkili istekle okur. */
export interface ChatEvent {
  type: "message" | "read" | "typing";
  conversationId: string;
}

export function formatResponseTime(minutes: number | null) {
  if (minutes === null) return "Henüz veri yok";
  if (minutes < 60) return `Genellikle ${Math.max(1, Math.round(minutes))} dakika içinde`;
  if (minutes < 24 * 60) return `Genellikle ${Math.round(minutes / 60)} saat içinde`;
  return `Genellikle ${Math.round(minutes / (24 * 60))} gün içinde`;
}
