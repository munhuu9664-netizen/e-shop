import "server-only";
import { db } from "@/db";
import { VAT_ENABLED } from "@/lib/constants";
import { assertPaymentModeSafe, getEnv } from "@/lib/env";
import { createLiveClient } from "@/lib/verifymn/live";
import { createMockClient } from "@/lib/verifymn/mock";
import type { VerifyClient } from "@/lib/verifymn/types";
import type { Deps } from "./payments-core";

/**
 * Signs mock callbacks when no real secret is configured. Only ever accepted in mock
 * mode, which the env guard forbids in production.
 */
export const MOCK_CALLBACK_SECRET = "maison-mock-callback-secret-not-for-production";

let client: VerifyClient | undefined;

export function verifyMode(): "live" | "mock" {
  return getEnv("VERIFY_MN_MODE").VERIFY_MN_MODE;
}

function verifyClient(): VerifyClient {
  if (client) return client;
  assertPaymentModeSafe();
  if (verifyMode() === "live") {
    const { VERIFY_MN_API_KEY } = getEnv("VERIFY_MN_API_KEY");
    if (!VERIFY_MN_API_KEY) throw new Error("VERIFY_MN_API_KEY is required when VERIFY_MN_MODE=live");
    client = createLiveClient(VERIFY_MN_API_KEY);
  } else {
    client = createMockClient(db());
  }
  return client;
}

/** Owner alerts: email arrives with Resend in phase 9; until then a greppable log line. */
function alertOwner(message: string) {
  console.error(`[admin-alert] ${message}`);
}

export function paymentDeps(): Deps {
  return {
    db: db(),
    verify: verifyClient(),
    appUrl: process.env.NEXT_PUBLIC_APP_URL ?? null,
    vatEnabled: VAT_ENABLED,
    alert: alertOwner,
  };
}

/** Current + previous secret (rotation). Mock mode falls back to the fixed dev secret. */
export function callbackSecrets(): (string | undefined)[] {
  const e = getEnv("VERIFY_MN_CALLBACK_SECRET", "VERIFY_MN_CALLBACK_SECRET_PREVIOUS");
  const secrets = [e.VERIFY_MN_CALLBACK_SECRET, e.VERIFY_MN_CALLBACK_SECRET_PREVIOUS];
  if (verifyMode() === "mock" && !secrets.some(Boolean)) return [MOCK_CALLBACK_SECRET];
  return secrets;
}
