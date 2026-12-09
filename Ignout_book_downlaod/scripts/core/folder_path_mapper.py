from __future__ import annotations

import re
from pathlib import PurePosixPath
from urllib.parse import unquote


ROMAN_SEMESTER_MAP = {
    "i": "1",
    "ii": "2",
    "iii": "3",
    "iv": "4",
    "v": "5",
    "vi": "6",
    "vii": "7",
    "viii": "8",
}

INVALID_WIN_CHARS = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
COURSE_CODE_RE = re.compile(r"\b([A-Z]{2,5})[-\s_]?(\d{2,3})\b", re.IGNORECASE)
SEMESTER_RE = re.compile(
    r"semester[-\s_]*(viii|vii|vi|iv|v|iii|ii|i|\d+)\b", re.IGNORECASE
)


class PathMapper:
    """Maps eGyanKosh hierarchy metadata into the target local folder structure."""

    def __init__(self, semester_prefix: str = "Sem_") -> None:
        self.semester_prefix = semester_prefix

    @staticmethod
    def sanitize(name: str, max_len: int = 120) -> str:
        decoded = unquote(name)
        cleaned = INVALID_WIN_CHARS.sub(" ", decoded)
        cleaned = re.sub(r"\s+", "_", cleaned.strip())
        cleaned = re.sub(r"_+", "_", cleaned).strip("._")
        if len(cleaned) > max_len:
            cleaned = cleaned[:max_len].rstrip("._")
        return cleaned or "Untitled"

    def normalize_semester(self, text: str) -> str:
        match = SEMESTER_RE.search(text)
        if not match:
            return ""
        raw = match.group(1).lower()
        num = ROMAN_SEMESTER_MAP.get(raw, raw)
        return f"{self.semester_prefix}{num}"

    @staticmethod
    def extract_course_code(text: str) -> str:
        match = COURSE_CODE_RE.search(text)
        if not match:
            return ""
        prefix, digits = match.group(1).upper(), match.group(2)
        return f"{prefix}_{digits}"

    def build_entry_metadata(
        self,
        program_folder: str,
        hierarchy: list[str],
        item_title: str,
        bitstream_filename: str,
        total_bitstreams_in_item: int,
    ) -> tuple[str, str, str, str, str, str]:
        """Returns (semester, course_code, course_title, block_title, unit_title, relative_path)."""
        # Find where the program node sits in hierarchy, take nodes after it
        rel_nodes = self._nodes_after_program(program_folder, hierarchy)

        joined_lower = " ".join(rel_nodes + [item_title]).lower()
        if "programme guide" in joined_lower or "program guide" in joined_lower:
            filename = self._build_pdf_filename(
                item_title, bitstream_filename, total_bitstreams_in_item
            )
            rel_path = str(PurePosixPath(program_folder) / "program_guide" / filename)
            return ("program_guide", "PROGRAM_GUIDE", "Programme Guide", "", item_title, rel_path)

        semester = ""
        course_title = ""
        course_code = ""
        block_title = ""

        for node in rel_nodes:
            if not semester:
                sem = self.normalize_semester(node)
                if sem:
                    semester = sem
                    continue
            if not course_code:
                code = self.extract_course_code(node)
                if code:
                    course_code = code
                    course_title = self.sanitize(node)
                    continue
            if not block_title:
                block_title = self.sanitize(node)

        if not semester:
            semester = "General"
        if not course_code:
            course_code = self.extract_course_code(item_title) or "GENERAL"
        if not course_title:
            course_title = self.sanitize(course_code.replace("_", "-"))

        filename = self._build_pdf_filename(
            item_title, bitstream_filename, total_bitstreams_in_item
        )

        parts = [program_folder, semester, course_code, "study_material", course_title]
        if block_title and block_title.lower() != course_title.lower():
            parts.append(block_title)
        parts.append(filename)

        rel_path = str(PurePosixPath(*parts))
        return (semester, course_code, course_title, block_title, item_title, rel_path)

    def _nodes_after_program(self, program_folder: str, hierarchy: list[str]) -> list[str]:
        prog_token = program_folder.lower().split("_")[0]
        for idx, node in enumerate(hierarchy):
            low = node.lower()
            if prog_token in low and ("mca" in low or "bca" in low or "pgdca" in low):
                return hierarchy[idx + 1 :]
        return hierarchy

    def _build_pdf_filename(
        self, item_title: str, bitstream_filename: str, total_bitstreams_in_item: int
    ) -> str:
        stem_from_file = bitstream_filename.rsplit(".", 1)[0]
        clean_title = self.sanitize(item_title)
        clean_file = self.sanitize(stem_from_file)

        if total_bitstreams_in_item > 1:
            # Multiple PDFs inside one item (e.g. English + Hindi or multiple sections)
            if clean_title.lower() in clean_file.lower():
                return f"{clean_file}.pdf"
            return f"{clean_title} - {clean_file}.pdf"

        # Single PDF: prefer descriptive item title, preserve -hi suffix if present in filename
        is_hindi = clean_file.lower().endswith("-hi") and not clean_title.lower().endswith("-hi")
        suffix = "-hi" if is_hindi else ""
        if clean_title and len(clean_title) >= len(clean_file):
            return f"{clean_title}{suffix}.pdf"
        return f"{clean_file}.pdf"
