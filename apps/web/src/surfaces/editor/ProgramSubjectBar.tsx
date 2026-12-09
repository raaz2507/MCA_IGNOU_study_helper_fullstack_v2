import { useEffect, useState } from "react";
import { api } from "../../core/api.js";

export interface DbProgramOption {
	id: string;
	code: string;
	title: string;
}

export interface DbSubjectOption {
	id: string;
	programId: string;
	code: string;
	title: string;
	semester: number;
}

export interface ProgramSubjectSelection {
	programId: string;
	programCode: string;
	subjectId: string;
	subjectCode: string;
	subjectTitle: string;
}

interface ProgramSubjectBarProps {
	layout?: "inline" | "stack";
	preferredSubjectCode?: string;
	subjectSuffix?: (subjectCode: string) => string | undefined;
	onSelect: (selection: ProgramSubjectSelection) => void;
}

export function ProgramSubjectBar({
	layout = "inline",
	preferredSubjectCode,
	subjectSuffix,
	onSelect
}: ProgramSubjectBarProps) {
	const [programs, setPrograms] = useState<DbProgramOption[]>([]);
	const [programId, setProgramId] = useState("");
	const [subjects, setSubjects] = useState<DbSubjectOption[]>([]);
	const [subjectId, setSubjectId] = useState("");

	async function loadSubjectsForProgram(nextProg: DbProgramOption, preferCode?: string) {
		setProgramId(nextProg.id);
		const res = await api.get<{ subjects: DbSubjectOption[] }>(
			`/api/admin/academic/subjects?programId=${encodeURIComponent(nextProg.id)}`
		);
		const list = res.subjects ?? [];
		setSubjects(list);
		const picked =
			(preferCode ? list.find((s) => s.code.toUpperCase() === preferCode.toUpperCase()) : undefined) ?? list[0];
		if (picked) {
			setSubjectId(picked.id);
			onSelect({
				programId: nextProg.id,
				programCode: nextProg.code,
				subjectId: picked.id,
				subjectCode: picked.code,
				subjectTitle: picked.title
			});
		} else {
			setSubjectId("");
			onSelect({
				programId: nextProg.id,
				programCode: nextProg.code,
				subjectId: "",
				subjectCode: "",
				subjectTitle: ""
			});
		}
	}

	useEffect(() => {
		let cancelled = false;
		void api
			.get<{ programs: DbProgramOption[] }>("/api/admin/academic/programs")
			.then(async (res) => {
				if (cancelled) return;
				const list = res.programs ?? [];
				setPrograms(list);
				if (list[0]) {
					await loadSubjectsForProgram(list[0], preferredSubjectCode);
				}
			})
			.catch(() => {
				if (!cancelled) setPrograms([]);
			});
		return () => {
			cancelled = true;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	function handleProgramChange(nextPid: string) {
		const prog = programs.find((p) => p.id === nextPid);
		if (!prog) return;
		void loadSubjectsForProgram(prog);
	}

	function handleSubjectChange(nextSid: string) {
		setSubjectId(nextSid);
		const prog = programs.find((p) => p.id === programId);
		const subj = subjects.find((s) => s.id === nextSid);
		if (!prog || !subj) return;
		onSelect({
			programId: prog.id,
			programCode: prog.code,
			subjectId: subj.id,
			subjectCode: subj.code,
			subjectTitle: subj.title
		});
	}

	if (layout === "stack") {
		return (
			<div className="gp-stack-sm">
				<label className="gp-label">
					Program
					<select
						className="gp-select"
						value={programId}
						onChange={(e) => handleProgramChange(e.target.value)}
					>
						{programs.map((p) => (
							<option key={p.id} value={p.id}>
								{p.code} — {p.title}
							</option>
						))}
					</select>
				</label>
				<label className="gp-label">
					Subject
					<select
						className="gp-select"
						value={subjectId}
						onChange={(e) => handleSubjectChange(e.target.value)}
					>
						{subjects.map((s) => {
							const extra = subjectSuffix?.(s.code);
							return (
								<option key={s.id} value={s.id}>
									Sem {s.semester} • {s.code} — {s.title}
									{extra ? ` ${extra}` : ""}
								</option>
							);
						})}
					</select>
				</label>
			</div>
		);
	}

	return (
		<>
			<label className="gp-row gp-ed-select-label">
				<strong>Program:</strong>
				<select
					className="gp-input gp-ed-select"
					value={programId}
					onChange={(e) => handleProgramChange(e.target.value)}
				>
					{programs.map((p) => (
						<option key={p.id} value={p.id}>
							{p.code}
						</option>
					))}
				</select>
			</label>
			<label className="gp-row gp-ed-select-label">
				<strong>Subject:</strong>
				<select
					className="gp-input gp-ed-select"
					value={subjectId}
					onChange={(e) => handleSubjectChange(e.target.value)}
				>
					{subjects.map((s) => {
						const extra = subjectSuffix?.(s.code);
						return (
							<option key={s.id} value={s.id}>
								{s.code} — {s.title}
								{extra ? ` ${extra}` : ""}
							</option>
						);
					})}
				</select>
			</label>
		</>
	);
}
