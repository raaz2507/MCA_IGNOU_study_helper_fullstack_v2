from dataclasses import dataclass, field
from typing import Optional


@dataclass
class ExtractedMedia:
    id: str
    kind: str  # "svg" | "image" | "table"
    file_name: str
    page_index: int
    y_top: float
    bbox: tuple[float, float, float, float]
    data_bytes: bytes = b""
    headers: list[str] = field(default_factory=list)
    rows: list[list[str]] = field(default_factory=list)


@dataclass
class ExtractedQuestion:
    q_num: str
    question_code: str
    text: str
    marks: Optional[int] = None
    marks_label: Optional[str] = None
    nature: str = "THEORY"
    media: list[ExtractedMedia] = field(default_factory=list)


@dataclass
class PaperDefaults:
    program_title: str
    subject_line: str
    time: str = "3 Hours"
    max_marks: int = 100
    weightage: str = "70%"
    note: str = "Question No. 1 is compulsory. Attempt any three questions from the rest."


@dataclass
class ExtractedPaper:
    id: str
    year: int
    session: str
    month_short: str
    set_code: str
    note: Optional[str] = None
    questions: list[ExtractedQuestion] = field(default_factory=list)
    scanned_pages: list[ExtractedMedia] = field(default_factory=list)
