import "server-only";
import { z } from "zod";

/**
 * Server environment, validated with zod (prompt §12).
 * Parsed lazily on first use so `next build` works before secrets exist;
 * `instrumentation.ts` validates eagerly when the production server starts.
 * Never log values from here.
 */
const url = z.url();
const secret = z.string().min(1);

const baseSchema = z.object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    VERCEL_ENV: z.enum(["development", "preview", "production"]).optional(),

    NEXT_PUBLIC_APP_URL: url,

    DATABASE_URL: url,
    DATABASE_URL_UNPOOLED: url,

    NEON_AUTH_BASE_URL: url,
    NEON_AUTH_COOKIE_SECRET: z.string().min(32),

    NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT: url,
    NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY: secret,
    IMAGEKIT_PRIVATE_KEY: secret,

    VERIFY_MN_MODE: z.enum(["live", "mock"]).default("mock"),
    VERIFY_MN_API_KEY: z.string().startsWith("vrf_").optional(),
    VERIFY_MN_CALLBACK_SECRET: secret.optional(),
    VERIFY_MN_CALLBACK_SECRET_PREVIOUS: secret.optional(),

    CRON_SECRET: z.string().min(16),

    OPENAI_API_KEY: secret,

    NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY: secret,
    FINGERPRINT_SECRET_API_KEY: secret,
    NEXT_PUBLIC_FINGERPRINT_REGION: z.enum(["us", "eu", "ap"]),
    FINGERPRINT_RULESET_ID: secret.optional(),

    RESEND_API_KEY: secret,
    EMAIL_FROM: secret,
    ADMIN_ALERT_EMAIL: z.email(),
});

const serverSchema = baseSchema.superRefine((env, ctx) => {
    if (env.VERIFY_MN_MODE === "live") {
      if (!env.VERIFY_MN_API_KEY)
        ctx.addIssue({ code: "custom", path: ["VERIFY_MN_API_KEY"], message: "required when VERIFY_MN_MODE=live" });
      if (!env.VERIFY_MN_CALLBACK_SECRET)
        ctx.addIssue({ code: "custom", path: ["VERIFY_MN_CALLBACK_SECRET"], message: "required when VERIFY_MN_MODE=live" });
    }
  });

export type ServerEnv = z.infer<typeof serverSchema>;

/** Mock payments must never run in production (R2). Cheap check, no full parse. */
export function assertPaymentModeSafe(source: NodeJS.ProcessEnv = process.env): void {
  const isProd = source.VERCEL_ENV === "production";
  const mode = source.VERIFY_MN_MODE || "mock";
  if (isProd && mode !== "live") {
    throw new Error("VERIFY_MN_MODE must be 'live' in production (mock payments are forbidden).");
  }
}

/** `KEY=` in .env files arrives as "": treat it as unset so optional keys stay optional. */
function withoutEmpty(source: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(Object.entries(source).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""));
}

function formatIssues(error: z.ZodError): string {
  // Only variable names and messages — never values.
  return error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
}

let cached: ServerEnv | undefined;

/** Full validation: every variable. Used at deployed-server start (instrumentation.ts). */
export function getServerEnv(): ServerEnv {
  if (cached) return cached;
  assertPaymentModeSafe();
  const parsed = serverSchema.safeParse(withoutEmpty(process.env));
  if (!parsed.success) throw new Error(`Invalid server environment:\n${formatIssues(parsed.error)}`);
  cached = parsed.data;
  return cached;
}

type Key = keyof z.infer<typeof baseSchema>;
const partialCache = new Map<string, unknown>();

/**
 * Validates only the variables a module needs, so local development works
 * before every third-party service is configured.
 */
export function getEnv<K extends Key>(...keys: K[]): Pick<z.infer<typeof baseSchema>, K> {
  const cacheKey = keys.slice().sort().join(",");
  const hit = partialCache.get(cacheKey);
  if (hit) return hit as Pick<z.infer<typeof baseSchema>, K>;
  const mask = Object.fromEntries(keys.map((k) => [k, true]));
  const parsed = baseSchema.pick(mask as never).safeParse(withoutEmpty(process.env));
  if (!parsed.success) throw new Error(`Invalid server environment:\n${formatIssues(parsed.error)}`);
  partialCache.set(cacheKey, parsed.data);
  return parsed.data as unknown as Pick<z.infer<typeof baseSchema>, K>;
}
