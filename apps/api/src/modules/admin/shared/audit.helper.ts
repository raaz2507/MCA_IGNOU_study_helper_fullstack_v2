import crypto from "node:crypto";
import { db } from "../../../config/db.js";
import { auditLogs } from "../../../infrastructure/database/schema.js";

export async function recordAuditLog(
	actorId: string | null | undefined,
	action: string,
	entityType: string,
	entityId?: string,
	details?: Record<string, unknown>
) {
	await db.insert(auditLogs).values({
		id: crypto.randomUUID(),
		actorId: actorId ?? null,
		action,
		entityType,
		entityId: entityId ?? null,
		details: details ?? null
	});
}
