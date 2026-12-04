import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import request from "supertest";
import { UserRole } from "@gyanpath/shared";

process.env.DATABASE_URL = "file:./data/test-phase4-qbank.db";
process.env.JWT_ACCESS_SECRET = "test-access-secret";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret";
process.env.PDF_RESOURCE_BASE_URL = "https://raw.githubusercontent.com/example/repo/main/pdfs";

const { createApp } = await import("../src/app.js");
const { initializeDatabase } = await import("../src/infrastructure/database/bootstrap.js");
const { seedDatabaseIfEmpty } = await import("../src/infrastructure/database/seed.js");
const { db } = await import("../src/config/db.js");
const { users } = await import("../src/infrastructure/database/schema.js");
const { eq } = await import("drizzle-orm");

const app = createApp();
let studentToken = "";
let adminToken = "";

before(async () => {
	await initializeDatabase();
	await seedDatabaseIfEmpty();

	const ts = Date.now();
	const studentUsername = `qbank_stu_${ts}`;
	const regStu = await request(app).post("/api/auth/register").send({
		username: studentUsername,
		password: "Password123!",
		displayName: "QBank Student"
	});
	assert.equal(regStu.status, 201);
	await db.update(users).set({ status: "ACTIVE" }).where(eq(users.username, studentUsername));
	const loginStu = await request(app).post("/api/auth/login").send({
		identifier: studentUsername,
		password: "Password123!"
	});
	assert.equal(loginStu.status, 200);
	studentToken = loginStu.body.accessToken as string;

	const adminUsername = `qbank_adm_${ts}`;
	await request(app).post("/api/auth/register").send({
		username: adminUsername,
		password: "Password123!",
		displayName: "QBank Admin"
	});
	await db.update(users).set({ role: UserRole.ADMIN, status: "ACTIVE" }).where(eq(users.username, adminUsername));
	const loginAdm = await request(app).post("/api/auth/login").send({
		identifier: adminUsername,
		password: "Password123!"
	});
	assert.equal(loginAdm.status, 200);
	adminToken = loginAdm.body.accessToken as string;
});

describe("Phase 4 — Q-Bank, ConceptProgress & Editor APIs", () => {
	it("serves full MCS-211 Q-Bank dataset from single-source JSON", async () => {
		const res = await request(app).get("/api/catalog/subjects/MCS-211/qbank?lang=en");
		assert.equal(res.status, 200);
		assert.equal(res.body.subjectCode, "MCS-211");
		assert.equal(res.body.papers.length, 10);
		assert.equal(res.body.concepts.length, 42);
		assert.equal(res.body.totalQuestions, 160);
	});

	it("serves full exam-length answer sections for Q1(b) and Q1(h)", async () => {
		const q1b = await request(app).get(
			"/api/catalog/subjects/MCS-211/qbank/answers/MCS211_RECURRENCE_TREE?q=MCA_MCS211_2026_JUN_SET1_Q1B&lang=en"
		);
		assert.equal(q1b.status, 200);
		assert.ok(Array.isArray(q1b.body.sections) && q1b.body.sections.length >= 4);

		const q1h = await request(app).get(
			"/api/catalog/subjects/MCS-211/qbank/answers/MCS211_KRUSKALS_MST?q=MCA_MCS211_2026_JUN_SET1_Q1H&lang=en"
		);
		assert.equal(q1h.status, 200);
		assert.ok(Array.isArray(q1h.body.sections) && q1h.body.sections.length >= 4);
	});

	it("persists and restores student ConceptProgress in SQLite", async () => {
		const putRes = await request(app)
			.put("/api/progress/concepts")
			.set("Authorization", `Bearer ${studentToken}`)
			.send({
				subjectCode: "MCS-211",
				conceptId: "MCS211_RECURRENCE_TREE",
				revised: true,
				bookmarked: true
			});
		assert.equal(putRes.status, 200);
		assert.equal(putRes.body.item.revised, true);
		assert.equal(putRes.body.item.bookmarked, true);

		const getRes = await request(app)
			.get("/api/progress/concepts?subjectCode=MCS-211")
			.set("Authorization", `Bearer ${studentToken}`);
		assert.equal(getRes.status, 200);
		assert.equal(getRes.body.items.length, 1);

		const restoreRes = await request(app)
			.post("/api/progress/concepts/restore")
			.set("Authorization", `Bearer ${studentToken}`)
			.send({
				items: [
					{
						subjectCode: "MCS-211",
						conceptId: "MCS211_KRUSKALS_MST",
						revised: true,
						bookmarked: false
					}
				]
			});
		assert.equal(restoreRes.status, 200);
		assert.equal(restoreRes.body.restoredCount, 1);
		assert.equal(restoreRes.body.items.length, 2);
	});

	it("checks Q-Bank similarity and syncs MCS-211 into SQLite", async () => {
		const simRes = await request(app)
			.get("/api/admin/academic/qbank/MCS-211/similarity?q=Solve+recurrence+relation+using+Recurrence+Tree+Method")
			.set("Authorization", `Bearer ${adminToken}`);
		assert.equal(simRes.status, 200);
		assert.ok(Array.isArray(simRes.body.matches) && simRes.body.matches.length > 0);
		assert.equal(simRes.body.matches[0].conceptId, "MCS211_RECURRENCE_TREE");

		const syncRes = await request(app)
			.post("/api/admin/academic/qbank-sync/MCS-211")
			.set("Authorization", `Bearer ${adminToken}`);
		assert.equal(syncRes.status, 200);
		assert.equal(syncRes.body.subjectCode, "MCS-211");
		assert.equal(syncRes.body.syncedConcepts, 42);
		assert.equal(syncRes.body.syncedAnswers, 2);
	});
});
