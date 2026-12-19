CREATE TABLE "mock_qpay_invoices" (
	"invoice_id" text PRIMARY KEY NOT NULL,
	"idempotency_key" text NOT NULL,
	"request_body" text NOT NULL,
	"amount_mnt" integer NOT NULL,
	"description" text NOT NULL,
	"callback_url" text,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"paid_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mock_qpay_invoices_idempotencyKey_unique" UNIQUE("idempotency_key")
);
