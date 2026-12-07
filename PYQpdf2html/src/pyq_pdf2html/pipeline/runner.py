from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from rich.console import Console

from ..config import Settings
from ..domain.models import PageExtractionResult, PaperCheckpoint, PaperDocument, PaperStatus
from ..export import QBankExporter
from ..extraction import ExtractionContext, VisionExtractor
from ..processing import PaperAssembler
from ..rendering import PdfPageRenderer
from ..storage import CheckpointStore
from ..validation import PaperValidator


class ConversionPipeline:
    """SRP: Orchestrates PDF rendering, Vision extraction, assembly, validation, checkpointing, and export."""

    def __init__(
        self,
        settings: Settings,
        renderer: PdfPageRenderer,
        extractor: VisionExtractor | None,
        assembler: PaperAssembler,
        validator: PaperValidator,
        store: CheckpointStore,
        exporter: QBankExporter,
        console: Console | None = None,
        log_fn: Callable[[str], None] | None = None,
        page_progress_fn: Callable[[int, int], None] | None = None,
    ) -> None:
        self.settings = settings
        self.renderer = renderer
        self.extractor = extractor
        self.assembler = assembler
        self.validator = validator
        self.store = store
        self.exporter = exporter
        self.console = console or Console()
        self.log_fn = log_fn
        self.page_progress_fn = page_progress_fn

    def _log(self, msg: str) -> None:
        if self.log_fn is not None:
            self.log_fn(msg)
        else:
            self.console.print(msg)

    def discover_pdfs(self, program_code: str, subject_code: str, paper_filter: str | None = None) -> list[Path]:
        pdf_dir = self.settings.resolve_subject_pdf_dir(program_code, subject_code)
        if not pdf_dir or not pdf_dir.exists():
            raise FileNotFoundError(
                f"Could not locate exam_papers/ for {program_code} / {subject_code} under {self.settings.source_root}"
            )
        pdfs = sorted(pdf_dir.glob("*.pdf"))
        if paper_filter:
            needle = paper_filter.lower().replace("-", "").replace("_", "")
            pdfs = [
                p for p in pdfs
                if needle in p.stem.lower().replace("-", "").replace("_", "")
            ]
        return pdfs

    def process_pdf(self, program_code: str, subject_code: str, pdf_path: Path, force: bool = False) -> PaperDocument:
        if self.extractor is None:
            raise RuntimeError("VisionExtractor is not configured. Check GEMINI_API_KEY in .env.")

        paper_id, _, _, _, _ = self.assembler.build_paper_id_and_set(subject_code, pdf_path.stem)

        pages_dir = self.store.pages_dir(program_code, subject_code, paper_id)
        profiles = self.renderer.analyze_and_render(pdf_path, pages_dir)
        page_images = [p.image_path for p in profiles]
        total_pages = len(profiles)

        cp = self.store.load_checkpoint(program_code, subject_code, paper_id) or PaperCheckpoint(
            paper_id=paper_id,
            pdf_path=str(pdf_path),
            page_count=total_pages,
        )
        cp.page_count = total_pages

        page_results: list[PageExtractionResult] = []
        prev_q_num: str | None = None

        for idx, prof in enumerate(profiles):
            if self.page_progress_fn is not None:
                self.page_progress_fn(idx + 1, total_pages)
            cached = None if force else self.store.load_page_result(program_code, subject_code, paper_id, idx)
            if cached is not None:
                self._log(f"  Page {idx + 1}/{total_pages}: loaded from cache")
                result = cached
            else:
                mode_label = "WEBP VISION" if prof.needs_vision else "TEXT-ONLY (0 image tokens)"
                self._log(f"  Page {idx + 1}/{total_pages}: extracting [{mode_label}]...")
                try:
                    ctx = ExtractionContext(
                        program_code=program_code.upper(),
                        subject_code=subject_code.upper(),
                        page_index=idx,
                        total_pages=total_pages,
                        previous_q_num=prev_q_num,
                    )
                    if prof.needs_vision:
                        result = self.extractor.extract_page(prof.image_path, ctx)
                    else:
                        result = self.extractor.extract_page_from_text(prof.plain_text, ctx)
                    self.store.save_page_result(program_code, subject_code, paper_id, result)
                except Exception as exc:  # noqa: BLE001
                    cp.status = PaperStatus.FAILED
                    cp.last_error = str(exc)
                    self.store.save_checkpoint(program_code, subject_code, cp)
                    raise

            page_results.append(result)
            if idx not in cp.completed_pages:
                cp.completed_pages.append(idx)
            if result.questions:
                prev_q_num = result.questions[-1].q_num
            self.store.save_checkpoint(program_code, subject_code, cp)

        doc = self.assembler.assemble(
            program_code=program_code,
            subject_code=subject_code,
            pdf_path=pdf_path,
            page_images=page_images,
            pages=page_results,
        )
        report = self.validator.validate(doc)
        cp.validation = report
        cp.status = PaperStatus.VALIDATED if report.is_valid else PaperStatus.EXTRACTED
        cp.last_error = None
        self.store.save_paper_document(doc)
        self.store.save_checkpoint(program_code, subject_code, cp)
        return doc

    def export_subject(self, program_code: str, subject_code: str, paper_id: str | None = None) -> dict:
        docs = self.store.list_paper_documents(program_code, subject_code)
        if paper_id:
            docs = [d for d in docs if d.paper_id == paper_id]
        if not docs:
            raise FileNotFoundError(f"No processed papers found in workspace for {program_code}/{subject_code}")
        summary = self.exporter.export_documents(self.settings.qbank_root, docs)
        for d in docs:
            cp = self.store.load_checkpoint(program_code, subject_code, d.paper_id)
            if cp:
                cp.status = PaperStatus.EXPORTED
                self.store.save_checkpoint(program_code, subject_code, cp)
        return summary
