from __future__ import annotations

import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from .http_client import HttpClient
from .catalog_models import DownloadStats, PdfEntry


class PdfDownloader:
    """Downloads PDFs from a catalog JSON into the target downloads directory."""

    def __init__(
        self,
        http_client: HttpClient,
        downloads_dir: Path,
        max_workers: int = 3,
    ) -> None:
        self.http = http_client
        self.downloads_dir = downloads_dir
        self.max_workers = max_workers
        self._print_lock = threading.Lock()

    def filter_entries(
        self,
        entries: list[PdfEntry],
        semester: str | None = None,
        course_code: str | None = None,
    ) -> list[PdfEntry]:
        filtered = entries
        if semester:
            sem_low = semester.lower()
            filtered = [e for e in filtered if e.semester.lower() == sem_low]
        if course_code:
            code_low = course_code.lower().replace("-", "_")
            filtered = [
                e for e in filtered if e.course_code.lower().replace("-", "_") == code_low
            ]
        return filtered

    def _log_progress(self, completed: int, total: int, status: str, rel_path: str) -> None:
        pct = (completed / total * 100.0) if total else 100.0
        with self._print_lock:
            print(
                f"[{completed}/{total} | {pct:5.1f}%] {status}: {rel_path}",
                flush=True,
            )

    def download_all(
        self,
        entries: list[PdfEntry],
        dry_run: bool = False,
        overwrite: bool = False,
    ) -> DownloadStats:
        stats = DownloadStats(total=len(entries))
        if dry_run:
            for idx, entry in enumerate(entries, start=1):
                dest = self.downloads_dir / entry.relative_path
                if dest.exists() and not overwrite:
                    stats.skipped += 1
                    self._log_progress(idx, stats.total, "SKIP (exists)", entry.relative_path)
                else:
                    stats.downloaded += 1
                    self._log_progress(idx, stats.total, "WOULD DOWNLOAD", entry.relative_path)
            return stats

        completed = 0
        with ThreadPoolExecutor(max_workers=self.max_workers) as pool:
            futures = {
                pool.submit(self._download_one, entry, overwrite): entry
                for entry in entries
            }
            for fut in as_completed(futures):
                entry = futures[fut]
                completed += 1
                try:
                    status = fut.result()
                    if status == "skipped":
                        stats.skipped += 1
                        self._log_progress(completed, stats.total, "SKIP (exists)", entry.relative_path)
                    else:
                        stats.downloaded += 1
                        self._log_progress(completed, stats.total, "DOWNLOADED", entry.relative_path)
                except Exception as exc:  # noqa: BLE001
                    stats.failed += 1
                    stats.errors.append(
                        {"url": entry.pdf_url, "path": entry.relative_path, "error": str(exc)}
                    )
                    self._log_progress(completed, stats.total, f"FAILED ({exc})", entry.relative_path)
        return stats

    def _download_one(self, entry: PdfEntry, overwrite: bool) -> str:
        dest = self.downloads_dir / entry.relative_path
        if dest.exists() and dest.stat().st_size > 0 and not overwrite:
            return "skipped"
        self.http.download_file(entry.pdf_url, dest)
        return "downloaded"
