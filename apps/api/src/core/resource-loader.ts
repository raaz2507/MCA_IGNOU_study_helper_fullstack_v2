import { eq, inArray } from "drizzle-orm";
import type { LanguageCode, MultiLangResource, ResourceVariant } from "@gyanpath/shared";
import { db } from "../config/db.js";
import { materialVariants, papers, paperVariants, programs, studyMaterials, subjects } from "../infrastructure/database/schema.js";
import { liveResourceIndex } from "./live-resource-index.js";

export class MultiLangResourceWrapper implements MultiLangResource {
	public readonly id: string;
	public readonly title: string;
	public readonly groupName?: string;
	public readonly isBlockBundle?: boolean;
	public readonly variants: Partial<Record<LanguageCode, ResourceVariant>>;

	constructor(data: MultiLangResource & { isBlockBundle?: boolean }) {
		this.id = data.id;
		this.title = data.title;
		this.groupName = data.groupName;
		this.isBlockBundle = data.isBlockBundle;
		this.variants = data.variants;
	}

	getVariant(preferredLang: LanguageCode): ResourceVariant | null {
		return this.variants[preferredLang] ?? this.variants.en ?? Object.values(this.variants)[0] ?? null;
	}

	listLanguages(): LanguageCode[] {
		return Object.keys(this.variants) as LanguageCode[];
	}
}

export class ResourceLoader {
	private async getSubjectLookup(subjectId: string): Promise<{ programCode: string; subjectCode: string } | null> {
		const [subj] = await db.select().from(subjects).where(eq(subjects.id, subjectId)).limit(1);
		if (subj) {
			const [prog] = await db.select().from(programs).where(eq(programs.id, subj.programId)).limit(1);
			if (prog) return { programCode: prog.code, subjectCode: subj.code };
		}
		const liveSubj = await liveResourceIndex.findSubjectById(subjectId);
		return liveSubj ? { programCode: liveSubj.programCode, subjectCode: liveSubj.code } : null;
	}

	async loadStudyMaterialsBySubject(subjectId: string, onlyPublished = true): Promise<MultiLangResourceWrapper[]> {
		if (liveResourceIndex.isLocalMode()) {
			const lookup = await this.getSubjectLookup(subjectId);
			if (lookup) {
				const bucket = await liveResourceIndex.getSubjectResources(lookup.programCode, lookup.subjectCode);
				if (bucket && bucket.materials.length > 0) {
					return bucket.materials.map(
						(m) =>
							new MultiLangResourceWrapper({
								id: m.id,
								title: m.title,
								groupName: m.groupName,
								isBlockBundle: m.isBlockBundle,
								variants: m.variants
							})
					);
				}
			}
		}

		const rows = await db.select().from(studyMaterials).where(eq(studyMaterials.subjectId, subjectId));
		const filtered = onlyPublished ? rows.filter((r) => r.status === "PUBLISHED") : rows;
		if (filtered.length === 0) return [];

		const materialIds = filtered.map((m) => m.id);
		const allVariants = await db
			.select()
			.from(materialVariants)
			.where(inArray(materialVariants.materialId, materialIds));

		const variantsByMaterial = new Map<string, typeof allVariants>();
		for (const v of allVariants) {
			const list = variantsByMaterial.get(v.materialId) ?? [];
			list.push(v);
			variantsByMaterial.set(v.materialId, list);
		}

		const merged = new Map<
			string,
			{ id: string; title: string; groupName: string; variants: Partial<Record<LanguageCode, ResourceVariant>> }
		>();
		for (const item of filtered) {
			const variantRows = variantsByMaterial.get(item.id) ?? [];
			const key = `${(item.groupName ?? "").trim().toLowerCase()}::${item.title.trim().toLowerCase()}`;
			let entry = merged.get(key);
			if (!entry) {
				entry = { id: item.id, title: item.title, groupName: item.groupName, variants: {} };
				merged.set(key, entry);
			}
			for (const v of variantRows) {
				const lang = v.language as LanguageCode;
				if (!entry.variants[lang]) {
					entry.variants[lang] = { language: lang, path: v.filePath, checksum: v.checksum };
				}
			}
		}
		return Array.from(merged.values()).map((entry) => new MultiLangResourceWrapper(entry));
	}

	async loadPapersBySubject(subjectId: string, onlyPublished = true) {
		if (liveResourceIndex.isLocalMode()) {
			const lookup = await this.getSubjectLookup(subjectId);
			if (lookup) {
				const bucket = await liveResourceIndex.getSubjectResources(lookup.programCode, lookup.subjectCode);
				if (bucket && bucket.papers.length > 0) {
					return bucket.papers.map((p) => ({
						id: p.id,
						title: p.title,
						session: p.session,
						previewPath: null,
						resource: new MultiLangResourceWrapper({ id: p.id, title: p.title, variants: p.variants })
					}));
				}
			}
		}

		const rows = await db.select().from(papers).where(eq(papers.subjectId, subjectId));
		const filtered = onlyPublished ? rows.filter((r) => r.status === "PUBLISHED") : rows;
		if (filtered.length === 0) return [];

		const paperIds = filtered.map((p) => p.id);
		const allVariants = await db
			.select()
			.from(paperVariants)
			.where(inArray(paperVariants.paperId, paperIds));

		const variantsByPaper = new Map<string, typeof allVariants>();
		for (const v of allVariants) {
			const list = variantsByPaper.get(v.paperId) ?? [];
			list.push(v);
			variantsByPaper.set(v.paperId, list);
		}

		return filtered.map((paper) => {
			const variantRows = variantsByPaper.get(paper.id) ?? [];
			const variants: Partial<Record<LanguageCode, ResourceVariant>> = {};
			for (const v of variantRows) {
				const lang = v.language as LanguageCode;
				variants[lang] = { language: lang, path: v.filePath, checksum: v.checksum };
			}
			return {
				id: paper.id,
				title: paper.title,
				session: paper.session,
				previewPath: paper.previewPath,
				resource: new MultiLangResourceWrapper({ id: paper.id, title: paper.title, variants })
			};
		});
	}
}

export const resourceLoader = new ResourceLoader();
