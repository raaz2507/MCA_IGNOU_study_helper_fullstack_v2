import assert from "node:assert/strict";
import crypto from "node:crypto";
import { before, describe, it } from "node:test";
import bcrypt from "bcryptjs";
import request from "supertest";

process.env.DATABASE_URL = "file:./data/test-phase3.db";
process.env.JWT_ACCESS_SECRET = "test-access-secret";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret";

const { createApp } = await import("../src/app.js");
const { initializeDatabase } = await import("../src/infrastructure/database/bootstrap.js");
const { db } = await import("../src/config/db.js");
const { users } = await import("../src/infrastructure/database/schema.js");

const app = createApp();
let adminToken = "";
let editorToken = "";
let studentToken = "";
let studentId = "";

async function createAndLoginUser(username: string, role: string) {
	const id = crypto.randomUUID();
	const password = "Password123!";
	await db.insert(users).values({
		id,
		username,
		displayName: username,
		passwordHash: await bcrypt.hash(password, 10),
		role,
		status: "ACTIVE"
	});
	const res = await request(app).post("/api/auth/login").send({ identifier: username, password });
	return { id, token: res.body.accessToken as string };
}

before(async () => {
	await initializeDatabase();
	const ts = Date.now();
	const admin = await createAndLoginUser(`admin_${ts}`, "ADMIN");
	const editor = await createAndLoginUser(`editor_${ts}`, "EDITOR");
	const student = await createAndLoginUser(`student_${ts}`, "USER");
	adminToken = admin.token;
	editorToken = editor.token;
	studentToken = student.token;
	studentId = student.id;
});

describe("Phase 3: Split Admin & Editor RBAC, Academic CRUD, Settings & System", () => {
	it("enforces RBAC between USER, EDITOR, and ADMIN", async () => {
		const userAttempt = await request(app)
			.get("/api/admin/system/overview")
			.set("Authorization", `Bearer ${studentToken}`);
		assert.equal(userAttempt.status, 403);

		const editorOnUsers = await request(app)
			.get("/api/admin/users")
			.set("Authorization", `Bearer ${editorToken}`);
		assert.equal(editorOnUsers.status, 403);

		const adminOnOverview = await request(app)
			.get("/api/admin/system/overview")
			.set("Authorization", `Bearer ${adminToken}`);
		assert.equal(adminOnOverview.status, 200);
		assert.ok(adminOnOverview.body.counts.users >= 3);
	});

	it("allows EDITOR to create program, subject, and canonical question with repeat tracking", async () => {
		const ts = Date.now();
		const progRes = await request(app)
			.post("/api/admin/academic/programs")
			.set("Authorization", `Bearer ${editorToken}`)
			.send({ code: `MCA3-${ts}`, title: "MCA V2", totalSemesters: 4, folderName: "MCA_new", active: true });
		assert.equal(progRes.status, 200);

		const subjRes = await request(app)
			.post("/api/admin/academic/subjects")
			.set("Authorization", `Bearer ${editorToken}`)
			.send({
				programId: progRes.body.id,
				code: `MCS3-${ts}`,
				title: "Operating Systems",
				semester: 1,
				folderPath: `MCA_new/Sem1/MCS3-${ts}`,
				questionBankEnabled: true
			});
		assert.equal(subjRes.status, 200);

		const qRes = await request(app)
			.post("/api/admin/academic/questions")
			.set("Authorization", `Bearer ${editorToken}`)
			.send({
				subjectId: subjRes.body.id,
				canonicalKey: `deadlock-${ts}`,
				title: "Explain Deadlock Conditions",
				questionMd: "What are the 4 Coffman conditions?",
				tags: ["deadlock", "os"],
				appearedIn: [{ session: "Dec 2022" }, { session: "June 2024" }],
				answers: [{ language: "en", mode: "exam", content: "Mutual Exclusion, Hold and Wait, No Preemption, Circular Wait" }]
			});
		assert.equal(qRes.status, 200);
		assert.equal(qRes.body.repeatCount, 2);
	});

	it("allows ADMIN to update user role, save feature flags, export backup, and view audit logs", async () => {
		const roleRes = await request(app)
			.patch(`/api/admin/users/${studentId}/role`)
			.set("Authorization", `Bearer ${adminToken}`)
			.send({ role: "MODERATOR" });
		assert.equal(roleRes.status, 200);
		assert.equal(roleRes.body.role, "MODERATOR");

		const flagRes = await request(app)
			.put("/api/admin/settings/feature-flags")
			.set("Authorization", `Bearer ${adminToken}`)
			.send({
				questionBankEnabled: true,
				videoLecturesEnabled: false,
				emailVerificationRequired: true,
				enabledLanguages: ["en", "hi"]
			});
		assert.equal(flagRes.status, 200);
		assert.equal(flagRes.body.flags.videoLecturesEnabled, false);

		const backupRes = await request(app)
			.get("/api/admin/system/backup")
			.set("Authorization", `Bearer ${adminToken}`);
		assert.equal(backupRes.status, 200);
		assert.ok(backupRes.body.tables);

		const logsRes = await request(app)
			.get("/api/admin/system/audit-logs")
			.set("Authorization", `Bearer ${adminToken}`);
		assert.equal(logsRes.status, 200);
		assert.ok(logsRes.body.logs.length >= 3);
	});

	it("generates academic summary report for ADMIN and denies EDITOR", async () => {
		const editorReport = await request(app)
			.get("/api/admin/system/report")
			.set("Authorization", `Bearer ${editorToken}`);
		assert.equal(editorReport.status, 403);

		const adminReport = await request(app)
			.get("/api/admin/system/report")
			.set("Authorization", `Bearer ${adminToken}`);
		assert.equal(adminReport.status, 200);
		assert.ok(adminReport.body.generatedAt);
		assert.ok(adminReport.body.overview);
		assert.ok(Array.isArray(adminReport.body.subjectCoverage) && adminReport.body.subjectCoverage.length >= 1);
		assert.ok(Array.isArray(adminReport.body.repeatedQuestions) && adminReport.body.repeatedQuestions.length >= 1);
	});
});
