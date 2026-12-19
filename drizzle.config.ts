import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: ".env.local" });

const url = process.env.DATABASE_URL_UNPOOLED;

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
  casing: "snake_case",
  // Never touch neon_auth (owned by Neon Auth).
  schemaFilter: ["public"],
  strict: true,
  verbose: true,
  dbCredentials: { url: url ?? "" },
});
