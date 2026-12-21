import "server-only";
import { after } from "next/server";
import { db } from "@/db";
import { siteUrl } from "@/lib/site-url";
import { EmailSendError, enqueueAlert, flushOutbox, type EmailDeps, type EmailTransport } from "./email-core";

const RESEND_URL = "https://api.resend.com/emails";

/** Resend REST API (POST /emails) with an Idempotency-Key. Never logs the key or bodies. */
function resendTransport(apiKey: string, from: string): EmailTransport {
  return {
    async send(m) {
      let res: Response;
      try {
        res = await fetch(RESEND_URL, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": m.idempotencyKey },
          body: JSON.stringify({ from, to: [m.to], subject: m.subject, html: m.html, text: m.text }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch (e) {
        throw new EmailSendError(`network: ${e instanceof Error ? e.name : "error"}`, "retry");
      }
      if (res.ok) {
        const body = (await res.json().catch(() => ({}))) as { id?: string };
        return { id: body.id ?? null };
      }
      const detail = (await res.text().catch(() => "")).slice(0, 200);
      if (res.status === 409) {
        // concurrent_idempotent_requests → retry; invalid_idempotent_request → already sent with this key.
        throw new EmailSendError(`resend 409: ${detail}`, /concurrent/i.test(detail) ? "retry" : "duplicate");
      }
      throw new EmailSendError(`resend ${res.status}: ${detail}`, res.status === 429 || res.status >= 500 ? "retry" : "permanent");
    },
  };
}

/**
 * Read straight from process.env (not getEnv): email is optional in local development,
 * while instrumentation.ts requires all three on preview/production deployments.
 */
export function emailDeps(): EmailDeps {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  return {
    db: db(),
    transport: key && from ? resendTransport(key, from) : null,
    adminEmail: process.env.ADMIN_ALERT_EMAIL || null,
    siteUrl: siteUrl(),
  };
}

async function flushNow() {
  try {
    const s = await flushOutbox(emailDeps());
    if (s.failed || s.retry) console.warn(`[email] flush: ${JSON.stringify(s)}`);
  } catch (e) {
    console.error("[email] flush failed (cron retries)", e);
  }
}

/** Runs `task` after the response when inside a request; otherwise right away (scripts, tests). */
function later(task: () => Promise<void>) {
  try {
    after(task);
  } catch {
    void task();
  }
}

/** Send queued emails after the response; the reconcile cron retries anything left. */
export function scheduleEmailFlush() {
  later(flushNow);
}

/** Owner alert: a greppable log line now, an email to ADMIN_ALERT_EMAIL after the response. */
export function alertOwner(message: string) {
  console.error(`[admin-alert] ${message}`);
  later(async () => {
    try {
      await enqueueAlert(db(), message);
    } catch (e) {
      console.error("[email] could not queue alert", e);
      return;
    }
    await flushNow();
  });
}
