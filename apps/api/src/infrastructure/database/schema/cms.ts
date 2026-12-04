import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { users } from "./users.js";

export const banners = sqliteTable("Banner", {
	id: text("id").primaryKey(),
	title: text("title").notNull(),
	description: text("description").notNull(),
	category: text("category").notNull(),
	image: text("image"),
	detailContent: text("detailContent"),
	detailImage: text("detailImage"),
	buttonText: text("buttonText"),
	buttonUrl: text("buttonUrl"),
	startDate: text("startDate"),
	endDate: text("endDate"),
	priority: integer("priority").notNull().default(0),
	active: integer("active", { mode: "boolean" }).notNull().default(true),
	createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
	updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString())
});

export const contributors = sqliteTable("Contributor", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
	info: text("info"),
	avatar: text("avatar"),
	profileUrl: text("profileUrl"),
	contributions: text("contributions", { mode: "json" }),
	sortOrder: integer("sortOrder").notNull().default(0),
	active: integer("active", { mode: "boolean" }).notNull().default(true),
	createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
	updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString())
});

export const appSettings = sqliteTable("AppSetting", {
	key: text("key").primaryKey(),
	value: text("value", { mode: "json" }).notNull(),
	updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString())
});

export const analyticsVisits = sqliteTable("AnalyticsVisit", {
	id: text("id").primaryKey(),
	userId: text("userId").references(() => users.id, { onDelete: "set null" }),
	visitorHash: text("visitorHash").notNull(),
	sessionId: text("sessionId").notNull(),
	pagePath: text("pagePath").notNull(),
	referrerSource: text("referrerSource").notNull(),
	deviceType: text("deviceType").notNull(),
	browser: text("browser").notNull(),
	loggedIn: integer("loggedIn", { mode: "boolean" }).notNull().default(false),
	createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString())
});

export const feedback = sqliteTable("Feedback", {
	id: text("id").primaryKey(),
	userId: text("userId").references(() => users.id, { onDelete: "set null" }),
	mood: text("mood").notNull(),
	message: text("message").notNull(),
	pagePath: text("pagePath").notNull(),
	createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString())
});
