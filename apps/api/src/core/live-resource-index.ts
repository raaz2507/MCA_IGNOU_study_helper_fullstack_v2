import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type { LanguageCode, ResourceVariant } from "@gyanpath/shared";
import { env } from "../config/env.js";

export interface LiveMaterialEntry {
	id: string;
	title: string;
	groupName: string;
	isBlockBundle: boolean;
	variants: Partial<Record<LanguageCode, ResourceVariant>>;
}

export interface LivePaperEntry {
	id: string;
	title: string;
	session: string;
	variants: Partial<Record<LanguageCode, ResourceVariant>>;
}

export interface LiveProgramEntry {
	id: string;
	code: string;
	title: string;
	totalSemesters: number;
	folderName: string;
	programGuidePath: string | null;
	semesters: Set<number>;
}

export interface LiveSubjectEntry {
	id: string;
	programId: string;
	programCode: string;
	code: string;
	title: string;
	semester: number;
	type: "THEORY" | "PRACTICAL" | "PROJECT";
	folderPath: string;
}

interface SubjectIndexBucket {
	subject: LiveSubjectEntry;
	materials: LiveMaterialEntry[];
	papers: LivePaperEntry[];
	blockNames: Set<string>;
	paperSessions: Set<string>;
}

export class LiveResourceIndex {
	private static readonly KNOWN_PROGRAM_TITLES: Record<string, string> = {
		mca_new: "Master of Computer Applications",
		bca_new: "Bachelor of Computer Applications",
		pgdca_new: "Post Graduate Diploma in Computer Applications"
	};

	private cache = new Map<string, SubjectIndexBucket>();
	private programsMap = new Map<string, LiveProgramEntry>();
	private subjectByIdMap = new Map<string, SubjectIndexBucket>();
	private scanPromise: Promise<void> | null = null;
	private watcher: fs.FSWatcher | null = null;
	private watchedRoot: string | null = null;
	private invalidateTimer: NodeJS.Timeout | null = null;

	private static normalizeCode(raw: string): string {
		return raw.trim().toLowerCase().replace(/[\s_]+/g, "-");
	}

	private static formatSubjectCode(raw: string): string {
		return raw.trim().replace(/_/g, "-").toUpperCase();
	}

	private static makeProgramId(programCode: string): string {
		return `prog-${programCode.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
	}

	private static makeSubjectId(subjectCode: string): string {
		return `subj-${subjectCode.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
	}

	private static cleanLabel(raw: string): string {
		return raw.replace(/_/g, " ").replace(/\s+/g, " ").trim();
	}

	private static parseSemesterNumber(semFolder: string): number {
		const match = semFolder.match(/(\d+)/);
		return match ? Number(match[1]) : 1;
	}

	private static detectSubjectType(code: string, title: string): "THEORY" | "PRACTICAL" | "PROJECT" {
		const upper = code.toUpperCase();
		if (upper.includes("P-") || /PROJECT/i.test(title)) {
			return "PROJECT";
		}
		if (upper.includes("L-") || /LAB|PRACTICAL/i.test(title)) {
			return "PRACTICAL";
		}
		return "THEORY";
	}

	private static extractSubjectTitleFromCourseFolder(courseFolder: string, subjectCode: string): string {
		const cleaned = LiveResourceIndex.cleanLabel(courseFolder);
		const escaped = subjectCode.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/-/g, "[-_\\s]*");
		const stripped = cleaned.replace(new RegExp(`^${escaped}\\s*[:\\-–]?\\s*`, "i"), "").trim();
		return stripped || cleaned || subjectCode;
	}

	private static extractLangAndBaseName(fileName: string): { lang: LanguageCode; baseName: string } {
		const withoutExt = fileName.replace(/\.pdf$/i, "");
		const hiMatch = withoutExt.match(/^(.*?)(?:[-_]hi)$/i);
		if (hiMatch && hiMatch[1]) {
			return { lang: "hi" as LanguageCode, baseName: hiMatch[1] };
		}
		return { lang: "en" as LanguageCode, baseName: withoutExt };
	}

	private static extractUnitSortOrder(title: string, isBlockBundle: boolean): number {
		if (isBlockBundle) return -1;
		const unitMatch = title.match(/\bUnit[-\s_]*(\d+)\b/i);
		if (unitMatch) return Number(unitMatch[1]);
		return 9999;
	}

