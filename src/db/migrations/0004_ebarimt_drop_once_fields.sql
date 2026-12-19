ALTER TYPE "public"."ebarimt_status" ADD VALUE 'return_pending';--> statement-breakpoint
CREATE TABLE "mock_ebarimt_receipts" (
	"idempotency_key" text PRIMARY KEY NOT NULL,
	"request_body" text NOT NULL,
	"ddtd" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"vat" numeric(14, 2) NOT NULL,
	"business" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'ISSUED' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mock_ebarimt_receipts_ddtd_unique" UNIQUE("ddtd")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ebarimt_receipts_one_live_uq" ON "ebarimt_receipts" USING btree ("order_id") WHERE "ebarimt_receipts"."status" IN ('pending', 'issued');--> statement-breakpoint
ALTER TABLE "ebarimt_receipts" DROP COLUMN "vat_mnt";--> statement-breakpoint
ALTER TABLE "ebarimt_receipts" DROP COLUMN "lottery";--> statement-breakpoint
ALTER TABLE "ebarimt_receipts" DROP COLUMN "qr_data";