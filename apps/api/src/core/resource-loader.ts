import { eq } from "drizzle-orm";
import type { LanguageCode, MultiLangResource, ResourceVariant } from "@gyanpath/shared";
import { db } from "../config/db.js";
import { materialVariants, papers, paperVariants, studyMaterials } from "../infrastructure/database/schema.js";

export class MultiLangResourceWrapper implements MultiLangResource {
	public readonly id: string;
	public readonly title: string;
	public readonly groupName?: string;
	public readonly variants: Partial<Record<LanguageCode, ResourceVariant>>;

	constructor(data: MultiLangResource) {
		this.id = data.id;
		this.title = data.title;
		this.groupName = data.groupName;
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
	async loadStudyMaterialsBySubject(subjectId: string, onlyPublished = true): Promise<MultiLangResourceWrapper[]> {
		const rows = await db.select().from(studyMaterials).where(eq(studyMaterials.subjectId, subjectId));
		const filtered = onlyPublished ? rows.filter((r) => r.status === "PUBLISHED") : rows;

		const results: MultiLangResourceWrapper[] = [];
		for (const item of filtered) {
			const variantRows = await db.select().from(materialVariants).where(eq(materialVariants.materialId, item.id));
			const variants: Partial<Record<LanguageCode, ResourceVariant>> = {};
			for (const v of variantRows) {
				const lang = v.language as LanguageCode;
				variants[lang] = { language: lang, path: v.filePath, checksum: v.checksum };
			}
			results.push(new MultiLangResourceWrapper({ id: item.id, title: item.title, groupName: item.groupName, variants }));
		}
		return results;
	}

	async loadPapersBySubject(subjectId: string, onlyPublished = true) {
		const rows = await db.select().from(papers).where(eq(papers.subjectId, subjectId));
		const filtered = onlyPublished ? rows.filter((r) => r.status === "PUBLISHED") : rows;

		const results = [];
		for (const paper of filtered) {
			const variantRows = await db.select().from(paperVariants).where(eq(paperVariants.paperId, paper.id));
			const variants: Partial<Record<LanguageCode, ResourceVariant>> = {};
			for (const v of variantRows) {
				const lang = v.language as LanguageCode;
				variants[lang] = { language: lang, path: v.filePath, checksum: v.checksum };
			}
			results.push({
				id: paper.id,
				title: paper.title,
				session: paper.session,
				previewPath: paper.previewPath,
				resource: new MultiLangResourceWrapper({ id: paper.id, title: paper.title, variants })
			});
		}
		return results;
	}
}

export const resourceLoader = new ResourceLoader();
