from __future__ import annotations

import json
import mimetypes
import os
import shutil
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from ..config import Settings
from ..discovery import CatalogScanner
from ..domain.models import PaperStatus
from ..export import QBankExporter
from ..pipeline.job_manager import JobManager
from ..processing import PaperAssembler
from ..rendering import PdfPageRenderer
from ..storage import CheckpointStore, PromptStore


STATIC_DIR = Path(__file__).resolve().parent / "static"


class PreviewServer:
    """SRP: Full local Web Dashboard for dynamic catalog selection, batch processing, prompt editing, logs, and preview."""

    def __init__(
        self,
        settings: Settings,
        store: CheckpointStore,
        prompt_store: PromptStore,
        exporter: QBankExporter,
        scanner: CatalogScanner,
        job_manager: JobManager,
        port: int = 8765,
    ) -> None:
        self.settings = settings
        self.store = store
        self.prompt_store = prompt_store
        self.exporter = exporter
        self.scanner = scanner
        self.job_manager = job_manager
        self.renderer = PdfPageRenderer(dpi=settings.pdf_render_dpi)
        self.assembler = PaperAssembler()
        self.port = port

    def render_via_main_app(self, doc) -> str:
        """DRY: Delegate HTML rendering to the main app's compiled HtmlPaperService."""
        bridge = self.settings.tool_root / "scripts" / "render_via_main_app.mjs"
        with tempfile.TemporaryDirectory() as tmp_dir:
            tmp_qbank = Path(tmp_dir) / "content" / "qbank"
            tmp_qbank.mkdir(parents=True, exist_ok=True)
            self.exporter.export_documents(tmp_qbank, [doc])
            raw_diag_src = self.store.paper_dir(doc.program_code, doc.subject_code, doc.paper_id) / "diagrams_raw"
            if raw_diag_src.exists():
                shutil.copytree(raw_diag_src, tmp_qbank / doc.program_code / doc.subject_code / "diagrams_raw", dirs_exist_ok=True)
            env = {**os.environ, "DOTENV_CONFIG_QUIET": "true"}
            proc = subprocess.run(
                ["node", str(bridge), str(tmp_qbank), doc.program_code, doc.subject_code],
                cwd=tmp_dir,
                capture_output=True,
                text=True,
                encoding="utf-8",
                env=env,
                check=False,
            )
            if proc.returncode != 0:
                return f"<pre style='color:red;padding:16px;'>Main app renderer failed:\n{proc.stderr}</pre>"
            out = proc.stdout
            idx = out.lower().find("<!doctype")
            return out[idx:] if idx >= 0 else out

    def serve_forever(self) -> None:
        srv = self

        def exported_paper_ids(prog: str, subj: str) -> set[str]:
            meta_path = srv.settings.qbank_root / prog.upper() / subj.upper() / "metadata.json"
            if not meta_path.exists():
                return set()
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
                return {str(p["id"]) for p in meta.get("papers", []) if isinstance(p, dict) and p.get("id")}
            except Exception:
                return set()

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, format: str, *args: object) -> None:  # noqa: A002
                return

            def _read_json(self) -> dict:
                length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(length) if length > 0 else b"{}"
                return json.loads(raw.decode("utf-8"))

            def _send_json(self, payload: dict, status: int = 200) -> None:
                body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
                self.send_response(status)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_GET(self) -> None:  # noqa: N802
                parsed = urlparse(self.path)
                qs = parse_qs(parsed.query)

                if parsed.path == "/":
                    index_file = STATIC_DIR / "index.html"
                    if not index_file.exists():
                        self.send_error(404)
                        return
                    body = index_file.read_bytes()
                    self.send_response(200)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
                    return

                if parsed.path.startswith("/static/"):
                    rel = parsed.path.removeprefix("/static/")
                    asset = (STATIC_DIR / rel).resolve()
                    if not asset.is_relative_to(STATIC_DIR.resolve()) or not asset.is_file():
                        self.send_error(404)
                        return
                    ctype = (
                        "text/css; charset=utf-8" if asset.suffix == ".css"
                        else "application/javascript; charset=utf-8" if asset.suffix == ".js"
                        else (mimetypes.guess_type(str(asset))[0] or "application/octet-stream")
                    )
                    body = asset.read_bytes()
                    self.send_response(200)
                    self.send_header("Content-Type", ctype)
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
                    return

                if parsed.path == "/api/catalog/programs":
                    has_key = bool(
                        srv.settings.gemini_api_key
                        and srv.settings.gemini_api_key != "your_google_ai_studio_key_here"
                    )
                    self._send_json({"programs": srv.scanner.list_programs(), "has_api_key": has_key})
                    return

                if parsed.path == "/api/catalog/subjects":
                    prog = qs.get("program", [""])[0]
                    entries = srv.scanner.list_subjects(prog)
                    subj_payload = []
                    for e in entries:
                        subj_slug = e.subject_code.replace("-", "").replace("_", "").lower()
                        exp_ids = exported_paper_ids(e.program_code, e.subject_code)
                        done_cnt = 0
                        exp_cnt = 0
                        for pdf in e.pdf_files:
                            pid, _, _, _, _ = srv.assembler.build_paper_id_and_set(e.subject_code, pdf.stem)
                            if pid in exp_ids:
                                exp_cnt += 1
                            cp = srv.store.load_checkpoint(e.program_code, e.subject_code, pid)
                            if cp and cp.status.value in ("VALIDATED", "EXPORTED", "EXTRACTED"):
                                done_cnt += 1
                        total_cnt = len(e.pdf_files)
                        p_state = "done" if done_cnt == total_cnt and total_cnt > 0 else ("partial" if done_cnt > 0 else "none")
                        subj_payload.append({
                            "subject_code": e.subject_code,
                            "semester": e.semester,
                            "pdf_count": total_cnt,
                            "done_count": done_cnt,
                            "exported_count": exp_cnt,
                            "progress_state": p_state,
                        })
                    self._send_json({"subjects": subj_payload})
                    return

                if parsed.path == "/api/catalog/pdfs":
                    prog = qs.get("program", [""])[0].upper()
                    subj = qs.get("subject", [""])[0].upper()
                    entries = [e for e in srv.scanner.list_subjects(prog) if e.subject_code == subj]
                    exp_ids = exported_paper_ids(prog, subj)
                    pdfs_payload = []
                    if entries:
                        for pdf in entries[0].pdf_files:
                            pid, _, _, _, _ = srv.assembler.build_paper_id_and_set(subj, pdf.stem)
                            cp = srv.store.load_checkpoint(prog, subj, pid)
                            pdfs_payload.append({
                                "filename": pdf.name,
                                "paper_id": pid,
                                "status": cp.status.value if cp else "PENDING",
                                "exported": pid in exp_ids,
                            })
                    self._send_json({"pdfs": pdfs_payload})
                    return

                if parsed.path == "/api/paper":
                    prog = qs.get("program", [""])[0].upper()
                    subj = qs.get("subject", [""])[0].upper()
                    pid = qs.get("id", [""])[0]
                    fname = qs.get("filename", [""])[0]

                    pages_dir = srv.store.pages_dir(prog, subj, pid)
                    if not list(pages_dir.glob("page_*.webp")) and not list(pages_dir.glob("page_*.png")) and fname:
                        pdf_dir = srv.settings.resolve_subject_pdf_dir(prog, subj)
                        if pdf_dir and (pdf_dir / fname).exists():
                            srv.renderer.render_pages(pdf_dir / fname, pages_dir)

                    page_imgs = sorted(pages_dir.glob("page_*.webp")) or sorted(pages_dir.glob("page_*.png"))
                    page_urls = [
                        f"/api/page-image?program={prog}&subject={subj}&id={pid}&page={i}"
                        for i in range(len(page_imgs))
                    ]
                    doc = srv.store.load_paper_document(prog, subj, pid)
                    cp = srv.store.load_checkpoint(prog, subj, pid)
                    self._send_json({
                        "page_urls": page_urls,
                        "document": doc.model_dump(mode="json") if doc else None,
                        "checkpoint": cp.model_dump(mode="json") if cp else None,
                    })
                    return

                if parsed.path == "/api/paper-html":
                    prog = qs.get("program", [""])[0].upper()
                    subj = qs.get("subject", [""])[0].upper()
                    pid = qs.get("id", [""])[0]
                    doc = srv.store.load_paper_document(prog, subj, pid)
                    if not doc:
                        self.send_error(404)
                        return
                    html = srv.render_via_main_app(doc)
                    body = html.encode("utf-8")
                    self.send_response(200)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
                    return

                if parsed.path == "/api/pdf":
                    prog = qs.get("program", [""])[0].upper()
                    subj = qs.get("subject", [""])[0].upper()
                    fname = qs.get("filename", [""])[0]
                    pdf_dir = srv.settings.resolve_subject_pdf_dir(prog, subj)
                    pdf_path = (pdf_dir / fname) if pdf_dir else None
                    if not pdf_path or not pdf_path.exists():
                        self.send_error(404)
                        return
                    data = pdf_path.read_bytes()
                    self.send_response(200)
                    self.send_header("Content-Type", "application/pdf")
                    self.send_header("Content-Disposition", f'inline; filename="{fname}"')
                    self.send_header("Content-Length", str(len(data)))
                    self.end_headers()
                    self.wfile.write(data)
                    return

                if parsed.path == "/api/page-image":
                    prog = qs.get("program", [""])[0].upper()
                    subj = qs.get("subject", [""])[0].upper()
                    pid = qs.get("id", [""])[0]
                    page_idx = int(qs.get("page", ["0"])[0])
                    pdir = srv.store.pages_dir(prog, subj, pid)
                    img_path = pdir / f"page_{page_idx + 1:03d}.webp"
                    if not img_path.exists():
                        img_path = pdir / f"page_{page_idx + 1:03d}.png"
                    if not img_path.exists():
                        self.send_error(404)
                        return
                    data = img_path.read_bytes()
                    ctype = "image/webp" if img_path.suffix == ".webp" else (mimetypes.guess_type(str(img_path))[0] or "image/png")
                    self.send_response(200)
                    self.send_header("Content-Type", ctype)
                    self.send_header("Content-Length", str(len(data)))
                    self.end_headers()
                    self.wfile.write(data)
                    return

                if parsed.path == "/api/job":
                    self._send_json(srv.job_manager.snapshot())
                    return

                if parsed.path == "/api/prompt":
                    self._send_json({"prompt": srv.prompt_store.load()})
                    return

                self.send_error(404)

            def do_POST(self) -> None:  # noqa: N802
                parsed = urlparse(self.path)
                qs = parse_qs(parsed.query)

                if parsed.path == "/api/job/start":
                    body = self._read_json()
                    prog = body.get("program", "").upper()
                    subj = body.get("subject", "").upper()
                    files = set(body.get("files", []))
                    pdf_dir = srv.settings.resolve_subject_pdf_dir(prog, subj)
                    if not pdf_dir:
                        self._send_json({"ok": False, "error": "Subject directory not found"}, status=404)
                        return
                    selected = [pdf_dir / f for f in sorted(files) if (pdf_dir / f).exists()]
                    if not selected:
                        self._send_json({"ok": False, "error": "No valid PDFs selected"}, status=400)
                        return
                    force = bool(body.get("force", False))
                    mode = str(body.get("mode", "local_auto"))
                    action = str(body.get("action", "extract"))
                    started = srv.job_manager.start(prog, subj, selected, force=force, mode=mode, action=action)
                    if not started:
                        self._send_json({"ok": False, "error": "A job is already running"}, status=409)
                        return
                    self._send_json({"ok": True})
                    return

                if parsed.path == "/api/job/stop":
                    srv.job_manager.request_stop()
                    self._send_json({"ok": True})
                    return

                if parsed.path == "/api/prompt":
                    body = self._read_json()
                    srv.prompt_store.save(body.get("prompt", ""))
                    self._send_json({"ok": True})
                    return

                if parsed.path == "/api/prompt/reset":
                    self._send_json({"prompt": srv.prompt_store.reset()})
                    return

                if parsed.path == "/api/export":
                    prog = qs.get("program", [""])[0].upper()
                    subj = qs.get("subject", [""])[0].upper()
                    docs = srv.store.list_paper_documents(prog, subj)
                    if not docs:
                        self._send_json({"ok": False, "error": "No processed papers to export."}, status=400)
                        return
                    summary = srv.exporter.export_documents(srv.settings.qbank_root, docs)
                    for d in docs:
                        cp = srv.store.load_checkpoint(prog, subj, d.paper_id)
                        if cp and cp.validation and cp.validation.is_valid:
                            cp.status = PaperStatus.EXPORTED
                            srv.store.save_checkpoint(prog, subj, cp)
                    self._send_json({"ok": True, "summary": summary})
                    return

                self.send_error(404)

        httpd = ThreadingHTTPServer(("127.0.0.1", self.port), Handler)
        print(f"PYQpdf2html Dashboard running at http://localhost:{self.port}")
        httpd.serve_forever()
