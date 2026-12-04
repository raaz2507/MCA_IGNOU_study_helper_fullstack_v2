import { integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { subjects } from "./academic.js";
import { users } from "./users.js";

export const questions = sqliteTable("Question", {
	id: text("id").primaryKey(),
	subjectId: text("subjectId").notNull().references(() => subjects.id, { onDelete: "cascade" }),
	canonicalKey: text("canonicalKey").notNull().unique(),
	title: text("title").notNull(),
	questionMd: text("questionMd").notNull(),
	category: text("category"),
	difficulty: text("difficulty"),
	marks: integer("marks"),
	media: text("media", { mode: "json" }),
	status: text("status").notNull().default("PUBLISHED"),
	createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
	updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString())
});

export const questionAppearances = sqliteTable("QuestionAppearance", {
	id: text("id").primaryKey(),
	questionId: text("questionId").notNull().references(() => questions.id, { onDelete: "cascade" }),
	session: text("session").notNull(),
	paperCode: text("paperCode"),
	marks: integer("marks")
}, (table) => [
	uniqueIndex("question_session_idx").on(table.questionId, table.session)
]);

export const answers = sqliteTable("Answer", {
	id: text("id").primaryKey(),
	questionId: text("questionId").notNull().references(() => questions.id, { onDelete: "cascade" }),
	language: text("language").notNull(),
	mode: text("mode").notNull(),
	content: text("content").notNull()
}, (table) => [
	uniqueIndex("answer_lang_mode_idx").on(table.questionId, table.language, table.mode)
]);

export const tags = sqliteTable("Tag", {
	id: text("id").primaryKey(),
	slug: text("slug").notNull().unique(),
	label: text("label").notNull()
});

export const questionTags = sqliteTable("QuestionTag", {
	questionId: text("questionId").notNull().references(() => questions.id, { onDelete: "cascade" }),
	tagId: text("tagId").notNull().references(() => tags.id, { onDelete: "cascade" })
}, (table) => [
	primaryKey({ columns: [table.questionId, table.tagId] })
]);

export const progress = sqliteTable("Progress", {
	userId: text("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
	questionId: text("questionId").notNull().references(() => questions.id, { onDelete: "cascade" }),
	completed: integer("completed", { mode: "boolean" }).notNull().default(false),
	revision: integer("revision", { mode: "boolean" }).notNull().default(false),
	bookmarked: integer("bookmarked", { mode: "boolean" }).notNull().default(false),
	updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString())
}, (table) => [
	primaryKey({ columns: [table.userId, table.questionId] })
]);

export const conceptProgress = sqliteTable("ConceptProgress", {
	userId: text("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
	subjectCode: text("subjectCode").notNull().references(() => subjects.code, { onDelete: "cascade" }),
	conceptId: text("conceptId").notNull(),
	revised: integer("revised", { mode: "boolean" }).notNull().default(false),
	bookmarked: integer("bookmarked", { mode: "boolean" }).notNull().default(false),
	updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString())
}, (table) => [
	primaryKey({ columns: [table.userId, table.subjectCode, table.conceptId] })
]);
