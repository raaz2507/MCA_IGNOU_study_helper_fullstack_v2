from __future__ import annotations

import argparse
from rich.console import Console
from rich.table import Table

from .config import Settings
from .discovery import CatalogScanner
from .export import QBankExporter
from .extraction import GeminiVisionExtractor
from .pipeline import ConversionPipeline, JobManager
from .preview import PreviewServer
from .processing import PaperAssembler
from .rendering import PdfPageRenderer
from .storage import CheckpointStore, PromptStore
from .validation import PaperValidator


def build_pipeline(settings: Settings, require_api: bool) -> ConversionPipeline:
    extractor = (
        GeminiVisionExtractor(
            api_key=settings.gemini_api_key,
            model=settings.gemini_model,
            rpm_limit=settings.rpm_limit,
        )
        if require_api
        else None
    )
    return ConversionPipeline(
        settings=settings,
        renderer=PdfPageRenderer(dpi=settings.pdf_render_dpi),
        extractor=extractor,
        assembler=PaperAssembler(),
        validator=PaperValidator(),
        store=CheckpointStore(settings.workspace_root),
        exporter=QBankExporter(),
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="pyq-pdf2html", description="IGNOU PYQ PDF to HTML/JSON Processor")
    sub = parser.add_subparsers(dest="command", required=True)

    p_proc = sub.add_parser("process", help="Render & extract PDFs via Gemini Vision into workspace/")
    p_proc.add_argument("--program", required=True, help="e.g. MCA_NEW")
    p_proc.add_argument("--subject", required=True, help="e.g. MCS-212")
    p_proc.add_argument("--paper", default=None, help="Optional filename filter e.g. 2021_Dec")
    p_proc.add_argument("--force", action="store_true", help="Ignore cached page extractions")
    p_proc.add_argument("--export", action="store_true", help="Automatically export valid papers to Q-Bank")

    p_prev = sub.add_parser("preview", help="Launch interactive Web Dashboard (default)")
    p_prev.add_argument("--port", type=int, default=None)

    p_dash = sub.add_parser("dashboard", help="Launch interactive Web Dashboard")
    p_dash.add_argument("--port", type=int, default=None)

    p_exp = sub.add_parser("export", help="Export processed papers from workspace/ to apps/api/content/qbank/")
    p_exp.add_argument("--program", required=True)
    p_exp.add_argument("--subject", required=True)
    p_exp.add_argument("--paper-id", default=None)

    p_stat = sub.add_parser("status", help="Show conversion & validation status for a subject")
    p_stat.add_argument("--program", required=True)
    p_stat.add_argument("--subject", required=True)

    args = parser.parse_args(argv)
    settings = Settings.load()
    console = Console()

    if args.command == "process":
        pipeline = build_pipeline(settings, require_api=True)
        pdfs = pipeline.discover_pdfs(args.program, args.subject, args.paper)
        if not pdfs:
            console.print("[yellow]No matching PDFs found.[/yellow]")
            return 1
        for pdf in pdfs:
            console.print(f"[bold]Processing {pdf.name}...[/bold]")
            doc = pipeline.process_pdf(args.program, args.subject, pdf, force=args.force)
            cp = pipeline.store.load_checkpoint(args.program, args.subject, doc.paper_id)
            val = cp.validation if cp else None
            if val and val.is_valid:
                console.print(f"  [green]VALID[/green]: {len(doc.questions)} questions, {len(doc.diagrams)} diagrams")
                if args.export:
                    res = pipeline.export_subject(args.program, args.subject, doc.paper_id)
                    console.print(f"  [green]EXPORTED[/green] -> {res['out_dir']}")
            else:
                console.print(f"  [red]NEEDS REVIEW[/red]: {val.errors if val else 'unknown'}")
        return 0

    if args.command in ("preview", "dashboard"):
        store = CheckpointStore(settings.workspace_root)
        prompt_store = PromptStore(settings.workspace_root)
        server = PreviewServer(
            settings=settings,
            store=store,
            prompt_store=prompt_store,
            exporter=QBankExporter(),
            scanner=CatalogScanner(settings.source_root),
            job_manager=JobManager(settings, store, prompt_store),
            port=args.port or settings.preview_port,
        )
        server.serve_forever()
        return 0

    if args.command == "export":
        pipeline = build_pipeline(settings, require_api=False)
        res = pipeline.export_subject(args.program, args.subject, args.paper_id)
        console.print(f"[green]Exported {len(res['exported_papers'])} paper(s) -> {res['out_dir']}[/green]")
        return 0

    if args.command == "status":
        store = CheckpointStore(settings.workspace_root)
        cps = store.list_checkpoints(args.program, args.subject)
        table = Table(title=f"{args.program.upper()} / {args.subject.upper()}")
        table.add_column("Paper ID")
        table.add_column("Status")
        table.add_column("Pages")
        table.add_column("Errors / Warnings")
        for cp in cps:
            err_n = len(cp.validation.errors) if cp.validation else 0
            warn_n = len(cp.validation.warnings) if cp.validation else 0
            table.add_row(cp.paper_id, cp.status.value, f"{len(cp.completed_pages)}/{cp.page_count}", f"{err_n} / {warn_n}")
        console.print(table)
        return 0

    return 1
