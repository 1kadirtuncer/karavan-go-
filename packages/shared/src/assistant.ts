import { z } from "zod";
import type { ListingCard } from "./vehicle";

export const MAX_ASSISTANT_TEXT = 2000;
/** Bir sohbette en fazla bu kadar soru sorulur; sonrası için yeni sohbet açılır. */
export const MAX_ASSISTANT_TURNS = 30;
export const VISITOR_DAILY_MESSAGES = 10;
export const MEMBER_DAILY_MESSAGES = 50;

export const assistantMessageSchema = z.object({
  threadId: z.uuid().optional(),
  text: z
    .string({ error: "Sorunuzu yazın." })
    .trim()
    .min(1, "Sorunuzu yazın.")
    .max(MAX_ASSISTANT_TEXT, `En fazla ${MAX_ASSISTANT_TEXT} karakter yazın.`),
});

export interface AssistantCards {
  from: string | null;
  to: string | null;
  items: ListingCard[];
}

export interface AssistantMessage {
  role: "user" | "assistant";
  text: string;
  cards: AssistantCards | null;
}

export interface AssistantState {
  available: boolean;
  threadId: string | null;
  messages: AssistantMessage[];
}

/** Yanıt akışındaki olaylar (SSE). */
export type AssistantEvent =
  | { type: "text"; text: string }
  | { type: "status"; text: string }
  | { type: "cards"; cards: AssistantCards }
  | { type: "done"; threadId: string }
  | { type: "error"; message: string };
