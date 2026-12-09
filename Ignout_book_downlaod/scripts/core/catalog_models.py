from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(slots=True)
class PdfEntry:
    """In-memory representation of a single downloadable PDF."""

    program: str
    semester: str
    course_code: str
    course_title: str
    block_title: str
    unit_title: str
    filename: str
    pdf_url: str
    relative_path: str


@dataclass(slots=True)
class ProgramConfig:
    """Configuration for a single IGNOU program module."""

    key: str
    program_folder: str
    display_name: str
    root_handle: str
    catalog_file: str
    expected_courses: list[str] = field(default_factory=list)


@dataclass(slots=True)
class DownloadStats:
    """Summary counters for a download run."""

    total: int = 0
    downloaded: int = 0
    skipped: int = 0
    failed: int = 0
    errors: list[dict[str, str]] = field(default_factory=list)
