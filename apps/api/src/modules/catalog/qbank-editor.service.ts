import fs from "node:fs";
import path from "node:path";
import { ErrorCode } from "@gyanpath/shared";
import { AppError } from "../../shared/errors/app-error.js";
import { qbankConceptService } from "./qbank-concept.service.js";
import {
	findQBankSubjectDir,
	loadQBankCached,
	type QBankConceptsFile,
	type QBankI18nMap,
	type QBankMetadata
} from "./qbank-content.repository.js";
import { qbankDbSyncService } from "./qbank-db-sync.service.js";

export interface SaveQBankEntryInput {
	questionCode: string;
	year: number;
	session: string;
	qNum: string;
	marks?: number;
	marksLabel?: string;
	questionText: string;
	conceptId: string;
	conceptTitle: string;
	unitId: string;
	difficulty: "EASY" | "MEDIUM" | "HARD";
	matchType: "EXACT" | "SIMILAR" | "UNIQUE";
	tags: string[];
	media?: Array<{ id: string; kind: string; [key: string]: unknown }>;
	answerLang?: "en" | "hi";
	answerSections?: Array<{
		heading?: string;
		paragraphs?: string[];
		code?: string;
		diagram?: Record<string, unknown>;
		highlight?: string;
	}>;
}

function tokenize(text: string): Set<string> {
	return new Set(
		text
			.toLowerCase()
			.replace(/[^a-z0-9\s]/g, " ")
			.split(/\s+/)
			.filter((w) => w.length > 2)
	);
}

export class QBankEditorService {
	checkSimilarity(subjectCode: string, queryText: string) {
		const dataset = qbankConceptService.getSubjectQBank(subjectCode, "en");
		const qTokens = tokenize(queryText);
		if (qTokens.size === 0) return [];

		return dataset.concepts
			.map((c) => {
				const sampleText = `${c.title} ${c.variants[0]?.questionText ?? ""}`;
				const cTokens = tokenize(sampleText);
				let intersection = 0;
				for (const t of qTokens) {
					if (cTokens.has(t)) intersection += 1;
				}
				const union = new Set([...qTokens, ...cTokens]).size || 1;
				const score = Math.round((intersection / union) * 100);
				return {
					conceptId: c.id,
					title: c.title,
					unitId: c.unitId,
					repeatCount: c.repeatCount,
					score
				};
			})
			.filter((x) => x.score >= 12)
			.sort((a, b) => b.score - a.score)
			.slice(0, 5);
	}

