from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class SubjectEntry:
    program_code: str
    subject_code: str
    exam_papers_dir: Path
    pdf_files: list[Path]
    semester: str = "Other"


class CatalogScanner:
    """SRP: Dynamically discovers available programs, subjects, and exam PDFs from source_root."""

    def __init__(self, source_root: Path) -> None:
        self.source_root = source_root

    def list_programs(self) -> list[str]:
        if not self.source_root.exists():
            return []
        programs = [
            d.name.upper()
            for d in sorted(self.source_root.iterdir(), key=lambda p: p.name.lower())
            if d.is_dir() and any(d.rglob("exam_papers/*.pdf"))
        ]
        return programs

    def list_subjects(self, program_code: str) -> list[SubjectEntry]:
        if not self.source_root.exists():
            return []
        prog_dir = next(
            (d for d in self.source_root.iterdir() if d.is_dir() and d.name.lower() == program_code.lower()),
            None,
        )
        if not prog_dir:
            return []

        subjects: dict[str, SubjectEntry] = {}
        for ep_dir in sorted(prog_dir.rglob("exam_papers")):
            if not ep_dir.is_dir():
                continue
            pdfs = sorted(ep_dir.glob("*.pdf"))
            if not pdfs:
                continue
            subj_code = ep_dir.parent.name.upper().replace("_", "-")
            sem_raw = ep_dir.parent.parent.name
            semester = sem_raw.replace("_", " ").title() if sem_raw.lower().startswith("sem") else "Other"
            subjects[subj_code] = SubjectEntry(
                program_code=prog_dir.name.upper(),
                subject_code=subj_code,
                exam_papers_dir=ep_dir,
                pdf_files=pdfs,
                semester=semester,
            )
        return sorted(subjects.values(), key=lambda s: (s.semester, s.subject_code))
