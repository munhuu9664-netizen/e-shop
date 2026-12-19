import { createNeonAuth } from "@neon/auth/next/server";

// Used by proxy.ts, the /api/auth route handler and server code. Holds secrets: never import from client code.
export const auth = createNeonAuth({
  baseUrl: process.env.NEON_AUTH_BASE_URL!,
  cookies: {
    secret: process.env.NEON_AUTH_COOKIE_SECRET!,
  },
});
