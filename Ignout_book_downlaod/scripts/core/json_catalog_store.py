from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from typing import Any

from .catalog_models import PdfEntry, ProgramConfig


class CatalogStore:
    """Handles reading and writing hierarchical JSON catalog and config files."""

    def __init__(self, data_dir: Path, config_dir: Path | None = None) -> None:
        self.data_dir = data_dir
        self.config_dir = config_dir or data_dir
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.config_dir.mkdir(parents=True, exist_ok=True)

    def load_config(self, config_filename: str = "programs_config.json") -> dict[str, Any]:
        path = self.config_dir / config_filename
        with path.open("r", encoding="utf-8") as fh:
            return json.load(fh)

    def get_program_config(self, program_key: str) -> tuple[dict[str, Any], ProgramConfig]:
        raw = self.load_config()
        programs = raw.get("programs", {})
        if program_key not in programs:
            available = ", ".join(sorted(programs.keys()))
            raise KeyError(f"Unknown program '{program_key}'. Available: {available}")
        p = programs[program_key]
        cfg = ProgramConfig(
            key=program_key,
            program_folder=p["program_folder"],
            display_name=p["display_name"],
            root_handle=p["root_handle"],
            catalog_file=p["catalog_file"],
            expected_courses=p.get("expected_courses", []),
        )
        return raw, cfg

    def save_catalog(
        self, program_cfg: ProgramConfig, entries: list[PdfEntry]
    ) -> Path:
        out_path = self.data_dir / program_cfg.catalog_file
        program_guide: list[dict[str, str]] = []
        semesters: dict[str, dict[str, dict[str, Any]]] = {}

        for entry in entries:
            item_obj = {
                "title": entry.unit_title,
                "filename": entry.filename,
                "url": entry.pdf_url,
            }
            if entry.semester == "program_guide":
                program_guide.append(item_obj)
                continue

            sem_bucket = semesters.setdefault(entry.semester, {})
            course_bucket = sem_bucket.setdefault(
                entry.course_code,
                {
                    "title": entry.course_title,
                    "study_material": {},
                },
            )
            sm = course_bucket["study_material"]
            if entry.block_title:
                if isinstance(sm, list):
                    # Convert list to dict if mixed blocks and root items ever occur
                    sm = {"_root": sm}
                    course_bucket["study_material"] = sm
                sm.setdefault(entry.block_title, []).append(item_obj)
            else:
                if isinstance(sm, dict) and not sm:
                    course_bucket["study_material"] = [item_obj]
                elif isinstance(sm, list):
                    sm.append(item_obj)
                else:
                    sm.setdefault("_root", []).append(item_obj)

        # Sort semesters, courses, blocks, and units cleanly
        sorted_semesters = {
            sem: {
                code: sem_courses[code]
                for code in sorted(sem_courses.keys())
            }
            for sem, sem_courses in sorted(semesters.items())
        }

        payload = {
            "program": program_cfg.program_folder,
            "display_name": program_cfg.display_name,
            "root_handle": program_cfg.root_handle,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "total_pdfs": len(entries),
            "program_guide": program_guide,
            "semesters": sorted_semesters,
        }
        with out_path.open("w", encoding="utf-8") as fh:
            json.dump(payload, fh, indent=2, ensure_ascii=False)
        return out_path

    def load_catalog(self, catalog_filename: str) -> list[PdfEntry]:
        path = self.data_dir / catalog_filename
        with path.open("r", encoding="utf-8") as fh:
            data = json.load(fh)

        program = data["program"]
        entries: list[PdfEntry] = []

        for item in data.get("program_guide", []):
            rel = str(PurePosixPath(program) / "program_guide" / item["filename"])
            entries.append(
                PdfEntry(
                    program=program,
                    semester="program_guide",
                    course_code="PROGRAM_GUIDE",
                    course_title="Programme Guide",
                    block_title="",
                    unit_title=item["title"],
                    filename=item["filename"],
                    pdf_url=item["url"],
                    relative_path=rel,
                )
            )

        for sem, courses in data.get("semesters", {}).items():
            for code, course_obj in courses.items():
                course_title = course_obj["title"]
                sm = course_obj.get("study_material", {})

                if isinstance(sm, list):
                    for item in sm:
                        rel = str(
                            PurePosixPath(program)
                            / sem
                            / code
                            / "study_material"
                            / course_title
                            / item["filename"]
                        )
                        entries.append(
                            PdfEntry(
                                program=program,
                                semester=sem,
                                course_code=code,
                                course_title=course_title,
                                block_title="",
                                unit_title=item["title"],
                                filename=item["filename"],
                                pdf_url=item["url"],
                                relative_path=rel,
                            )
                        )
                elif isinstance(sm, dict):
                    for block_title, items in sm.items():
                        for item in items:
                            parts = [program, sem, code, "study_material", course_title]
                            if block_title != "_root":
                                parts.append(block_title)
                            parts.append(item["filename"])
                            rel = str(PurePosixPath(*parts))
                            entries.append(
                                PdfEntry(
                                    program=program,
                                    semester=sem,
                                    course_code=code,
                                    course_title=course_title,
                                    block_title="" if block_title == "_root" else block_title,
                                    unit_title=item["title"],
                                    filename=item["filename"],
                                    pdf_url=item["url"],
                                    relative_path=rel,
                                )
                            )

        return entries
