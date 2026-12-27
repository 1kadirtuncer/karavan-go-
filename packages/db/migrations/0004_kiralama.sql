ALTER TABLE "bookings" ADD COLUMN "refund_due" integer;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "checkout_token" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "checkout_url" text;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_checkout_token_unique" UNIQUE("checkout_token");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_refund_due" CHECK ("bookings"."refund_due" between 0 and "bookings"."rent_amount");