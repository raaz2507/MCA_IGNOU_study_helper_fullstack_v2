from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
BASE_DIR = SCRIPTS_DIR.parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from core.json_catalog_store import CatalogStore
from core.pdf_downloader import PdfDownloader
from core.egyankosh_html_parser import EGyanKoshParser
from core.http_client import HttpClient
from core.folder_path_mapper import PathMapper
from core.pdf_watermark_cleaner import PdfWatermarkCleaner
from modules.egyankosh_slm_crawler import EGyanKoshSLMModule
from modules.ignou_question_paper_module import QuestionPaperModule


def _get_store() -> CatalogStore:
    cfg_dir = SCRIPTS_DIR / "config"
    temp_store = CatalogStore(data_dir=BASE_DIR / "data", config_dir=cfg_dir)
    paths = temp_store.load_config().get("paths", {})
    return CatalogStore(
        data_dir=BASE_DIR / paths.get("data_dir", "data"),
        config_dir=cfg_dir,
    )


def _normalize_sem_arg(sem_arg: str | None, global_cfg: dict) -> str | None:
    if not sem_arg:
        return None
    prefix = global_cfg.get("paths", {}).get("semester_prefix", "Sem_")
    if sem_arg.isdigit():
        return f"{prefix}{sem_arg}"
    return sem_arg


def build_module(program_key: str, store: CatalogStore):
    global_cfg, prog_cfg = store.get_program_config(program_key)
    http = HttpClient(
        base_url=global_cfg["base_url"],
        verify_ssl=global_cfg.get("verify_ssl", False),
        request_delay=global_cfg.get("request_delay_seconds", 0.25),
        max_retries=global_cfg.get("max_retries", 3),
    )
    parser = EGyanKoshParser()
    sem_prefix = global_cfg.get("paths", {}).get("semester_prefix", "Sem_")
    mapper = PathMapper(semester_prefix=sem_prefix)
    return global_cfg, prog_cfg, http, EGyanKoshSLMModule(prog_cfg, http, parser, mapper)


def _resolve_programs(program_arg: str, store: CatalogStore) -> list[str]:
    raw_cfg = store.load_config()
    all_keys = list(raw_cfg.get("programs", {}).keys())
    if program_arg.lower() == "all":
        return all_keys
    return [program_arg]


def cmd_collect(args: argparse.Namespace) -> int:
    store = _get_store()
    for prog_key in _resolve_programs(args.program, store):
        _, prog_cfg, http, module = build_module(prog_key, store)

        if args.type == "question_papers":
            qp_mod = QuestionPaperModule(
                prog_cfg, http, BASE_DIR / "data", qp_config=store.load_config().get("question_papers")
            )
            out_path, total = qp_mod.collect_and_save()
            print(f"[qp-collect] Saved {total} question paper entries -> {out_path}")
            continue

        print(f"[collect] Crawling {prog_cfg.display_name} ({prog_cfg.root_handle})...")
        entries = module.collect()
        out_path = store.save_catalog(prog_cfg, entries)
        print(f"[collect] Saved {len(entries)} PDF entries -> {out_path}")

        if hasattr(module, "verify_against_expected"):
            report = module.verify_against_expected(entries)
            print("[verify] Summary:")
            print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0


def cmd_verify(args: argparse.Namespace) -> int:
    store = _get_store()
    for prog_key in _resolve_programs(args.program, store):
        _, prog_cfg, _, module = build_module(prog_key, store)
        entries = store.load_catalog(prog_cfg.catalog_file)

        print(f"\n=== Verify: {prog_cfg.program_folder} ===")
        if hasattr(module, "verify_against_expected"):
            report = module.verify_against_expected(entries)
            print(json.dumps(report, indent=2, ensure_ascii=False))
        else:
            print(f"Loaded {len(entries)} entries from {prog_cfg.catalog_file}")
    return 0


def cmd_clean_watermark(args: argparse.Namespace) -> int:
    store = _get_store()
    any_failed = False
    for prog_key in _resolve_programs(args.program, store):
        global_cfg, prog_cfg, _, _ = build_module(prog_key, store)
        paths = global_cfg.get("paths", {})
        dl_dir = paths.get("downloads_dir", "downloads")
        clean_dir = paths.get("clean_downloads_dir", "down_clean")
        cleaner = PdfWatermarkCleaner(
            source_root=BASE_DIR / dl_dir,
            output_root=BASE_DIR / clean_dir,
        )
        cleaned, skipped, failed = cleaner.clean_directory(
            program_folder=prog_cfg.program_folder,
            semester=_normalize_sem_arg(args.semester, global_cfg),
            course_code=args.course,
            overwrite=args.overwrite,
        )
        print(
            f"[watermark] Done -> cleaned={cleaned}, skipped={skipped}, failed={failed} "
            f"(saved in {clean_dir}/{prog_cfg.program_folder})"
        )
        if failed:
            any_failed = True
    return 1 if any_failed else 0


