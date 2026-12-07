from __future__ import annotations

from collections.abc import Callable
from pathlib import Path

from ..domain.models import PaperCheckpoint, PaperDocument, PaperStatus
from ..processing.paper_assembler import PaperAssembler
from ..storage.checkpoint_store import CheckpointStore
from ..validation.paper_validator import PaperValidator
from .gemini_extractor import GeminiVisionExtractor


class DiagramResolver:
    """SRP: Layer 2 worker that resolves cropped diagrams_raw images via API, updates paper.json, and deletes images."""

    def __init__(
        self,
        extractor: GeminiVisionExtractor,
        store: CheckpointStore,
        validator: PaperValidator,
    ) -> None:
        self.extractor = extractor
        self.store = store
        self.validator = validator

    def resolve_paper(
        self,
        program_code: str,
        subject_code: str,
        paper_id: str,
        log_fn: Callable[[str], None] | None = None,
    ) -> int:
        doc = self.store.load_paper_document(program_code, subject_code, paper_id)
        if not doc:
            return 0

        pdir = self.store.paper_dir(program_code, subject_code, paper_id)
        resolved_count = 0

        # Map diagramId -> question_text for context
        q_context: dict[str, str] = {}
        for q in doc.questions:
            for ref in q.media_refs:
                q_context[ref["diagramId"]] = q.question_text

        for did, payload in list(doc.diagrams.items()):
            if payload.get("kind") != "image":
                continue
            rel_file = payload.get("file", "")
            img_path = pdir / rel_file
            if not img_path.exists():
                continue
            if log_fn:
                log_fn(f"  Resolving {did} ({img_path.name}) via Gemini API...")
            spec = self.extractor.extract_diagram(img_path, q_context.get(did, ""))
            new_payload = PaperAssembler.normalize_diagram_payload(spec.to_qbank_diagram_payload())
            doc.diagrams[did] = new_payload
            resolved_count += 1
            # Delete temporary cropped image after successful conversion
            img_path.unlink(missing_ok=True)

        # Remove diagrams_raw folder if empty
        raw_dir = pdir / "diagrams_raw"
        if raw_dir.exists() and not any(raw_dir.iterdir()):
            raw_dir.rmdir()

        if resolved_count > 0:
            report = self.validator.validate(doc)
            self.store.save_paper_document(doc)
            cp = self.store.load_checkpoint(program_code, subject_code, paper_id) or PaperCheckpoint(
                paper_id=paper_id,
                pdf_path=doc.source_pdf,
                page_count=len(doc.page_images),
            )
            cp.validation = report
            cp.status = PaperStatus.VALIDATED if report.is_valid else PaperStatus.EXTRACTED
            self.store.save_checkpoint(program_code, subject_code, cp)

        return resolved_count
