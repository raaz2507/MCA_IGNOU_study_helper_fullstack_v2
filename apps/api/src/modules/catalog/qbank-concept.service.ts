import { ErrorCode } from "@gyanpath/shared";
import { AppError } from "../../shared/errors/app-error.js";
import { findQBankSubjectDir, loadConceptAnswerFile, loadQBankCached, type QBankMediaItem, type QBankMediaRef } from "./qbank-content.repository.js";

function resolveMedia(rawMedia: Array<QBankMediaItem | QBankMediaRef> | undefined, diagrams: Record<string, unknown>) {
	return (rawMedia ?? []).reduce<Array<{ id: string; spec: unknown }>>((acc, ref) => {
		const r = ref as QBankMediaRef;
		const spec = r.diagramId ? diagrams[r.diagramId] : ref;
		if (spec) acc.push({ id: r.id, spec });
		return acc;
	}, []);
}

export class QBankConceptService {
	getSubjectQBank(subjectCode: string, lang = "en") {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank content not found for subject ${subjectCode}`);
		}
		const safeLang = lang.replace(/[^a-z-]/gi, "").toLowerCase() || "en";
		const { metadata, diagrams, concepts: conceptsFile, primaryI18n, fallbackI18n } = loadQBankCached(found.dir, safeLang);
		if (!conceptsFile) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Concepts index not found for subject ${subjectCode}`);
		}

		const paperLookup = new Map<string, { paperId: string; year: number; session: string; qNum: string }>();
		for (const p of metadata.papers) {
			for (const item of p.items) {
				paperLookup.set(item.questionCode, {
					paperId: p.id,
					year: p.year,
					session: p.session,
					qNum: item.qNum
				});
			}
		}

		const questionToConcept = new Map<string, { id: string; title: string; blockId: string; unitId: string; unitName: string; repeatCount: number; dominantMatchType: "EXACT" | "SIMILAR" | "UNIQUE"; variants: Array<{ questionCode: string; paperId: string; year: number; session: string; qNum: string; matchType: "EXACT" | "SIMILAR" | "UNIQUE"; marks?: number; marksLabel?: string; questionText: string; media: Array<{ id: string; spec: unknown }> }> }>();
		const variantByCode = new Map<string, { questionCode: string; paperId: string; year: number; session: string; qNum: string; matchType: "EXACT" | "SIMILAR" | "UNIQUE"; marks?: number; marksLabel?: string; questionText: string; media: Array<{ id: string; spec: unknown }> }>();

		const concepts = Object.entries(conceptsFile.concepts).map(([cid, c]) => {
			const unitObj = conceptsFile.units[c.unit];
			const blockId = unitObj?.block ?? "B1";
			const blockName = conceptsFile.blocks[blockId] ?? blockId;
			const unitName = unitObj?.name ?? c.unit;

			const variants = Object.entries(c.questions)
				.map(([qCode, matchType]) => {
					const pInfo = paperLookup.get(qCode) ?? { paperId: "", year: 2021, session: "Unknown", qNum: "1" };
					const qMeta = metadata.questions[qCode];
					const v = {
						questionCode: qCode,
						paperId: pInfo.paperId,
						year: pInfo.year,
						session: pInfo.session,
						qNum: pInfo.qNum,
						matchType,
						marks: qMeta?.marks,
						marksLabel: qMeta?.marksLabel,
						questionText: primaryI18n[qCode]?.question ?? fallbackI18n[qCode]?.question ?? qCode,
						media: resolveMedia(qMeta?.media, diagrams)
					};
					variantByCode.set(qCode, v);
					return v;
				})
				.sort((a, b) => b.year - a.year || a.session.localeCompare(b.session));

			const exactCount = variants.filter((v) => v.matchType === "EXACT").length;
			const similarCount = variants.filter((v) => v.matchType === "SIMILAR").length;
			const dominantMatchType: "EXACT" | "SIMILAR" | "UNIQUE" =
				variants.length <= 1 ? "UNIQUE" : exactCount >= similarCount ? "EXACT" : "SIMILAR";

			const conceptItem = {
				id: cid,
				title: c.title,
				blockId,
				blockName,
				unitId: c.unit,
				unitName,
				tags: c.tags,
				difficulty: c.difficulty,
				repeatCount: variants.length,
				dominantMatchType,
				variants
			};
			for (const v of variants) {
				questionToConcept.set(v.questionCode, conceptItem);
			}
			return conceptItem;
		});

		concepts.sort((a, b) => b.repeatCount - a.repeatCount || a.title.localeCompare(b.title));

		const papers = [...metadata.papers]
			.sort((a, b) => b.year - a.year || b.session.localeCompare(a.session))
			.map((p) => {
				const items = p.items
					.map((item) => {
						const v = variantByCode.get(item.questionCode);
						const c = questionToConcept.get(item.questionCode);
						if (!v || !c) return null;
						const otherAppearances = c.variants
							.filter((ov) => ov.questionCode !== v.questionCode)
							.map((ov) => ({
								questionCode: ov.questionCode,
								session: ov.session,
								year: ov.year,
								qNum: ov.qNum,
								matchType: ov.matchType
							}));
						return {
							qNum: item.qNum,
							variant: v,
							conceptId: c.id,
							conceptTitle: c.title,
							blockId: c.blockId,
							unitId: c.unitId,
							unitName: c.unitName,
							repeatCount: c.repeatCount,
							dominantMatchType: c.dominantMatchType,
							otherAppearances
						};
					})
					.filter((x) => x !== null);
				return {
					id: p.id,
					year: p.year,
					session: p.session,
					note: p.note,
					items
				};
			});

		return {
			subjectCode: metadata.subjectCode,
			paperDefaults: metadata.paperDefaults,
			blocks: Object.entries(conceptsFile.blocks).map(([id, name]) => ({ id, name })),
			units: Object.entries(conceptsFile.units).map(([id, u]) => ({ id, blockId: u.block, name: u.name })),
			papers,
			concepts,
			totalQuestions: Object.keys(metadata.questions).length
		};
	}

	getConceptAnswer(subjectCode: string, conceptId: string, questionCode: string, lang = "en", mode: "exam" | "simple" = "exam") {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) return null;
		const safeLang = lang.replace(/[^a-z-]/gi, "").toLowerCase() || "en";
		const doc = loadConceptAnswerFile(found.dir, conceptId, safeLang);
		if (!doc) return null;
		const variantAns = doc.variants?.[questionCode]?.[mode] ?? doc.variants?.[questionCode]?.exam;
		if (variantAns?.length) return variantAns;
		return doc.common?.[mode] ?? doc.common?.exam ?? null;
	}
}

export const qbankConceptService = new QBankConceptService();
