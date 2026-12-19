import "server-only";
import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { db } from "@/db";
import { authUsers } from "@/db/auth-schema";
import { auth } from "./server";
import { safeNext } from "./safe-next";

export type SessionUser = { id: string; email: string; name: string };

/**
 * The signed-in user, or null. proxy.ts only redirects; every page, server action
 * and route handler must call this (or requireUser/requireAdmin) itself.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  // Mark the render as request-time before the auth library touches cookies(),
  // so prerendering stops here instead of inside the library.
  await connection();
  const { data } = await auth.getSession();
  const user = data?.user;
  if (!user) return null;
  return { id: user.id, email: user.email, name: user.name ?? "" };
});

/** Role is read from neon_auth.user on every check, so revoking admin takes effect immediately. */
export const isAdmin = cache(async (userId: string): Promise<boolean> => {
  const [row] = await db()
    .select({ role: authUsers.role })
    .from(authUsers)
    .where(eq(authUsers.id, userId))
    .limit(1);
  return row?.role === "admin";
});

export async function requireUser(nextPath: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/auth/sign-in?next=${encodeURIComponent(safeNext(nextPath))}`);
  return user;
}

/** Non-admins get a 404 so the admin area is not advertised. */
export async function requireAdmin(nextPath = "/admin"): Promise<SessionUser> {
  const user = await requireUser(nextPath);
  if (!(await isAdmin(user.id))) notFound();
  return user;
}
