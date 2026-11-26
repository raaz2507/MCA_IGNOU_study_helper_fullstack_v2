import { ErrorCode, LanguageCode, type ResourceVariant } from "@gyanpath/shared";
import { adminControlPlane } from "../../core/admin-control-plane.js";
import { resourceLoader } from "../../core/resource-loader.js";
import { AppError } from "../../shared/errors/app-error.js";
import { catalogRepository } from "./catalog.repository.js";
import { getManifestFileMeta } from "./manifest-meta.js";

function enrichVariant(variant: ResourceVariant | null): ResourceVariant | null {
	if (!variant) return null;
	const meta = getManifestFileMeta(variant.path);
	return {
		...variant,
		sizeBytes: variant.sizeBytes ?? meta.sizeBytes,
		pageCount: variant.pageCount ?? meta.pageCount
	};
}

export class CatalogService {
	async getPrograms(role?: string) {
		const showAll = role ? adminControlPlane.canViewDrafts(role) : false;
		return catalogRepository.listPrograms(!showAll);
	}

	async getSemesters(programId: string, role?: string) {
		const onlyPublished = !(role && adminControlPlane.canViewDrafts(role));
		return catalogRepository.listSemesters(programId, onlyPublished);
	}

	async getSubjects(filters: { programId?: string; semester?: number }, role?: string) {
		const onlyPublished = !(role && adminControlPlane.canViewDrafts(role));
		const [list, counts] = await Promise.all([
			catalogRepository.listSubjects({ ...filters, onlyPublished }),
			catalogRepository.getSubjectResourceCounts()
		]);
		return list.map((s) => ({
			...s,
			materialCount: counts.materials.get(s.id) ?? 0,
			blockCount: counts.blocks.get(s.id) ?? 0,
			paperCount: counts.papers.get(s.id) ?? 0,
			paperSessions: counts.paperSessions.get(s.id) ?? [],
			lectureCount: counts.lectures.get(s.id) ?? 0
		}));
	}

	async getSubjectResources(subjectId: string, preferredLang: LanguageCode = LanguageCode.EN, role?: string) {
		const subject = await catalogRepository.findSubjectById(subjectId);
		if (!subject) throw new AppError(404, ErrorCode.NOT_FOUND, "Subject not found");

		const onlyPublished = !(role && adminControlPlane.canViewDrafts(role));
		if (onlyPublished && subject.status !== "PUBLISHED") {
			throw new AppError(403, ErrorCode.FORBIDDEN, "Subject is not published");
		}

		const [materials, papers] = await Promise.all([
			resourceLoader.loadStudyMaterialsBySubject(subjectId, onlyPublished),
			resourceLoader.loadPapersBySubject(subjectId, onlyPublished)
		]);

		return {
			subject,
			materials: materials.map((m) => ({
				id: m.id,
				title: m.title,
				groupName: m.groupName,
				preferredVariant: enrichVariant(m.getVariant(preferredLang)),
				variants: m.variants,
				availableLanguages: m.listLanguages()
			})),
			papers: papers.map((p) => ({
				id: p.id,
				title: p.title,
				session: p.session,
				previewPath: p.previewPath,
				preferredVariant: enrichVariant(p.resource.getVariant(preferredLang)),
				variants: p.resource.variants,
				availableLanguages: p.resource.listLanguages()
			}))
		};
	}
}

export const catalogService = new CatalogService();
