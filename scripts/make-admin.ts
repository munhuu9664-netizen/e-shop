/**
 * Grant or revoke the admin role (neon_auth.user.role). Admin checks read the role on every
 * request, so it takes effect on the next page load; no sign-out needed.
 *
 *   npm run admin -- --list               accounts (test @example.com ones hidden)
 *   npm run admin -- you@mail.mn          make admin
 *   npm run admin -- you@mail.mn --revoke back to a normal user
 */
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { createDb } from "../src/db/client";

config({ path: ".env.local", quiet: true });

async function main() {
  const args = process.argv.slice(2);
  const db = createDb(process.env.DATABASE_URL!);
  try {
    if (args.length === 0 || args.includes("--list")) {
      const r = await db.execute(sql`
        SELECT email, coalesce(role, 'user') AS role, to_char("createdAt", 'YYYY-MM-DD') AS created
        FROM neon_auth."user" WHERE email NOT LIKE '%@example.com' ORDER BY "createdAt"`);
      console.table(r.rows);
      if (args.length === 0) console.log("Usage: npm run admin -- <email> [--revoke]");
      return;
    }
    const email = args.find((a) => !a.startsWith("--"))!.trim().toLowerCase();
    const role = args.includes("--revoke") ? "user" : "admin";
    const r = await db.execute(sql`UPDATE neon_auth."user" SET role = ${role} WHERE lower(email) = ${email} RETURNING email, role`);
    if (r.rows.length === 0) {
      console.error(`No account with email ${email}. Sign up on the site first, then run this again.`);
      process.exitCode = 1;
      return;
    }
    console.log(`${email} → ${role}`);
  } finally {
    await db.$client.end();
  }
}

main();