	async saveEntry(subjectCode: string, input: SaveQBankEntryInput) {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank directory not found for ${subjectCode}`);
		}

		const { metadata, concepts: conceptsFile, fallbackI18n } = loadQBankCached(found.dir, "en");
		const nextMeta: QBankMetadata = JSON.parse(JSON.stringify(metadata));
		const nextConcepts: QBankConceptsFile = conceptsFile
			? JSON.parse(JSON.stringify(conceptsFile))
			: { subjectCode, blocks: {}, units: {}, concepts: {} };
		const nextEn: QBankI18nMap = { ...fallbackI18n };

		// 1. Update i18n/en.json
		nextEn[input.questionCode] = { question: input.questionText };

		// 2. Update metadata.questions
		nextMeta.questions[input.questionCode] = {
			...(input.marks !== undefined ? { marks: input.marks } : {}),
			...(input.marksLabel ? { marksLabel: input.marksLabel } : {}),
			...(input.media?.length ? { media: input.media as QBankMetadata["questions"][string]["media"] } : {})
		};

		// 3. Ensure paper exists and attach item
		const monthTag = /june/i.test(input.session) ? "JUN" : "DEC";
		const targetPaperId = `${found.programCode}_${subjectCode.replace(/[^A-Z0-9]/gi, "").toUpperCase()}_${input.year}_${monthTag}_SET1`;
		let paper = nextMeta.papers.find(
			(p) => p.year === input.year && p.session.toLowerCase() === input.session.toLowerCase()
		);
		if (!paper) {
			paper = {
				id: targetPaperId,
				year: input.year,
				session: input.session,
				items: []
			};
			nextMeta.papers.push(paper);
		}
		if (!paper.items.some((it) => it.questionCode === input.questionCode)) {
			paper.items.push({ qNum: input.qNum, questionCode: input.questionCode });
		} else {
			paper.items = paper.items.map((it) =>
				it.questionCode === input.questionCode ? { qNum: input.qNum, questionCode: input.questionCode } : it
			);
		}

		// 4. Update concepts.json
		const existingConcept = nextConcepts.concepts[input.conceptId];
		if (existingConcept) {
			existingConcept.title = input.conceptTitle;
			existingConcept.unit = input.unitId;
			existingConcept.difficulty = input.difficulty;
			existingConcept.tags = input.tags;
			existingConcept.questions[input.questionCode] = input.matchType;
		} else {
			nextConcepts.concepts[input.conceptId] = {
				title: input.conceptTitle,
				unit: input.unitId,
				tags: input.tags,
				difficulty: input.difficulty,
				questions: { [input.questionCode]: input.matchType }
			};
		}

		fs.writeFileSync(path.join(found.dir, "metadata.json"), `${JSON.stringify(nextMeta, null, 2)}\n`, "utf-8");
		fs.writeFileSync(path.join(found.dir, "concepts.json"), `${JSON.stringify(nextConcepts, null, 2)}\n`, "utf-8");
		fs.writeFileSync(path.join(found.dir, "i18n", "en.json"), `${JSON.stringify(nextEn, null, 2)}\n`, "utf-8");

		// 5. Save answer sections if provided
		if (input.answerSections && input.answerSections.length > 0) {
			const lang = input.answerLang === "hi" ? "hi" : "en";
			const ansDir = path.join(found.dir, "answers", lang);
			fs.mkdirSync(ansDir, { recursive: true });
			const ansPath = path.join(ansDir, `${input.conceptId}.json`);
			const existingAns = fs.existsSync(ansPath)
				? (JSON.parse(fs.readFileSync(ansPath, "utf-8")) as { conceptId: string; variants?: Record<string, unknown> })
				: { conceptId: input.conceptId, variants: {} };
			existingAns.variants = existingAns.variants ?? {};
			existingAns.variants[input.questionCode] = { exam: input.answerSections };
			fs.writeFileSync(ansPath, `${JSON.stringify(existingAns, null, 2)}\n`, "utf-8");
		}

		const syncResult = await qbankDbSyncService.syncSubject(subjectCode);
		return { saved: true, questionCode: input.questionCode, conceptId: input.conceptId, syncResult };
	}

	async deleteEntry(subjectCode: string, questionCode: string) {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank directory not found for ${subjectCode}`);
		}

		const { metadata, concepts: conceptsFile, fallbackI18n } = loadQBankCached(found.dir, "en");
		const nextMeta: QBankMetadata = JSON.parse(JSON.stringify(metadata));
		const nextConcepts: QBankConceptsFile = conceptsFile
			? JSON.parse(JSON.stringify(conceptsFile))
			: { subjectCode, blocks: {}, units: {}, concepts: {} };
		const nextEn: QBankI18nMap = { ...fallbackI18n };

		delete nextMeta.questions[questionCode];
		delete nextEn[questionCode];
		for (const p of nextMeta.papers) {
			p.items = p.items.filter((it) => it.questionCode !== questionCode);
		}
		for (const [cid, c] of Object.entries(nextConcepts.concepts)) {
			if (c.questions[questionCode]) {
				delete c.questions[questionCode];
				if (Object.keys(c.questions).length === 0) {
					delete nextConcepts.concepts[cid];
				}
			}
		}

		fs.writeFileSync(path.join(found.dir, "metadata.json"), `${JSON.stringify(nextMeta, null, 2)}\n`, "utf-8");
		fs.writeFileSync(path.join(found.dir, "concepts.json"), `${JSON.stringify(nextConcepts, null, 2)}\n`, "utf-8");
		fs.writeFileSync(path.join(found.dir, "i18n", "en.json"), `${JSON.stringify(nextEn, null, 2)}\n`, "utf-8");

		const syncResult = await qbankDbSyncService.syncSubject(subjectCode);
		return { deleted: true, questionCode, syncResult };
	}
}

export const qbankEditorService = new QBankEditorService();
