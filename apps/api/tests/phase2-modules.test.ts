import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import request from "supertest";

process.env.DATABASE_URL = "file:./data/test-phase2.db";
process.env.JWT_ACCESS_SECRET = "test-access-secret";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret";
process.env.PDF_RESOURCE_BASE_URL = "https://raw.githubusercontent.com/example/repo/main/pdfs";

const { createApp } = await import("../src/app.js");
const { initializeDatabase } = await import("../src/infrastructure/database/bootstrap.js");
const { db } = await import("../src/config/db.js");
const {
	answers,
	programs,
	questionAppearances,
	questions,
	questionTags,
	subjects,
	tags
} = await import("../src/infrastructure/database/schema.js");

const app = createApp();
let seededSubjectId = "";
let seededQuestionId = "";

before(async () => {
	await initializeDatabase();
	const ts = Date.now();
	const progId = `prog2-${ts}`;
	seededSubjectId = `subj2-${ts}`;
	seededQuestionId = `q2-${ts}`;
	const tagId = `tag2-${ts}`;

	await db.insert(programs).values({
		id: progId,
		code: `MCA2-${ts}`,
		title: "MCA V2",
		folderName: "MCA_new",
		active: true
	});
	await db.insert(subjects).values({
		id: seededSubjectId,
		programId: progId,
		code: `MCS211-${ts}`,
		title: "Design and Analysis of Algorithms",
		semester: 1,
		type: "THEORY",
		folderPath: `MCA_new/Sem1/MCS211-${ts}`,
		questionBankEnabled: true,
		status: "PUBLISHED"
	});
	await db.insert(questions).values({
		id: seededQuestionId,
		subjectId: seededSubjectId,
		canonicalKey: `dijkstra-${ts}`,
		title: "Explain Dijkstra's Shortest Path Algorithm",
		questionMd: "Write and explain Dijkstra's algorithm with time complexity.",
		difficulty: "medium",
		marks: 10,
		status: "PUBLISHED"
	});
	await db.insert(questionAppearances).values([
		{ id: `app1-${ts}`, questionId: seededQuestionId, session: "Dec 2023", marks: 10 },
		{ id: `app2-${ts}`, questionId: seededQuestionId, session: "June 2024", marks: 10 }
	]);
	await db.insert(tags).values({ id: tagId, slug: `greedy-${ts}`, label: "Greedy" });
	await db.insert(questionTags).values({ questionId: seededQuestionId, tagId });
	await db.insert(answers).values([
		{ id: `ans-en-${ts}`, questionId: seededQuestionId, language: "en", mode: "exam", content: "English Exam Answer" },
		{ id: `ans-hi-${ts}`, questionId: seededQuestionId, language: "hinglish", mode: "simple", content: "Hinglish Simple Answer" }
	]);
});

describe("Phase 2: Catalog, Canonical Q-Bank, Sync, PDF & Progress", () => {
	it("groups repeated questions with repeatCount and appearedIn", async () => {
		const res = await request(app).get(`/api/questions?subjectId=${seededSubjectId}&minRepeats=2`);
		assert.equal(res.status, 200);
		assert.equal(res.body.questions.length, 1);
		assert.equal(res.body.questions[0].repeatCount, 2);
		assert.equal(res.body.questions[0].appearedIn.length, 2);
		assert.equal(res.body.questions[0].answers.length, 2);
	});

	it("returns Android sync manifest and bundle", async () => {
		const manifestRes = await request(app).get("/api/sync/manifest");
		assert.equal(manifestRes.status, 200);
		assert.ok(manifestRes.body.version);
		assert.ok(manifestRes.body.counts.questions >= 1);

		const bundleRes = await request(app).get("/api/sync/bundle");
		assert.equal(bundleRes.status, 200);
		assert.equal(bundleRes.body.version, manifestRes.body.version);
		assert.ok(bundleRes.body.questionBank[seededSubjectId]);
	});

	it("blocks disallowed PDF origins on /api/pdf/stream", async () => {
		const res = await request(app).get("/api/pdf/stream?src=https://evil.example.com/file.pdf");
		assert.equal(res.status, 403);
	});

	it("saves progress, analytics visit, and feedback", async () => {
		const username = `p2user_${Date.now()}`;
		await request(app).post("/api/auth/register").send({
			username,
			displayName: "Phase2 User",
			password: "Password123!"
		});
		const loginRes = await request(app).post("/api/auth/login").send({
			identifier: username,
			password: "Password123!"
		});
		const token = loginRes.body.accessToken;

		const progRes = await request(app)
			.put("/api/progress")
			.set("Authorization", `Bearer ${token}`)
			.send({ questionId: seededQuestionId, completed: true, bookmarked: true });
		assert.equal(progRes.status, 200);
		assert.equal(progRes.body.progress.completed, true);
		assert.equal(progRes.body.progress.bookmarked, true);

		const visitRes = await request(app).post("/api/analytics/visit").send({
			sessionId: "sess-1",
			pagePath: "/question-bank",
			referrerSource: "direct",
			deviceType: "mobile",
			browser: "chrome"
		});
		assert.equal(visitRes.status, 201);

		const fbRes = await request(app).post("/api/feedback").send({
			mood: "happy",
			message: "Clean question bank!",
			pagePath: "/question-bank"
		});
		assert.equal(fbRes.status, 201);
	});
});
