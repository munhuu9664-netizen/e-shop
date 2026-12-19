import { handleQpayCallback, SIGNATURE_HEADER } from "@/server/payments-core";
import { callbackSecrets, paymentDeps } from "@/server/payments";

/**
 * Verify.MN QPay callback (GET). Docs: verify the HMAC over the raw path+query, confirm with
 * GET /qpay/invoices/{id} (status PAID and amount = order amount), answer 2xx within 3 s.
 * 401 on a bad/stale signature, 503 when we could not confirm (Verify retries 1, 5, 30 min, 2 h).
 */
export async function GET(req: Request) {
  const r = await handleQpayCallback(paymentDeps(), {
    url: req.url,
    signature: req.headers.get(SIGNATURE_HEADER),
    secrets: callbackSecrets(),
  });
  return new Response(r.body, { status: r.status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}
