import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { programs } from "./academic.js";

export const users = sqliteTable("User", {
	id: text("id").primaryKey(),
	email: text("email").unique(),
	username: text("username").notNull().unique(),
	passwordHash: text("passwordHash").notNull(),
	displayName: text("displayName").notNull(),
	role: text("role").notNull().default("USER"),
	status: text("status").notNull().default("PENDING"),
	preferredLanguage: text("preferredLanguage").notNull().default("en"),
	selectedProgramId: text("selectedProgramId").references(() => programs.id, { onDelete: "set null" }),
	emailVerifiedAt: text("emailVerifiedAt"),
	emailVerificationRequired: integer("emailVerificationRequired", { mode: "boolean" }).notNull().default(false),
	emailVerificationTokenHash: text("emailVerificationTokenHash").unique(),
	emailVerificationExpiresAt: text("emailVerificationExpiresAt"),
	createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
	updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString())
});

export const sessions = sqliteTable("Session", {
	id: text("id").primaryKey(),
	tokenHash: text("tokenHash").notNull().unique(),
	userId: text("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
	expiresAt: text("expiresAt").notNull(),
	createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString())
});

export const auditLogs = sqliteTable("AuditLog", {
	id: text("id").primaryKey(),
	actorId: text("actorId").references(() => users.id, { onDelete: "set null" }),
	action: text("action").notNull(),
	entityType: text("entityType").notNull(),
	entityId: text("entityId"),
	details: text("details", { mode: "json" }),
	createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString())
});
