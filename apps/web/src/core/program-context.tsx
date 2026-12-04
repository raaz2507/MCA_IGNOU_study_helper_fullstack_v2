import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { studyDataService, type ProgramItem } from "./study-data.service.js";

interface ProgramContextValue {
	programs: ProgramItem[];
	selectedProgramId: string;
	selectedProgram: ProgramItem | null;
	setSelectedProgramId: (id: string) => void;
}

const STORAGE_KEY = "gyanpath_selected_program_id";
const ProgramContext = createContext<ProgramContextValue | null>(null);

export function ProgramProvider({ children }: { children: ReactNode }) {
	const [programs, setPrograms] = useState<ProgramItem[]>([]);
	const [selectedProgramId, setSelectedIdState] = useState<string>(() => localStorage.getItem(STORAGE_KEY) || "");

	function setSelectedProgramId(id: string) {
		setSelectedIdState(id);
		localStorage.setItem(STORAGE_KEY, id);
	}

	useEffect(() => {
		void studyDataService.getPrograms().then((list) => {
			setPrograms(list);
			const activeList = list.filter((p) => (p.visibility ?? "ACTIVE") === "ACTIVE");
			if (activeList.length > 0 && !activeList.some((p) => p.id === selectedProgramId)) {
				setSelectedProgramId(activeList[0]!.id);
			} else if (list.length > 0 && !list.some((p) => p.id === selectedProgramId)) {
				setSelectedProgramId(list[0]!.id);
			}
		});
	}, []);

	const activePrograms = programs.filter((p) => (p.visibility ?? "ACTIVE") === "ACTIVE");
	const selectedProgram =
		activePrograms.find((p) => p.id === selectedProgramId) ??
		activePrograms[0] ??
		programs.find((p) => p.id === selectedProgramId) ??
		programs[0] ??
		null;

	return (
		<ProgramContext.Provider
			value={{ programs, selectedProgramId: selectedProgram?.id ?? "", selectedProgram, setSelectedProgramId }}
		>
			{children}
		</ProgramContext.Provider>
	);
}

export function useProgram() {
	const ctx = useContext(ProgramContext);
	if (!ctx) throw new Error("useProgram must be used inside ProgramProvider");
	return ctx;
}
