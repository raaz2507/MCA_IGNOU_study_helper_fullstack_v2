from __future__ import annotations

from core.egyankosh_html_parser import EGyanKoshParser
from core.http_client import HttpClient
from core.catalog_models import PdfEntry, ProgramConfig
from core.folder_path_mapper import PathMapper
from modules.base_crawler_module import BaseCrawlerModule


class EGyanKoshSLMModule(BaseCrawlerModule):
    """Reusable DSpace SLM crawler for any IGNOU program (MCA, BCA, PGDCA)."""

    def __init__(
        self,
        config: ProgramConfig,
        http_client: HttpClient,
        parser: EGyanKoshParser,
        path_mapper: PathMapper,
    ) -> None:
        super().__init__(config)
        self.http = http_client
        self.parser = parser
        self.mapper = path_mapper
        self._visited_handles: set[str] = set()
        self._seen_pdf_urls: set[str] = set()

    def collect(self) -> list[PdfEntry]:
        self._visited_handles.clear()
        self._seen_pdf_urls.clear()
        entries: list[PdfEntry] = []
        root_href = f"/handle/{self.config.root_handle.lstrip('/')}"
        self._crawl_node(root_href, crawl_path=[], entries=entries)
        return entries

    def _canonical_handle(self, href: str) -> str:
        full = self.http.normalize_url(href).split("?", 1)[0].rstrip("/")
        if "/handle/" in full:
            return "/handle/" + full.split("/handle/", 1)[1]
        return full

    def _crawl_node(
        self, href: str, crawl_path: list[str], entries: list[PdfEntry]
    ) -> None:
        canonical = self._canonical_handle(href)
        if canonical in self._visited_handles:
            return
        self._visited_handles.add(canonical)

        html = self.http.get_html(href)
        page = self.parser.parse(html)
        current_path = [*crawl_path, page.title] if page.title else list(crawl_path)

        if page.child_handles and page.title:
            print(
                f"[crawl] Scanning: {page.title} ({len(page.child_handles)} sub-sections)",
                flush=True,
            )

        # 1. If this node has sub-communities or collections, recurse into each
        for _label, child_href in page.child_handles:
            self._crawl_node(child_href, current_path, entries)

        # 2. If this node is a collection with item rows (and possibly pagination)
        if page.item_handles:
            before_count = len(entries)
            self._collect_collection_items(page, current_path, entries)
            added = len(entries) - before_count
            if added > 0:
                print(
                    f"[crawl]   + {page.title}: {added} PDFs (total={len(entries)})",
                    flush=True,
                )

        # 3. If this node itself is an item page with PDF bitstreams
        if page.pdf_bitstreams:
            self._extract_item_pdfs(crawl_path, page, entries)

    def _collect_collection_items(
        self, first_page, crawl_path: list[str], entries: list[PdfEntry]
    ) -> None:
        current_page = first_page
        visited_pages: set[str] = set()

        while True:
            for _label, item_href in current_page.item_handles:
                self._crawl_node(item_href, crawl_path, entries)

            next_href = current_page.next_page_href
            if not next_href or next_href in visited_pages:
                break
            visited_pages.add(next_href)
            next_html = self.http.get_html(next_href)
            current_page = self.parser.parse(next_html)

    def _extract_item_pdfs(
        self, parent_crawl_path: list[str], page, entries: list[PdfEntry]
    ) -> None:
        total_pdfs = len(page.pdf_bitstreams)
        # Use actual traversed crawl_path so shared/mapped courses keep their true semester
        hierarchy = parent_crawl_path if parent_crawl_path else page.breadcrumb

        for bitstream_filename, bitstream_href in page.pdf_bitstreams:
            pdf_url = self.http.normalize_url(bitstream_href)
            if pdf_url in self._seen_pdf_urls:
                continue
            self._seen_pdf_urls.add(pdf_url)

            (
                semester,
                course_code,
                course_title,
                block_title,
                unit_title,
                rel_path,
            ) = self.mapper.build_entry_metadata(
                program_folder=self.config.program_folder,
                hierarchy=hierarchy,
                item_title=page.title or bitstream_filename,
                bitstream_filename=bitstream_filename,
                total_bitstreams_in_item=total_pdfs,
            )

            entries.append(
                PdfEntry(
                    program=self.config.program_folder,
                    semester=semester,
                    course_code=course_code,
                    course_title=course_title,
                    block_title=block_title,
                    unit_title=unit_title,
                    filename=rel_path.rsplit("/", 1)[-1],
                    pdf_url=pdf_url,
                    relative_path=rel_path,
                )
            )

    def verify_against_expected(self, entries: list[PdfEntry]) -> dict[str, object]:
        courses_found: dict[str, int] = {}
        semesters_found: dict[str, int] = {}
        for entry in entries:
            courses_found[entry.course_code] = courses_found.get(entry.course_code, 0) + 1
            semesters_found[entry.semester] = semesters_found.get(entry.semester, 0) + 1

        expected = set(self.config.expected_courses)
        found_set = set(courses_found.keys()) - {"PROGRAM_GUIDE", "GENERAL"}
        normalized_found = {
            "MCS_232" if c == "MCSP_232" else c for c in found_set
        }
        missing = sorted(expected - normalized_found) if expected else []
        extra = sorted(normalized_found - expected) if expected else []

        return {
            "total_pdfs": len(entries),
            "semesters_found": dict(sorted(semesters_found.items())),
            "courses_found": dict(sorted(courses_found.items())),
            "expected_count": len(expected),
            "matched_count": len(expected - set(missing)) if expected else len(found_set),
            "missing_courses": missing,
            "extra_courses": extra,
        }
