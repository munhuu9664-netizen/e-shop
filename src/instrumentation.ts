export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { assertPaymentModeSafe, getServerEnv } = await import("@/lib/env");
  // Always refuse mock payments in production.
  assertPaymentModeSafe();
  // Fail fast on a deployed server with missing/invalid configuration.
  if (process.env.VERCEL_ENV === "production" || process.env.VERCEL_ENV === "preview") {
    getServerEnv();
  }
}
