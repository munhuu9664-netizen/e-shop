// No "server-only" here so CLI scripts (seed, tests) can import it.
// App code must import `@/db` (src/db/index.ts), which is server-only.
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

/** WebSocket Pool (needed for interactive transactions). Node >= 22 has a global WebSocket. */
export function createDb(connectionString: string) {
  const pool = new Pool({ connectionString });
  return drizzle({ client: pool, schema, casing: "snake_case" });
}

export type Db = ReturnType<typeof createDb>;
export { schema };
