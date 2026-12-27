import { z } from "zod";

export const COMMENT_MIN = 10;
export const COMMENT_MAX = 2000;
export const REPLY_MAX = 1000;
export const REVIEWS_PER_PAGE = 10;

export const reviewSchema = z.object({
  rating: z.coerce.number("Puan seçin.").int("Puan seçin.").min(1, "Puan seçin.").max(5, "Puan seçin."),
  comment: z
    .string({ error: "Yorumunuzu yazın." })
    .trim()
    .min(COMMENT_MIN, `En az ${COMMENT_MIN} karakter yazın.`)
    .max(COMMENT_MAX, `Yorum en fazla ${COMMENT_MAX} karakter olabilir.`),
});

export const replySchema = z.object({
  reply: z
    .string({ error: "Yanıtınızı yazın." })
    .trim()
    .min(2, "Yanıtınızı yazın.")
    .max(REPLY_MAX, `Yanıt en fazla ${REPLY_MAX} karakter olabilir.`),
});

export interface Review {
  id: string;
  rating: number;
  comment: string;
  author: string;
  createdAt: string;
  reply: string | null;
}

export interface ReviewPage {
  items: Review[];
  hasMore: boolean;
}

export const stars = (rating: number) => "★".repeat(rating) + "☆".repeat(5 - rating);
