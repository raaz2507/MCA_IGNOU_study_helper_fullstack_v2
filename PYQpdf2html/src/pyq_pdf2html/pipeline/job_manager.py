from __future__ import annotations

import threading
import time
from collections import deque
from pathlib import Path
from typing import Any

from ..config import Settings
from ..domain.models import PaperCheckpoint, PaperStatus
from ..export import QBankExporter
from ..extraction import AcrobatHtmlExtractor, DiagramResolver, GeminiVisionExtractor, LocalPdfExtractor
from ..processing import PaperAssembler
from ..rendering import PdfPageRenderer
from ..storage import CheckpointStore, PromptStore
from ..validation import PaperValidator
from .runner import ConversionPipeline


class JobManager:
    """SRP: Runs selected PDF conversions in a background thread with live logs, progress, and stop support."""

    def __init__(self, settings: Settings, store: CheckpointStore, prompt_store: PromptStore) -> None:
        self.settings = settings
        self.store = store
        self.prompt_store = prompt_store
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None
        self._stop_flag = False
        self._logs: deque[str] = deque(maxlen=400)
        self._state: dict[str, Any] = {
            "running": False,
            "program": None,
            "subject": None,
            "current_paper": None,
            "current_page": 0,
            "total_pages": 0,
            "completed": 0,
            "total": 0,
            "failed": [],
            "last_error": None,
            "api_calls": 0,
            "prompt_tokens": 0,
            "output_tokens": 0,
            "total_tokens": 0,
        }

    def _on_usage(self, prompt_toks: int, out_toks: int, total_toks: int) -> None:
        with self._lock:
            self._state["api_calls"] = self._state.get("api_calls", 0) + 1
            self._state["prompt_tokens"] = self._state.get("prompt_tokens", 0) + prompt_toks
            self._state["output_tokens"] = self._state.get("output_tokens", 0) + out_toks
            self._state["total_tokens"] = self._state.get("total_tokens", 0) + total_toks

    def log(self, msg: str) -> None:
        ts = time.strftime("%H:%M:%S")
        with self._lock:
            self._logs.append(f"[{ts}] {msg}")

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            return {
                **self._state,
                "failed": list(self._state["failed"]),
                "logs": list(self._logs),
            }

    def request_stop(self) -> None:
        with self._lock:
            self._stop_flag = True
        self.log("Stop requested by user — will halt after current step.")

    def start(
        self,
        program_code: str,
        subject_code: str,
        pdf_paths: list[Path],
        force: bool = False,
        mode: str = "local_auto",
        action: str = "extract",
    ) -> bool:
        with self._lock:
            if self._state["running"]:
                return False
            self._stop_flag = False
            self._state.update({
                "running": True,
                "program": program_code,
                "subject": subject_code,
                "current_paper": None,
                "current_page": 0,
                "total_pages": 0,
                "completed": 0,
                "total": len(pdf_paths),
                "failed": [],
                "last_error": None,
            })
            self._logs.clear()

        self._thread = threading.Thread(
            target=self._run_worker,
            args=(program_code, subject_code, pdf_paths, force, mode, action),
            daemon=True,
        )
        self._thread.start()
        return True

    def _run_worker(
        self,
        program_code: str,
        subject_code: str,
        pdf_paths: list[Path],
        force: bool,
        mode: str,
        action: str,
    ) -> None:
        try:
            prompt = self.prompt_store.load()
            assembler = PaperAssembler()
            validator = PaperValidator()
            local_extractor = LocalPdfExtractor(dpi=self.settings.pdf_render_dpi, rules=self.settings.rules)
            acrobat_extractor = AcrobatHtmlExtractor(dpi=self.settings.pdf_render_dpi, rules=self.settings.rules)

            def needs_gemini() -> bool:
                if action == "resolve_diagrams" or mode in ("hybrid_ai", "full_vision"):
                    return True
                return mode == "acrobat_html" and bool(
                    self.settings.gemini_api_key and self.settings.gemini_api_key != "your_google_ai_studio_key_here"
                )

            extractor = (
                GeminiVisionExtractor(
                    api_key=self.settings.gemini_api_key,
                    model=self.settings.gemini_model,
                    rpm_limit=self.settings.rpm_limit,
                    system_prompt=prompt,
                    log_fn=self.log,
                    usage_fn=self._on_usage,
                )
                if needs_gemini()
                else None
            )

            def on_page_progress(page_num: int, total_pages: int) -> None:
                with self._lock:
                    self._state["current_page"] = page_num
                    self._state["total_pages"] = total_pages

            pipeline = ConversionPipeline(
                settings=self.settings,
                renderer=PdfPageRenderer(dpi=self.settings.pdf_render_dpi),
                extractor=extractor,
                assembler=assembler,
                validator=validator,
                store=self.store,
                exporter=QBankExporter(rules=self.settings.rules),
                log_fn=self.log,
                page_progress_fn=on_page_progress,
            )
            self.log(f"Started {action} [{mode}]: {program_code}/{subject_code} ({len(pdf_paths)} PDF(s))")

            for idx, pdf_path in enumerate(pdf_paths, start=1):
                with self._lock:
                    if self._stop_flag:
                        self.log("Batch stopped by user.")
                        break
                    self._state["current_paper"] = pdf_path.name

                self.log(f"[{idx}/{len(pdf_paths)}] {pdf_path.name}...")
                try:
                    if action == "resolve_diagrams":
                        assert extractor is not None
                        pid, _, _, _, _ = assembler.build_paper_id_and_set(subject_code, pdf_path.stem)
                        resolver = DiagramResolver(extractor, self.store, validator)
                        cnt = resolver.resolve_paper(program_code, subject_code, pid, log_fn=self.log)
                        self.log(f"  Resolved & cleaned {cnt} diagram(s) for {pid}")
                    elif mode == "acrobat_html" and acrobat_extractor.find_html_for_pdf(pdf_path):
                        pid, _, _, _, _ = assembler.build_paper_id_and_set(subject_code, pdf_path.stem)
                        pdir = self.store.paper_dir(program_code, subject_code, pid)
                        doc = acrobat_extractor.extract_paper(
                            pdf_path,
                            program_code,
                            subject_code,
                            pdir,
                            gemini_extractor=extractor,
                            log_fn=self.log,
                        )
                        rep = validator.validate(doc)
                        self.store.save_paper_document(doc)
                        cp = PaperCheckpoint(
                            paper_id=doc.paper_id,
                            pdf_path=str(pdf_path),
                            status=PaperStatus.VALIDATED if rep.is_valid else PaperStatus.EXTRACTED,
                            page_count=len(doc.page_images),
                            completed_pages=list(range(len(doc.page_images))),
                            validation=rep,
                        )
                        self.store.save_checkpoint(program_code, subject_code, cp)
                        self.log(f"  [Acrobat HTML] {doc.paper_id}: {len(doc.questions)} Qs, {len(doc.diagrams)} diagram(s) ({cp.status})")
                    elif mode in ("local_auto", "local_1col", "local_2col"):
                        layout = "1col" if mode == "local_1col" else ("2col" if mode == "local_2col" else "auto")
                        pid, _, _, _, _ = assembler.build_paper_id_and_set(subject_code, pdf_path.stem)
                        pdir = self.store.paper_dir(program_code, subject_code, pid)
                        doc = local_extractor.extract_paper(pdf_path, program_code, subject_code, pdir, layout_mode=layout)
                        rep = validator.validate(doc)
                        self.store.save_paper_document(doc)
                        cp = PaperCheckpoint(
                            paper_id=doc.paper_id,
                            pdf_path=str(pdf_path),
                            status=PaperStatus.VALIDATED if rep.is_valid else PaperStatus.EXTRACTED,
                            page_count=len(doc.page_images),
                            completed_pages=list(range(len(doc.page_images))),
                            validation=rep,
                        )
                        self.store.save_checkpoint(program_code, subject_code, cp)
                        self.log(f"  [0-API Layer 1] {doc.paper_id}: {len(doc.questions)} Qs, {len(doc.diagrams)} cropped diagram(s)")
                    else:
                        doc = pipeline.process_pdf(program_code, subject_code, pdf_path, force=force)
                        cp = self.store.load_checkpoint(program_code, subject_code, doc.paper_id)
                        val = cp.validation if cp else None
                        if val and val.is_valid:
                            self.log(f"  OK {doc.paper_id}: {len(doc.questions)} Qs, {len(doc.diagrams)} diagrams (VALID)")
                        else:
                            errs = val.errors if val else []
                            self.log(f"  WARN {doc.paper_id}: extracted with issues -> {errs}")
                except Exception as exc:  # noqa: BLE001
                    self.log(f"  ERROR on {pdf_path.name}: {exc}")
                    with self._lock:
                        self._state["failed"].append(pdf_path.name)
                        self._state["last_error"] = f"{pdf_path.name}: {exc}"

                with self._lock:
                    self._state["completed"] = idx
        except Exception as exc:  # noqa: BLE001
            self.log(f"FATAL: {exc}")
            with self._lock:
                self._state["last_error"] = str(exc)
        finally:
            with self._lock:
                self._state["running"] = False
                self._state["current_paper"] = None
            self.log("Batch finished.")
