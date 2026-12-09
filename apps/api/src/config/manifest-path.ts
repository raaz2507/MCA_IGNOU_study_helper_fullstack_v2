import fs from "node:fs";
import path from "node:path";
import { env } from "./env.js";

/** Resolves content.manifest.json whether the server starts from repo root or apps/api. */
export function resolveContentManifestPath(): string {
	const candidates = [
		env.contentManifestPath,
		path.resolve(process.cwd(), "data/content.manifest.json"),
		path.resolve(process.cwd(), "apps/api/data/content.manifest.json"),
		path.resolve(import.meta.dirname, "../../data/content.manifest.json"),
		path.resolve(import.meta.dirname, "../../../data/content.manifest.json")
	].filter(Boolean);

	for (const candidate of candidates) {
		if (fs.existsSync(candidate)) {
			return candidate;
		}
	}
	return candidates[0] ?? path.resolve(process.cwd(), "data/content.manifest.json");
}
