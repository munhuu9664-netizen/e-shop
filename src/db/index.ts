import "server-only";
import { getEnv } from "@/lib/env";
import { createDb, type Db } from "./client";

let instance: Db | undefined;

/** Lazily created so `next build` does not need DATABASE_URL. */
export function db(): Db {
  instance ??= createDb(getEnv("DATABASE_URL").DATABASE_URL);
  return instance;
}

export * as schema from "./schema";
