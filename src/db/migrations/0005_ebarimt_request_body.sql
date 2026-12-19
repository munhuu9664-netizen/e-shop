ALTER TABLE "ebarimt_receipts" ADD COLUMN "request_body" text NOT NULL;--> statement-breakpoint
ALTER TABLE "ebarimt_receipts" ADD COLUMN "vat" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "ebarimt_receipts" ADD COLUMN "business" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "ebarimt_receipts" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;