	private static extractSessionFromPaperName(baseName: string): string {
		const match = baseName.match(
			/(?:^|[^a-zA-Z0-9])(20\d{2})[\s_-]*(June|Jun|Dec|December)(?:$|[^a-zA-Z0-9])|(?:^|[^a-zA-Z0-9])(June|Jun|Dec|December)[\s_-]*(20\d{2})(?:$|[^a-zA-Z0-9])/i
		);
		const setMatch = baseName.match(/(?:^|[^a-zA-Z0-9])Set[\s_-]*(\d+)(?:$|[^a-zA-Z0-9])/i);
		const setSuffix = setMatch ? ` (Set-${setMatch[1]})` : "";
		if (match) {
			const year = match[1] || match[4];
			const rawMonth = (match[2] || match[3] || "").toLowerCase();
			const month = rawMonth.startsWith("jun") ? "June" : "Dec";
			return `${year} ${month}${setSuffix}`;
		}
		return setMatch ? `Set-${setMatch[1]}` : "General";
	}

	private static formatBlockGroupName(relSegmentsAfterMaterial: string[]): string {
		const blockSeg = relSegmentsAfterMaterial.find((seg) => /^Block[-_\s]*\d+/i.test(seg));
		if (blockSeg) {
			return LiveResourceIndex.cleanLabel(blockSeg);
		}
		if (relSegmentsAfterMaterial.length >= 2) {
			return LiveResourceIndex.cleanLabel(relSegmentsAfterMaterial[relSegmentsAfterMaterial.length - 2]!);
		}
		return "Study Material";
	}

	private async walkPdfFiles(dir: string): Promise<Array<{ fullPath: string; sizeBytes: number }>> {
		const results: Array<{ fullPath: string; sizeBytes: number }> = [];
		const stack = [dir];

		while (stack.length > 0) {
			const current = stack.pop()!;
			let entries: fs.Dirent[];
			try {
				entries = await fsp.readdir(current, { withFileTypes: true });
			} catch {
				continue;
			}
			for (const entry of entries) {
				if (entry.name.startsWith(".")) continue;
				const fullPath = path.join(current, entry.name);
				if (entry.isDirectory()) {
					stack.push(fullPath);
				} else if (entry.isFile() && entry.name.toLowerCase().endsWith(".pdf")) {
					try {
						const stat = await fsp.stat(fullPath);
						results.push({ fullPath, sizeBytes: stat.size });
					} catch {
						// Ignore transient file read errors
					}
				}
			}
		}

		return results;
	}

