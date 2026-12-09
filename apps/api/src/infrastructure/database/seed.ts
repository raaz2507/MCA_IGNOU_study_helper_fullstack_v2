import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcryptjs";
import { count, eq } from "drizzle-orm";
import { db } from "../../config/db.js";
import { env } from "../../config/env.js";
import { resolveContentManifestPath } from "../../config/manifest-path.js";
import {
	materialVariants,
	papers,
	paperVariants,
	programs,
	semesters,
	studyMaterials,
	subjects,
	users
} from "./schema.js";

interface ManifestFileEntry {
	id: string;
	kind: string;
	language?: string;
	path: string;
	title: string;
	checksum?: string;
	subjectCode?: string;
	semester?: number;
}

interface ContentManifest {
	program?: { code: string; title: string };
	files?: ManifestFileEntry[];
}

function extractSubjectTitleFromFiles(files: ManifestFileEntry[], subjectCode: string): string {
	for (const f of files) {
		if (f.subjectCode !== subjectCode) continue;
		const segment = f.path
			.split("/")
			.find((part) => !part.toLowerCase().endsWith(".pdf") && part.toUpperCase().startsWith(`${subjectCode.toUpperCase()} `));
		if (segment) {
			return segment.slice(subjectCode.length).trim();
		}
	}
	return `${subjectCode} Study Resources`;
}

function extractBlockGroup(filePath: string, kind: string): string {
	if (kind === "assignment") return "Assignments";
	const blockSeg = filePath.split("/").find((part) => /^block[-_ ]?\d+/i.test(part));
	return blockSeg ? blockSeg.trim() : "Study Material";
}

function detectSubjectType(subjectCode: string, title: string): "THEORY" | "PRACTICAL" | "PROJECT" {
	const combined = `${subjectCode} ${title}`;
	if (/^(MCSP|BCSP|CSP)|PROJECT/i.test(combined)) {
		return "PROJECT";
	}
	if (/^(MCSL|BCSL|CSL)|[-_ ]LAB\b|PRACTICAL/i.test(combined)) {
		return "PRACTICAL";
	}
	return "THEORY";
}

function extractSessionFromTitle(title: string): string {
	const match = title.match(/\b(20\d{2})\s+(jan|feb|mar|apr|may|june|jun|july|jul|aug|sep|oct|nov|dec|december)\b/i)
		|| title.match(/\b(jan|feb|mar|apr|may|june|jun|july|jul|aug|sep|oct|nov|dec|december)\s+(20\d{2})\b/i);
	if (!match) return "General";
	const a = match[1]!;
	const b = match[2]!;
	return /^\d{4}$/.test(a) ? `${a} ${b[0]!.toUpperCase() + b.slice(1).toLowerCase()}` : `${b} ${a[0]!.toUpperCase() + a.slice(1).toLowerCase()}`;
}

async function ensureDefaultAdmin() {
	const [existingUsers] = await db.select({ total: count() }).from(users);
	if ((existingUsers?.total ?? 0) > 0) return;

	const now = new Date().toISOString();
	await db.insert(users).values({
		id: crypto.randomUUID(),
		username: "admin",
		email: "admin@gyanpath.local",
		displayName: "GyanPath Admin",
		passwordHash: await bcrypt.hash("Admin@123", 10),
		role: "ADMIN",
		status: "ACTIVE",
		createdAt: now,
		updatedAt: now
	});
}

