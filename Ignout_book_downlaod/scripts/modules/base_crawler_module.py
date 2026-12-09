from __future__ import annotations

from abc import ABC, abstractmethod

from core.catalog_models import PdfEntry, ProgramConfig


class BaseCrawlerModule(ABC):
    """Abstract base class for program/source-specific crawler modules (MCA, BCA, PGDCA, etc.)."""

    def __init__(self, config: ProgramConfig) -> None:
        self.config = config

    @abstractmethod
    def collect(self) -> list[PdfEntry]:
        """Crawl the source and return normalized PdfEntry items."""
        raise NotImplementedError