	isLocalMode(): boolean {
		const baseUrl = env.pdfResourceBaseUrl;
		if (!baseUrl || /^https?:\/\//i.test(baseUrl)) return false;
		const resolved = path.resolve(baseUrl);
		try {
			return fs.existsSync(resolved) && fs.statSync(resolved).isDirectory();
		} catch {
			return false;
		}
	}

	invalidate(): void {
		this.cache.clear();
		this.programsMap.clear();
		this.subjectByIdMap.clear();
		this.scanPromise = null;
	}

	private ensureWatcher(rootDir: string): void {
		if (this.watcher && this.watchedRoot === rootDir) return;
		this.watcher?.close();
		this.watchedRoot = rootDir;
		try {
			this.watcher = fs.watch(rootDir, { recursive: true }, () => {
				if (this.invalidateTimer) clearTimeout(this.invalidateTimer);
				this.invalidateTimer = setTimeout(() => {
					this.invalidate();
				}, 400);
			});
			this.watcher.unref();
		} catch {
			this.watcher = null;
		}
	}

	private async ensureIndexed(): Promise<void> {
		if (!this.isLocalMode()) return;
		const rootDir = path.resolve(env.pdfResourceBaseUrl);
		this.ensureWatcher(rootDir);

		if (this.cache.size > 0 || this.programsMap.size > 0) return;
		if (!this.scanPromise) {
			this.scanPromise = this.scanLocalRoot(rootDir).finally(() => {
				this.scanPromise = null;
			});
		}
		await this.scanPromise;
	}

	private async scanLocalRoot(rootDir: string): Promise<void> {
		const files = await this.walkPdfFiles(rootDir);
		const nextCache = new Map<string, SubjectIndexBucket>();
		const nextPrograms = new Map<string, LiveProgramEntry>();
		const nextById = new Map<string, SubjectIndexBucket>();
		const materialLookup = new Map<string, LiveMaterialEntry>();
		const paperLookup = new Map<string, LivePaperEntry>();

		for (const { fullPath, sizeBytes } of files) {
			const relPath = path.relative(rootDir, fullPath).split(path.sep).join("/");
			const parts = relPath.split("/");
			if (parts.length < 3) continue;

			const programFolder = parts[0]!;
			const programKey = programFolder.toLowerCase();
			const programId = LiveResourceIndex.makeProgramId(programFolder);

			if (parts.length === 3 && parts[1]!.toLowerCase() === "program_guide") {
				let prog = nextPrograms.get(programKey);
				if (!prog) {
					prog = {
						id: programId,
						code: programFolder.toUpperCase(),
						title: LiveResourceIndex.KNOWN_PROGRAM_TITLES[programKey] ?? LiveResourceIndex.cleanLabel(programFolder),
						totalSemesters: 0,
						folderName: programFolder,
						programGuidePath: relPath,
						semesters: new Set()
					};
					nextPrograms.set(programKey, prog);
				} else if (!prog.programGuidePath || /^programme_guide\.pdf$/i.test(parts[2]!)) {
					prog.programGuidePath = relPath;
				}
				continue;
			}

			if (parts.length < 4) continue;

			const semFolder = parts[1]!;
			const subjectFolder = parts[2]!;
			const sectionFolder = parts[3]!.toLowerCase();
			const semester = LiveResourceIndex.parseSemesterNumber(semFolder);

			let prog = nextPrograms.get(programKey);
			if (!prog) {
				prog = {
					id: programId,
					code: programFolder.toUpperCase(),
					title: LiveResourceIndex.KNOWN_PROGRAM_TITLES[programKey] ?? LiveResourceIndex.cleanLabel(programFolder),
					totalSemesters: semester,
					folderName: programFolder,
					programGuidePath: null,
					semesters: new Set([semester])
				};
				nextPrograms.set(programKey, prog);
			} else {
				prog.semesters.add(semester);
				if (semester > prog.totalSemesters) prog.totalSemesters = semester;
			}

			const subjectCode = LiveResourceIndex.formatSubjectCode(subjectFolder);
			const subjectId = LiveResourceIndex.makeSubjectId(subjectCode);
			const bucketKey = `${programKey}::${LiveResourceIndex.normalizeCode(subjectFolder)}`;

			let bucket = nextCache.get(bucketKey);
			if (!bucket) {
				const initialTitle =
					sectionFolder === "study_material" && parts.length >= 6
						? LiveResourceIndex.extractSubjectTitleFromCourseFolder(parts[4]!, subjectCode)
						: subjectCode;
				const subject: LiveSubjectEntry = {
					id: subjectId,
					programId,
					programCode: prog.code,
					code: subjectCode,
					title: initialTitle,
					semester,
					type: LiveResourceIndex.detectSubjectType(subjectCode, initialTitle),
					folderPath: `${programFolder}/${semFolder}/${subjectFolder}`
				};
				bucket = {
					subject,
					materials: [],
					papers: [],
					blockNames: new Set(),
					paperSessions: new Set()
				};
				nextCache.set(bucketKey, bucket);
				if (!nextById.has(subjectId)) {
					nextById.set(subjectId, bucket);
				}
			} else if (bucket.subject.title === bucket.subject.code && sectionFolder === "study_material" && parts.length >= 6) {
				const betterTitle = LiveResourceIndex.extractSubjectTitleFromCourseFolder(parts[4]!, subjectCode);
				bucket.subject.title = betterTitle;
				bucket.subject.type = LiveResourceIndex.detectSubjectType(subjectCode, betterTitle);
			}

			const fileName = parts[parts.length - 1]!;
			const { lang, baseName } = LiveResourceIndex.extractLangAndBaseName(fileName);
			const title = LiveResourceIndex.cleanLabel(baseName);
			const variant: ResourceVariant = {
				language: lang,
				path: relPath,
				sizeBytes
			};

			if (sectionFolder === "study_material") {
				const groupName = LiveResourceIndex.formatBlockGroupName(parts.slice(4));
				const isBlockBundle = /^Block[-_\s]*\d+/i.test(baseName);
				const matKey = `${bucketKey}::${groupName.toLowerCase()}::${title.toLowerCase()}`;

				let entry = materialLookup.get(matKey);
				if (!entry) {
					entry = {
						id: `live-mat-${Buffer.from(matKey).toString("base64url").slice(0, 20)}`,
						title,
						groupName,
						isBlockBundle,
						variants: {}
					};
					materialLookup.set(matKey, entry);
					bucket.materials.push(entry);
				}
				if (!entry.variants[lang]) {
					entry.variants[lang] = variant;
				}
				bucket.blockNames.add(groupName);
			} else if (sectionFolder === "exam_papers" || sectionFolder === "question_papers") {
				const session = LiveResourceIndex.extractSessionFromPaperName(baseName);
				const paperKey = `${bucketKey}::${session.toLowerCase()}::${title.toLowerCase()}`;

				let entry = paperLookup.get(paperKey);
				if (!entry) {
					entry = {
						id: `live-paper-${Buffer.from(paperKey).toString("base64url").slice(0, 20)}`,
						title,
						session,
						variants: {}
					};
					paperLookup.set(paperKey, entry);
					bucket.papers.push(entry);
				}
				if (!entry.variants[lang]) {
					entry.variants[lang] = variant;
				}
				if (session !== "General") {
					bucket.paperSessions.add(session);
				}
			}
		}

		for (const bucket of nextCache.values()) {
			bucket.materials.sort((a, b) => {
				const groupCmp = a.groupName.localeCompare(b.groupName, undefined, { numeric: true });
				if (groupCmp !== 0) return groupCmp;
				const orderDiff =
					LiveResourceIndex.extractUnitSortOrder(a.title, a.isBlockBundle) -
					LiveResourceIndex.extractUnitSortOrder(b.title, b.isBlockBundle);
				if (orderDiff !== 0) return orderDiff;
				return a.title.localeCompare(b.title, undefined, { numeric: true });
			});
			bucket.papers.sort((a, b) => b.session.localeCompare(a.session, undefined, { numeric: true }));
		}

		this.cache = nextCache;
		this.programsMap = nextPrograms;
		this.subjectByIdMap = nextById;
	}

	async listPrograms(): Promise<LiveProgramEntry[]> {
		await this.ensureIndexed();
		return Array.from(this.programsMap.values()).sort((a, b) => a.code.localeCompare(b.code));
	}

	async listSemesters(programId: string): Promise<number[]> {
		await this.ensureIndexed();
		for (const prog of this.programsMap.values()) {
			if (prog.id === programId || prog.code.toLowerCase() === programId.toLowerCase()) {
				return Array.from(prog.semesters).sort((a, b) => a - b);
			}
		}
		return [];
	}

	async listSubjects(filters?: { programId?: string; semester?: number }): Promise<LiveSubjectEntry[]> {
		await this.ensureIndexed();
		return Array.from(this.cache.values())
			.map((b) => b.subject)
			.filter((s) => {
				if (filters?.programId && s.programId !== filters.programId) return false;
				if (filters?.semester !== undefined && s.semester !== filters.semester) return false;
				return true;
			})
			.sort((a, b) => a.semester - b.semester || a.code.localeCompare(b.code));
	}

	async findSubjectById(subjectId: string): Promise<LiveSubjectEntry | null> {
		await this.ensureIndexed();
		return this.subjectByIdMap.get(subjectId)?.subject ?? null;
	}

	async getSubjectResources(programCode: string, subjectCode: string): Promise<SubjectIndexBucket | null> {
		if (!this.isLocalMode()) return null;
		await this.ensureIndexed();
		const key = `${programCode.trim().toLowerCase()}::${LiveResourceIndex.normalizeCode(subjectCode)}`;
		return (
			this.cache.get(key) ?? {
				subject: {
					id: LiveResourceIndex.makeSubjectId(subjectCode),
					programId: LiveResourceIndex.makeProgramId(programCode),
					programCode,
					code: subjectCode,
					title: subjectCode,
					semester: 1,
					type: "THEORY",
					folderPath: ""
				},
				materials: [],
				papers: [],
				blockNames: new Set(),
				paperSessions: new Set()
			}
		);
	}
}

export const liveResourceIndex = new LiveResourceIndex();
