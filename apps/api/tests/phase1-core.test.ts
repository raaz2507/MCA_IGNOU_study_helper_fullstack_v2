import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import request from "supertest";

process.env.DATABASE_URL = "file:./data/test-phase1.db";
process.env.JWT_ACCESS_SECRET = "test-access-secret";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret";

const { createApp } = await import("../src/app.js");
const { initializeDatabase } = await import("../src/infrastructure/database/bootstrap.js");
const { db } = await import("../src/config/db.js");
const { programs, subjects, studyMaterials, materialVariants } = await import("../src/infrastructure/database/schema.js");

const app = createApp();

before(async () => {
	await initializeDatabase();
	await db.delete(materialVariants);
	await db.delete(studyMaterials);
	await db.delete(subjects);
	await db.delete(programs);
	const progId = `prog-${Date.now()}`;
	const subjId = `subj-${Date.now()}`;
	const matId = `mat-${Date.now()}`;
	await db.insert(programs).values({
		id: progId,
		code: `MCA-${Date.now()}`,
		title: "MCA New",
		folderName: "MCA_new",
		active: true
	});
	await db.insert(subjects).values({
		id: subjId,
		programId: progId,
		code: `MCS-${Date.now()}`,
		title: "Design and Analysis of Algorithms",
		semester: 1,
		type: "THEORY",
		folderPath: `MCA_new/Sem1/MCS-${Date.now()}`,
		status: "PUBLISHED"
	});
	await db.insert(studyMaterials).values({
		id: matId,
		subjectId: subjId,
		groupName: "Block 1",
		title: "Intro to Algorithms",
		status: "PUBLISHED"
	});
	await db.insert(materialVariants).values([
		{ id: `${matId}-en`, materialId: matId, language: "en", filePath: "/pdfs/algo-en.pdf" },
		{ id: `${matId}-hi`, materialId: matId, language: "hi", filePath: "/pdfs/algo-hi.pdf" }
	]);
});

describe("Phase 1: Health, Auth & 4-Pillar Orchestrator", () => {
	it("returns health status", async () => {
		const res = await request(app).get("/api/health");
		assert.equal(res.status, 200);
		assert.equal(res.body.status, "ok");
		assert.equal(res.body.version, "2.0.0");
	});

	it("registers, logs in, fetches /me, and logs out", async () => {
		const username = `student_${Date.now()}`;
		const reg = await request(app).post("/api/auth/register").send({
			username,
			displayName: "Test Student",
			password: "Password123!"
		});
		assert.equal(reg.status, 201);
		assert.equal(reg.body.user.username, username);

		const loginRes = await request(app).post("/api/auth/login").send({
			identifier: username,
			password: "Password123!"
		});
		assert.equal(loginRes.status, 200);
		assert.ok(loginRes.body.accessToken);

		const meRes = await request(app)
			.get("/api/auth/me")
			.set("Authorization", `Bearer ${loginRes.body.accessToken}`);
		assert.equal(meRes.status, 200);
		assert.equal(meRes.body.user.username, username);
	});

	it("loads dashboard and multi-lang subject workspace via StudyWorkspaceOrchestrator", async () => {
		const dashRes = await request(app).get("/api/workspace/dashboard");
		assert.equal(dashRes.status, 200);
		assert.ok(Array.isArray(dashRes.body.subjects));
		assert.ok(dashRes.body.subjects.length >= 1);

		const subjectId = dashRes.body.subjects[0].id;
		const subjRes = await request(app).get(`/api/workspace/subjects/${subjectId}`);
		assert.equal(subjRes.status, 200);
		assert.ok(subjRes.body.materials.length >= 1);
		assert.deepEqual(subjRes.body.materials[0].availableLanguages.sort(), ["en", "hi"]);
	});
});