def _pick_course_interactive(entries) -> str | None:
    courses: dict[str, tuple[str, str, int]] = {}
    for e in entries:
        if e.course_code not in courses:
            courses[e.course_code] = (e.semester, e.course_title, 0)
        sem, title, count = courses[e.course_code]
        courses[e.course_code] = (sem, title, count + 1)

    ordered = sorted(courses.items(), key=lambda kv: (kv[1][0], kv[0]))
    print("\nAvailable Courses:")
    for idx, (code, (sem, title, count)) in enumerate(ordered, start=1):
        print(f"  {idx:2d}. {code:<10} ({sem:<13}) - {title} [{count} PDFs]")
    print("   0. Back")

    choice = input("\nEnter course number: ").strip()
    if not choice or choice == "0":
        return None
    if choice.isdigit() and 1 <= int(choice) <= len(ordered):
        return ordered[int(choice) - 1][0]
    print(f"Invalid selection: {choice}")
    return None


def cmd_download(args: argparse.Namespace) -> int:
    store = _get_store()
    any_error = False
    for prog_key in _resolve_programs(args.program, store):
        global_cfg, prog_cfg, http, _ = build_module(prog_key, store)
        if args.type == "question_papers":
            entries = QuestionPaperModule(prog_cfg, http, BASE_DIR / "data").load_entries()
        else:
            entries = store.load_catalog(prog_cfg.catalog_file)

        course_filter = args.course
        if args.pick_course and args.program.lower() != "all":
            course_filter = _pick_course_interactive(entries)
            if not course_filter:
                return 0

        dl_dir = global_cfg.get("paths", {}).get("downloads_dir", "downloads")
        downloader = PdfDownloader(
            http_client=http,
            downloads_dir=BASE_DIR / dl_dir,
            max_workers=global_cfg.get("download_workers", 3),
        )
        filtered = downloader.filter_entries(
            entries,
            semester=_normalize_sem_arg(args.semester, global_cfg),
            course_code=course_filter,
        )
        print(
            f"\n[download] {prog_cfg.program_folder} ({args.type}) -> Target PDFs: {len(filtered)} "
            f"(dry_run={args.dry_run}, overwrite={args.overwrite})"
        )
        stats = downloader.download_all(
            filtered, dry_run=args.dry_run, overwrite=args.overwrite
        )
        print(
            f"[download] Done ({prog_cfg.program_folder}) -> total={stats.total}, "
            f"downloaded={stats.downloaded}, skipped={stats.skipped}, failed={stats.failed}"
        )
        if stats.errors:
            any_error = True
            print("[download] Errors:")
            for err in stats.errors[:10]:
                print(" ", err)
    return 1 if any_error else 0


def main() -> int:
    parser = argparse.ArgumentParser(description="IGNOU eGyanKosh Modular CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_collect = sub.add_parser("collect", help="Crawl eGyanKosh and generate JSON catalog")
    p_collect.add_argument("--program", default="mca_new", help="Program key in programs_config.json")
    p_collect.add_argument("--type", default="study_material", choices=["study_material", "question_papers"])
    p_collect.set_defaults(func=cmd_collect)

    p_verify = sub.add_parser("verify", help="Verify saved JSON catalog against expected courses")
    p_verify.add_argument("--program", default="mca_new", help="Program key in programs_config.json")
    p_verify.set_defaults(func=cmd_verify)

    p_dl = sub.add_parser("download", help="Download PDFs from saved JSON catalog")
    p_dl.add_argument("--program", default="mca_new", help="Program key in programs_config.json")
    p_dl.add_argument("--type", default="study_material", choices=["study_material", "question_papers"])
    p_dl.add_argument("--semester", default=None, help="Filter e.g. Sem_1")
    p_dl.add_argument("--course", default=None, help="Filter e.g. MCS_211")
    p_dl.add_argument("--pick-course", action="store_true", help="Show numbered course list to pick from")
    p_dl.add_argument("--dry-run", action="store_true", help="Simulate without downloading files")
    p_dl.add_argument("--overwrite", action="store_true", help="Re-download existing files")
    p_dl.set_defaults(func=cmd_download)

    p_wm = sub.add_parser("clean-watermark", help="Remove Watermark OCG layers into down_clean/")
    p_wm.add_argument("--program", default="mca_new", help="Program key in programs_config.json")
    p_wm.add_argument("--semester", default=None, help="Filter e.g. Sem_1")
    p_wm.add_argument("--course", default=None, help="Filter e.g. MCS_211")
    p_wm.add_argument("--overwrite", action="store_true", help="Re-clean existing files")
    p_wm.set_defaults(func=cmd_clean_watermark)

    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
