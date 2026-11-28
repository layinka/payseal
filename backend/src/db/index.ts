import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../config.js";
import * as schema from "./schema.js";

export const sqlClient = postgres(env.databaseUrl, {
  max: 10,
  idle_timeout: 20,
});

export const db = drizzle(sqlClient, { schema });