export async function importContentFromManifest(manifestPath: string) {
	const raw = await fs.readFile(manifestPath, "utf8");
	const manifest = JSON.parse(raw) as ContentManifest;
	const files = manifest.files ?? [];
	if (files.length === 0) return 0;

	const now = new Date().toISOString();
	const progCode = manifest.program?.code || "MCA_NEW";
	const progTitle = manifest.program?.title || progCode;

	let [program] = await db.select().from(programs).where(eq(programs.code, progCode)).limit(1);
	if (!program) {
		const progId = `prog-${progCode.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
		await db.insert(programs).values({
			id: progId,
			code: progCode,
			title: progTitle,
			totalSemesters: 4,
			folderName: progCode,
			active: true,
			createdAt: now,
			updatedAt: now
		});
		[program] = await db.select().from(programs).where(eq(programs.id, progId)).limit(1);
	}
	if (!program) return 0;

	const subjectCache = new Map<string, string>();
	const materialCache = new Map<string, string>();
	const semesterSet = new Set<number>();

	for (const file of files) {
		if (!file.subjectCode) continue;
		const sem = file.semester ?? 1;
		semesterSet.add(sem);

		let subjectId = subjectCache.get(file.subjectCode);
		if (!subjectId) {
			const [existingSubj] = await db.select().from(subjects).where(eq(subjects.code, file.subjectCode)).limit(1);
			if (existingSubj) {
				subjectId = existingSubj.id;
			} else {
				subjectId = `subj-${file.subjectCode.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
				const subjectTitle = extractSubjectTitleFromFiles(files, file.subjectCode);
				await db.insert(subjects).values({
					id: subjectId,
					programId: program.id,
					code: file.subjectCode,
					title: subjectTitle,
					semester: sem,
					type: detectSubjectType(file.subjectCode, subjectTitle),
					folderPath: `${progCode}/Semester_${sem}/${file.subjectCode}`,
					questionBankEnabled: true,
					status: "PUBLISHED",
					createdAt: now,
					updatedAt: now
				});
			}
			subjectCache.set(file.subjectCode, subjectId);
		}

		const lang = file.language || "en";
		if (file.kind === "question-paper") {
			const paperId = `paper-${file.id.slice(0, 16)}`;
			const session = extractSessionFromTitle(file.title);
			await db
				.insert(papers)
				.values({ id: paperId, subjectId, title: file.title, session, status: "PUBLISHED", createdAt: now, updatedAt: now })
				.onConflictDoNothing();
			await db
				.insert(paperVariants)
				.values({ id: `pv-${file.id.slice(0, 16)}-${lang}`, paperId, language: lang, filePath: file.path, checksum: file.checksum ?? null })
				.onConflictDoNothing();
		} else if (file.kind === "study-material" || file.kind === "assignment") {
			const groupName = extractBlockGroup(file.path, file.kind);
			const materialKey = `${subjectId}::${groupName.trim().toLowerCase()}::${file.title.trim().toLowerCase()}`;
			let matId = materialCache.get(materialKey);
			if (!matId) {
				matId = `mat-${file.id.slice(0, 16)}`;
				materialCache.set(materialKey, matId);
				await db
					.insert(studyMaterials)
					.values({ id: matId, subjectId, groupName, title: file.title, status: "PUBLISHED", createdAt: now, updatedAt: now })
					.onConflictDoNothing();
			}
			await db
				.insert(materialVariants)
				.values({ id: `mv-${file.id.slice(0, 16)}-${lang}`, materialId: matId, language: lang, filePath: file.path, checksum: file.checksum ?? null })
				.onConflictDoNothing();
		}
	}

	for (const semNumber of semesterSet) {
		await db
			.insert(semesters)
			.values({
				id: `sem-${program.id}-${semNumber}`,
				programId: program.id,
				number: semNumber,
				title: `Semester ${semNumber}`,
				active: true,
				status: "PUBLISHED",
				createdAt: now,
				updatedAt: now
			})
			.onConflictDoNothing();
	}

	return files.length;
}

export async function seedDatabaseIfEmpty() {
	await ensureDefaultAdmin();
	const [existingPrograms] = await db.select({ total: count() }).from(programs);
	if ((existingPrograms?.total ?? 0) > 0) return false;

	const candidatePath = resolveContentManifestPath();
	try {
		await fs.access(candidatePath);
		const imported = await importContentFromManifest(candidatePath);
		return imported > 0;
	} catch {
		return false;
	}
}
