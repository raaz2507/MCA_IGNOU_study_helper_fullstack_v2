import fs from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { env } from "./env.js";
import * as schema from "../infrastructure/database/schema.js";

function ensureLocalDbDirectory(url: string) {
	if (!url.startsWith("file:")) return;
	const filePath = url.slice("file:".length);
	const resolvedDir = path.dirname(path.resolve(filePath));
	fs.mkdirSync(resolvedDir, { recursive: true });
}

ensureLocalDbDirectory(env.databaseUrl);

export const libsqlClient = createClient({
	url: env.databaseUrl,
	authToken: env.databaseAuthToken
});

export const db = drizzle(libsqlClient, { schema });
export type AppDatabase = typeof db;
