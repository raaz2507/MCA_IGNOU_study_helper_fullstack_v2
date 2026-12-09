import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });
dotenv.config();

export const env = {
	nodeEnv: process.env.NODE_ENV || "development",
	port: Number(process.env.PORT || 3000),
	siteUrl: process.env.SITE_URL || "http://localhost:3000",
	corsOrigin: process.env.CORS_ORIGIN || "http://localhost:5173",
	databaseUrl: process.env.DATABASE_URL || "file:./data/gyanpath-v2.db",
	databaseAuthToken: process.env.DATABASE_AUTH_TOKEN || undefined,
	jwtAccessSecret: process.env.JWT_ACCESS_SECRET || "dev-access-secret-change-in-prod",
	jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || "dev-refresh-secret-change-in-prod",
	accessTokenTtl: process.env.ACCESS_TOKEN_TTL || "15m",
	refreshTokenTtl: process.env.REFRESH_TOKEN_TTL || "30d",
	githubOwner: process.env.GITHUB_CONTENT_OWNER || "",
	githubRepo: process.env.GITHUB_CONTENT_REPO || "",
	githubBranch: process.env.GITHUB_CONTENT_BRANCH || "main",
	githubToken: process.env.GITHUB_TOKEN || "",
	pdfResourceBaseUrl: (process.env.PDF_RESOURCE_BASE_URL || "").replace(/\/+$/, ""),
	contentManifestPath: process.env.CONTENT_MANIFEST_PATH || "",
	geminiApiKey: process.env.GEMINI_API_KEY || "",
	geminiModel: process.env.GEMINI_MODEL || "gemini-2.5-flash",
	geminiRpmLimit: Number(process.env.GEMINI_RPM_LIMIT || 10)
} as const;
