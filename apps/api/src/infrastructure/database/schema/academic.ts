import { integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { users } from "./users.js";

export const programs = sqliteTable("Program", {
	id: text("id").primaryKey(),
	code: text("code").notNull().unique(),
	title: text("title").notNull(),
	totalSemesters: integer("totalSemesters").notNull().default(4),
	folderName: text("folderName").notNull(),
	visibility: text("visibility").notNull().default("ACTIVE"),
	active: integer("active", { mode: "boolean" }).notNull().default(true),
	createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
	updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString())
});

export const semesters = sqliteTable("Semester", {
	id: text("id").primaryKey(),
	programId: text("programId").notNull().references(() => programs.id, { onDelete: "cascade" }),
	number: integer("number").notNull(),
	title: text("title").notNull(),
	active: integer("active", { mode: "boolean" }).notNull().default(true),
	status: text("status").notNull().default("PUBLISHED"),
	createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
	updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString())
});

export const subjects = sqliteTable("Subject", {
	id: text("id").primaryKey(),
	programId: text("programId").notNull().references(() => programs.id, { onDelete: "cascade" }),
	code: text("code").notNull().unique(),
	title: text("title").notNull(),
	semester: integer("semester").notNull(),
	type: text("type").notNull().default("THEORY"),
	folderPath: text("folderPath").notNull().unique(),
	questionBankEnabled: integer("questionBankEnabled", { mode: "boolean" }).notNull().default(false),
	status: text("status").notNull().default("PUBLISHED"),
	createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
	updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString())
});

export const studyMaterials = sqliteTable("StudyMaterial", {
	id: text("id").primaryKey(),
	subjectId: text("subjectId").notNull().references(() => subjects.id, { onDelete: "cascade" }),
	groupName: text("groupName").notNull(),
	title: text("title").notNull(),
	status: text("status").notNull().default("PUBLISHED"),
	createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
	updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString())
});

export const materialVariants = sqliteTable("MaterialVariant", {
	id: text("id").primaryKey(),
	materialId: text("materialId").notNull().references(() => studyMaterials.id, { onDelete: "cascade" }),
	language: text("language").notNull(),
	filePath: text("filePath").notNull(),
	checksum: text("checksum"),
	storageProvider: text("storageProvider").notNull().default("github")
}, (table) => [
	uniqueIndex("material_lang_idx").on(table.materialId, table.language)
]);

export const papers = sqliteTable("Paper", {
	id: text("id").primaryKey(),
	subjectId: text("subjectId").notNull().references(() => subjects.id, { onDelete: "cascade" }),
	title: text("title").notNull(),
	session: text("session").notNull(),
	previewPath: text("previewPath"),
	pageCount: integer("pageCount"),
	fileSize: integer("fileSize"),
	status: text("status").notNull().default("PUBLISHED"),
	createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
	updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString())
});

export const paperVariants = sqliteTable("PaperVariant", {
	id: text("id").primaryKey(),
	paperId: text("paperId").notNull().references(() => papers.id, { onDelete: "cascade" }),
	language: text("language").notNull(),
	filePath: text("filePath").notNull(),
	checksum: text("checksum"),
	storageProvider: text("storageProvider").notNull().default("github")
}, (table) => [
	uniqueIndex("paper_lang_idx").on(table.paperId, table.language)
]);

export const lectures = sqliteTable("Lecture", {
	id: text("id").primaryKey(),
	subjectId: text("subjectId").notNull().references(() => subjects.id, { onDelete: "cascade" }),
	title: text("title").notNull(),
	unit: text("unit"),
	description: text("description"),
	url: text("url").notNull(),
	teacher: text("teacher"),
	language: text("language").notNull().default("hi"),
	sortOrder: integer("sortOrder").notNull().default(0),
	active: integer("active", { mode: "boolean" }).notNull().default(true),
	createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
	updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString())
});

export const lectureRatings = sqliteTable(
	"LectureRating",
	{
		userId: text("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
		lectureId: text("lectureId").notNull().references(() => lectures.id, { onDelete: "cascade" }),
		rating: integer("rating").notNull(),
		updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString())
	},
	(table) => [primaryKey({ columns: [table.userId, table.lectureId] })]
);
