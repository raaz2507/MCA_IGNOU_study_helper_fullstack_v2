from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from ..domain.models import PageExtractionResult


@dataclass(frozen=True)
class ExtractionContext:
    """Context passed to a VisionExtractor for a single page."""

    program_code: str
    subject_code: str
    page_index: int
    total_pages: int
    previous_q_num: str | None = None


class VisionExtractor(ABC):
    """Abstract base class for Vision-based exam page extractors (Strategy Pattern)."""

    @abstractmethod
    def extract_page(self, image_path: Path, context: ExtractionContext) -> PageExtractionResult:
        """Extract structured questions and diagrams from a single rendered PDF page image."""
        raise NotImplementedError

    def extract_page_from_text(self, plain_text: str, context: ExtractionContext) -> PageExtractionResult:
        """Optional fast path for clean 1-column text pages without sending an image."""
        raise NotImplementedError
