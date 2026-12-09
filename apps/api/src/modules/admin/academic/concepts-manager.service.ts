import fs from "node:fs";
import path from "node:path";
import { ErrorCode } from "@gyanpath/shared";
import { resourceLoader } from "../../../core/resource-loader.js";
import { AppError } from "../../../shared/errors/app-error.js";
import {
	findQBankSubjectDir,
	loadQBankCached,
	type QBankConceptsFile
} from "../../catalog/qbank-content.repository.js";

function writeConceptsFile(subjDir: string, data: QBankConceptsFile) {
	fs.writeFileSync(path.join(subjDir, "concepts.json"), `${JSON.stringify(data, null, 2)}\n`, "utf-8");
}

function defaultConceptsTemplate(subjectCode: string): QBankConceptsFile {
	return {
		subjectCode: subjectCode.toUpperCase(),
		blocks: {},
		units: {},
		concepts: {}
	};
}

class ConceptsManagerService {
	getWorkspace(subjectCode: string) {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank subject not found: ${subjectCode}`);
		}
		const { metadata, concepts: conceptsFile, fallbackI18n } = loadQBankCached(found.dir, "en");

		const paperLookup = new Map<string, { year: number; session: string; qNum: string }>();
		for (const p of metadata.papers) {
			for (const it of p.items) {
				paperLookup.set(it.questionCode, { year: p.year, session: p.session, qNum: it.qNum });
			}
		}

		const mappedCodes = new Set<string>();
		const conceptsList = Object.entries(conceptsFile?.concepts ?? {}).map(([id, c]) => {
			const unitInfo = conceptsFile?.units[c.unit];
			const questions = Object.entries(c.questions)
				.map(([qCode, matchType]) => {
					mappedCodes.add(qCode);
					const pInfo = paperLookup.get(qCode);
					const qMeta = metadata.questions[qCode];
					return {
						questionCode: qCode,
						session: pInfo?.session ?? "Unknown",
						year: pInfo?.year ?? 2021,
						qNum: pInfo?.qNum ?? "1",
						matchType,
						marks: qMeta?.marks,
						marksLabel: qMeta?.marksLabel,
						questionText: fallbackI18n[qCode]?.question ?? qCode
					};
				})
				.sort((a, b) => b.year - a.year || a.session.localeCompare(b.session));

			return {
				id,
				title: c.title,
				unit: c.unit,
				unitName: unitInfo?.name ?? c.unit,
				blockId: unitInfo?.block ?? "B1",
				tags: c.tags,
				difficulty: c.difficulty,
				repeatCount: questions.length,
				questions
			};
		});

		conceptsList.sort((a, b) => b.repeatCount - a.repeatCount || a.title.localeCompare(b.title));

		const unmappedQuestions = Object.keys(metadata.questions)
			.filter((qCode) => !mappedCodes.has(qCode))
			.map((qCode) => {
				const pInfo = paperLookup.get(qCode);
				const qMeta = metadata.questions[qCode];
				return {
					questionCode: qCode,
					session: pInfo?.session ?? "Unknown",
					year: pInfo?.year ?? 2021,
					qNum: pInfo?.qNum ?? "1",
					marks: qMeta?.marks,
					marksLabel: qMeta?.marksLabel,
					questionText: fallbackI18n[qCode]?.question ?? qCode
				};
			})
			.sort((a, b) => b.year - a.year || a.session.localeCompare(b.session) || a.qNum.localeCompare(b.qNum));

		return {
			subjectCode: metadata.subjectCode,
			hasConcepts: Boolean(conceptsFile),
			blocks: conceptsFile?.blocks ?? {},
			units: conceptsFile?.units ?? {},
			concepts: conceptsList,
			unmappedQuestions
		};
	}

	async initConcepts(subjectCode: string) {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank subject not found: ${subjectCode}`);
		}
		const target = path.join(found.dir, "concepts.json");
		if (!fs.existsSync(target)) {
			const template = defaultConceptsTemplate(subjectCode);
			const derived = await this.deriveStructureFromResources(subjectCode);
			if (Object.keys(derived.blocks).length > 0) template.blocks = derived.blocks;
			if (Object.keys(derived.units).length > 0) template.units = derived.units;
			writeConceptsFile(found.dir, template);
		}
		return this.getWorkspace(subjectCode);
	}

	linkQuestion(
		subjectCode: string,
		input: {
			questionCode: string;
			conceptId: string;
			matchType: "EXACT" | "SIMILAR" | "UNIQUE";
			newConceptTitle?: string;
			unitId?: string;
			tags?: string[];
		}
	) {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank subject not found: ${subjectCode}`);
		}
		const { concepts: existing } = loadQBankCached(found.dir, "en");
		const next: QBankConceptsFile = existing
			? (JSON.parse(JSON.stringify(existing)) as QBankConceptsFile)
			: defaultConceptsTemplate(subjectCode);

		// Remove from any previous concept so a question belongs to one concept batch
		for (const [cid, c] of Object.entries(next.concepts)) {
			if (cid !== input.conceptId && c.questions[input.questionCode]) {
				delete c.questions[input.questionCode];
				if (Object.keys(c.questions).length === 0) {
					delete next.concepts[cid];
				}
			}
		}

		if (next.concepts[input.conceptId]) {
			next.concepts[input.conceptId]!.questions[input.questionCode] = input.matchType;
		} else {
			const cleanId = input.conceptId
				.trim()
				.toUpperCase()
				.replace(/[^A-Z0-9_]/g, "_");
			if (!cleanId) {
				throw new AppError(400, ErrorCode.VALIDATION_ERROR, "Valid conceptId is required");
			}
			const defaultUnit = Object.keys(next.units)[0] ?? "B1_U1";
			next.concepts[cleanId] = {
				title: input.newConceptTitle?.trim() || cleanId,
				unit: input.unitId && next.units[input.unitId] ? input.unitId : defaultUnit,
				tags: input.tags ?? [],
				difficulty: "MEDIUM",
				questions: { [input.questionCode]: input.matchType }
			};
		}

		writeConceptsFile(found.dir, next);
		return this.getWorkspace(subjectCode);
	}

	unlinkQuestion(subjectCode: string, conceptId: string, questionCode: string) {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank subject not found: ${subjectCode}`);
		}
		const { concepts: existing } = loadQBankCached(found.dir, "en");
		if (!existing) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `concepts.json not found for ${subjectCode}`);
		}
		const next = JSON.parse(JSON.stringify(existing)) as QBankConceptsFile;
		const c = next.concepts[conceptId];
		if (c && c.questions[questionCode]) {
			delete c.questions[questionCode];
			if (Object.keys(c.questions).length === 0) {
				delete next.concepts[conceptId];
			}
			writeConceptsFile(found.dir, next);
		}
		return this.getWorkspace(subjectCode);
	}

	updateStructure(
		subjectCode: string,
		input: {
			blocks?: Record<string, string>;
			units?: Record<string, { block: string; name: string }>;
		}
	) {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank subject not found: ${subjectCode}`);
		}
		const { concepts: existing } = loadQBankCached(found.dir, "en");
		const next: QBankConceptsFile = existing
			? (JSON.parse(JSON.stringify(existing)) as QBankConceptsFile)
			: defaultConceptsTemplate(subjectCode);

		const cleanBlocks: Record<string, string> = {};
		for (const [k, v] of Object.entries(input.blocks ?? {})) {
			const id = k.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
			const name = String(v ?? "").trim();
			if (id && name) cleanBlocks[id] = name;
		}

		const cleanUnits: Record<string, { block: string; name: string }> = {};
		for (const [k, u] of Object.entries(input.units ?? {})) {
			const id = k.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
			const block = String(u?.block ?? "").trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
			const name = String(u?.name ?? "").trim();
			if (id && block && name && cleanBlocks[block]) {
				cleanUnits[id] = { block, name };
			}
		}

		for (const [cid, c] of Object.entries(next.concepts)) {
			if (c.unit && !cleanUnits[c.unit]) {
				throw new AppError(
					400,
					ErrorCode.VALIDATION_ERROR,
					`Cannot remove unit "${c.unit}" because concept "${cid}" is still assigned to it.`
				);
			}
		}

		next.blocks = cleanBlocks;
		next.units = cleanUnits;
		writeConceptsFile(found.dir, next);
		return this.getWorkspace(subjectCode);
	}

	async deriveStructureFromResources(subjectCode: string): Promise<{
		blocks: Record<string, string>;
		units: Record<string, { block: string; name: string }>;
	}> {
		const subjectId = `subj-${subjectCode.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
		const materials = await resourceLoader.loadStudyMaterialsBySubject(subjectId, false).catch(() => []);
		const blocks: Record<string, string> = {};
		const units: Record<string, { block: string; name: string }> = {};
		const blockUnitSeq = new Map<string, number>();

		for (const m of materials) {
			const groupName = (m.groupName || "Block-1").trim();
			const bMatch = groupName.match(/block[-_\s]*(\d+)/i);
			const blockId = bMatch
				? `B${bMatch[1]}`
				: `B_${groupName.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "").toUpperCase() || "1"}`;
			if (!blocks[blockId]) {
				blocks[blockId] = groupName;
			}
			if (m.isBlockBundle) continue;

			const unitName = (m.title || "").trim();
			if (!unitName) continue;
			const uMatch = unitName.match(/unit[-_\s]*(\d+)/i);
			const nextSeq = (blockUnitSeq.get(blockId) ?? 0) + 1;
			blockUnitSeq.set(blockId, nextSeq);
			const unitId = uMatch ? `${blockId}_U${uMatch[1]}` : `${blockId}_U${nextSeq}`;
			if (!units[unitId]) {
				units[unitId] = { block: blockId, name: unitName };
			}
		}

		return { blocks, units };
	}

	async applyBasket(
		subjectCode: string,
		input: {
			conceptId: string;
			newConceptTitle?: string;
			unitId?: string;
			difficulty?: "EASY" | "MEDIUM" | "HARD";
			tags?: string[];
			addItems: Array<{ questionCode: string; matchType: "EXACT" | "SIMILAR" | "UNIQUE" }>;
			unlinkItems: Array<{ conceptId: string; questionCode: string }>;
		}
	) {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank subject not found: ${subjectCode}`);
		}
		const { concepts: existing } = loadQBankCached(found.dir, "en");
		const next: QBankConceptsFile = existing
			? (JSON.parse(JSON.stringify(existing)) as QBankConceptsFile)
			: defaultConceptsTemplate(subjectCode);

		for (const u of input.unlinkItems ?? []) {
			const c = next.concepts[u.conceptId];
			if (c && c.questions[u.questionCode]) {
				delete c.questions[u.questionCode];
				if (Object.keys(c.questions).length === 0) {
					delete next.concepts[u.conceptId];
				}
			}
		}

		if ((input.addItems ?? []).length > 0) {
			const cleanId = input.conceptId
				.trim()
				.toUpperCase()
				.replace(/[^A-Z0-9_]/g, "_");
			if (!cleanId) {
				throw new AppError(400, ErrorCode.VALIDATION_ERROR, "Valid target Concept ID is required");
			}

			for (const item of input.addItems) {
				for (const [cid, c] of Object.entries(next.concepts)) {
					if (cid !== cleanId && c.questions[item.questionCode]) {
						delete c.questions[item.questionCode];
						if (Object.keys(c.questions).length === 0) {
							delete next.concepts[cid];
						}
					}
				}
			}

			const safeDifficulty =
				input.difficulty === "EASY" || input.difficulty === "MEDIUM" || input.difficulty === "HARD"
					? input.difficulty
					: undefined;
			const safeTags = Array.isArray(input.tags)
				? input.tags.map((t) => String(t).trim()).filter(Boolean)
				: undefined;

			if (input.unitId && !next.units[input.unitId]) {
				const derived = await this.deriveStructureFromResources(subjectCode);
				const derivedUnit = derived.units[input.unitId];
				if (derivedUnit) {
					next.units[input.unitId] = derivedUnit;
					if (derived.blocks[derivedUnit.block] && !next.blocks[derivedUnit.block]) {
						next.blocks[derivedUnit.block] = derived.blocks[derivedUnit.block]!;
					}
				}
			}

			if (!next.concepts[cleanId]) {
				next.concepts[cleanId] = {
					title: input.newConceptTitle?.trim() || cleanId,
					unit: input.unitId && next.units[input.unitId] ? input.unitId : "",
					tags: safeTags ?? [],
					difficulty: safeDifficulty ?? "MEDIUM",
					questions: {}
				};
			} else {
				if (input.unitId && next.units[input.unitId]) {
					next.concepts[cleanId]!.unit = input.unitId;
				}
				if (safeDifficulty) {
					next.concepts[cleanId]!.difficulty = safeDifficulty;
				}
				if (safeTags) {
					next.concepts[cleanId]!.tags = safeTags;
				}
			}

			for (const item of input.addItems) {
				next.concepts[cleanId]!.questions[item.questionCode] = item.matchType;
			}
		}

		writeConceptsFile(found.dir, next);
		return this.getWorkspace(subjectCode);
	}
}

export const conceptsManagerService = new ConceptsManagerService();
