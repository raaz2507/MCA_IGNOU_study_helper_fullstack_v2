from __future__ import annotations

from enum import Enum
from typing import Any, Literal
from pydantic import BaseModel, Field


class DiagramKind(str, Enum):
    TABLE = "table"
    GRAPH = "graph"
    TREE = "tree"
    MATRIX = "matrix"
    MATH = "math"
    CIRCUIT = "circuit"


class PaperStatus(str, Enum):
    PENDING = "PENDING"
    EXTRACTED = "EXTRACTED"
    VALIDATED = "VALIDATED"
    EXPORTED = "EXPORTED"
    FAILED = "FAILED"


class GraphNode(BaseModel):
    """Typed node for graph/tree/automata diagrams."""

    id: str
    x: float
    y: float
    label: str | None = None
    initial: bool | None = None
    accepting: bool | None = None
    initialLabel: str | None = None
    goalLabel: str | None = None


class GraphEdge(BaseModel):
    """Typed edge for graph/tree/automata diagrams."""

    source: str = Field(..., description="Source node id")
    target: str = Field(..., description="Target node id")
    weight: str | None = None
    label: str | None = None


class CircuitGate(BaseModel):
    """Typed gate for digital logic circuit diagrams (0-SVG)."""

    id: str
    type: Literal["AND", "OR", "NOT", "NAND", "NOR", "XOR", "XNOR"]
    inputs: list[str]
    output: str | None = None


class TableHeaderCell(BaseModel):
    """Typed header cell supporting native colspan/rowspan for multi-row table headers."""

    text: str
    colspan: int | None = None
    rowspan: int | None = None


class DiagramSpec(BaseModel):
    """Structured 0-SVG representation of a diagram/table/circuit/equation block."""

    local_id: str = Field(default="m1", description="Local placeholder id referenced as {{MEDIA:m1}}")
    kind: DiagramKind
    title: str | None = None
    # Table / Matrix fields
    headers: list[str] | None = None
    headerRows: list[list[TableHeaderCell]] | None = None
    rows: list[list[str]] | None = None
    # Graph / Tree / Automata fields
    directed: bool | None = None
    weighted: bool | None = None
    nodes: list[GraphNode] | None = None
    edges: list[GraphEdge] | None = None
    # Circuit fields
    gates: list[CircuitGate] | None = None
    # Math block field
    text: str | None = None

    def to_qbank_diagram_payload(self) -> dict[str, Any]:
        """Convert to Q-Bank diagrams.json format (omitting local_id)."""
        payload: dict[str, Any] = {"kind": self.kind.value}
        for field_name in ("title", "headers", "rows", "directed", "weighted", "text"):
            val = getattr(self, field_name)
            if val is not None:
                payload[field_name] = val
        if self.headerRows is not None:
            payload["headerRows"] = [
                [c.model_dump(exclude_none=True) for c in row] for row in self.headerRows
            ]
        if self.nodes is not None:
            payload["nodes"] = [n.model_dump(exclude_none=True) for n in self.nodes]
        if self.edges is not None:
            payload["edges"] = [
                {
                    "from": e.source,
                    "to": e.target,
                    **({"weight": e.weight} if e.weight is not None else {}),
                    **({"label": e.label} if e.label is not None else {}),
                }
                for e in self.edges
            ]
        if self.gates is not None:
            payload["gates"] = [g.model_dump(exclude_none=True) for g in self.gates]
        return payload


class ExtractedQuestionItem(BaseModel):
    """Single question or sub-question extracted from a PDF page."""

    q_num: str = Field(..., description="Normalized question number, e.g. '1a', '2b', '3'")
    question_text: str = Field(..., description="Clean question text with $...$ LaTeX and {{MEDIA:m1}}")
    marks: int | None = None
    marks_label: str | None = None
    nature: Literal["THEORY", "NUMERICAL", "CODING", "DIAGRAM"] = "THEORY"
    diagrams: list[DiagramSpec] = Field(default_factory=list)
    continues_next_page: bool = False


class PageExtractionResult(BaseModel):
    """Structured Gemini Vision output for one PDF page."""

    page_index: int = 0
    session: str | None = None
    year: int | None = None
    program_title: str | None = None
    subject_line: str | None = None
    time_allowed: str | None = None
    max_marks: int | None = None
    weightage: str | None = None
    note: str | None = None
    continuation_text: str | None = Field(
        default=None,
        description="Text at the top of this page that continues the last question of the previous page.",
    )
    continuation_marks: int | None = None
    continuation_marks_label: str | None = None
    continuation_diagrams: list[DiagramSpec] = Field(default_factory=list)
    questions: list[ExtractedQuestionItem] = Field(default_factory=list)


class AssembledQuestion(BaseModel):
    """Final question ready for validation and Q-Bank export."""

    q_num: str
    question_code: str
    question_text: str
    marks: int | None = None
    marks_label: str | None = None
    nature: Literal["THEORY", "NUMERICAL", "CODING", "DIAGRAM"] = "THEORY"
    media_refs: list[dict[str, str]] = Field(default_factory=list)


class PaperDocument(BaseModel):
    """Complete assembled exam paper with deduplicated diagrams."""

    paper_id: str
    program_code: str
    subject_code: str
    year: int
    session: str
    month_short: str
    set_code: str = "SET1"
    program_title: str | None = None
    subject_line: str | None = None
    time_allowed: str | None = None
    max_marks: int | None = None
    weightage: str | None = None
    note: str | None = None
    source_pdf: str
    page_images: list[str] = Field(default_factory=list)
    questions: list[AssembledQuestion] = Field(default_factory=list)
    diagrams: dict[str, dict[str, Any]] = Field(default_factory=dict)


class ValidationReport(BaseModel):
    """Zero-token deterministic validation result for a PaperDocument."""

    is_valid: bool
    errors: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class PaperCheckpoint(BaseModel):
    """Persistent state of a single PDF conversion inside workspace/."""

    paper_id: str
    pdf_path: str
    status: PaperStatus = PaperStatus.PENDING
    page_count: int = 0
    completed_pages: list[int] = Field(default_factory=list)
    last_error: str | None = None
    validation: ValidationReport | None = None
