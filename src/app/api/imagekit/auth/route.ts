import { getUploadAuthParams } from "@imagekit/next/server";
import { db } from "@/db";
import { getSessionUser, isAdmin } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";
import { rateLimit } from "@/server/payments-core";

/**
 * One-time ImageKit upload credentials (docs: imagekit.io/docs/integration/nextjs).
 * Admins only; the private key never leaves the server; short expiry (docs max: 1 hour).
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user || !(await isAdmin(user.id))) return new Response("Not found", { status: 404 });
  if (!(await rateLimit(db(), `imagekit-auth:${user.id}`, 60, 60))) return new Response("Too many requests", { status: 429 });
  let env;
  try {
    env = getEnv("IMAGEKIT_PRIVATE_KEY", "NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY");
  } catch {
    return new Response("ImageKit not configured", { status: 503 });
  }
  const { token, expire, signature } = getUploadAuthParams({
    privateKey: env.IMAGEKIT_PRIVATE_KEY,
    publicKey: env.NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY,
    expire: Math.floor(Date.now() / 1000) + 10 * 60,
  });
  return Response.json({ token, expire, signature, publicKey: env.NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY }, { headers: { "cache-control": "no-store" } });
}
