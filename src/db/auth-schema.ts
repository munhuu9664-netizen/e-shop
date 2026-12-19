/**
 * neon_auth.user — owned and migrated by Neon Auth. Read-only mapping for queries.
 * Deliberately NOT part of drizzle.config.ts `schema`, so drizzle-kit never creates or alters it.
 * Column list is verified against the real table in phase 2.
 */
import { pgSchema, text, uuid } from "drizzle-orm/pg-core";

export const neonAuth = pgSchema("neon_auth");

export const authUsers = neonAuth.table("user", {
  id: uuid().primaryKey(),
  name: text(),
  email: text(),
  role: text(),
});
