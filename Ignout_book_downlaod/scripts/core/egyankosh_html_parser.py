from __future__ import annotations

from dataclasses import dataclass
from bs4 import BeautifulSoup


@dataclass(slots=True)
class ParsedHandlePage:
    """Structured data extracted from a single DSpace JSPUI handle page."""

    title: str
    breadcrumb: list[str]
    child_handles: list[tuple[str, str]]
    item_handles: list[tuple[str, str]]
    next_page_href: str | None
    pdf_bitstreams: list[tuple[str, str]]


class EGyanKoshParser:
    """Pure HTML parser for eGyanKosh (DSpace JSPUI) pages."""

    def parse(self, html: str) -> ParsedHandlePage:
        soup = BeautifulSoup(html, "html.parser")

        title = self._extract_title(soup)
        breadcrumb = self._extract_breadcrumb(soup)
        child_handles = self._extract_child_handles(soup)
        item_handles = self._extract_item_handles(soup)
        next_page_href = self._extract_next_page(soup)
        pdf_bitstreams = self._extract_pdf_bitstreams(soup)

        return ParsedHandlePage(
            title=title,
            breadcrumb=breadcrumb,
            child_handles=child_handles,
            item_handles=item_handles,
            next_page_href=next_page_href,
            pdf_bitstreams=pdf_bitstreams,
        )

    def _extract_title(self, soup: BeautifulSoup) -> str:
        if soup.title and soup.title.string:
            raw = soup.title.string.strip()
            if raw.lower().startswith("egyankosh:"):
                return raw.split(":", 1)[1].strip()
            return raw
        h2 = soup.select_one("h2")
        return h2.get_text(" ", strip=True) if h2 else ""

    def _extract_breadcrumb(self, soup: BeautifulSoup) -> list[str]:
        items = [
            li.get_text(" ", strip=True)
            for li in soup.select("ol.breadcrumb li, .breadcrumb li")
        ]
        return [item for item in items if item]

    def _extract_child_handles(self, soup: BeautifulSoup) -> list[tuple[str, str]]:
        seen: set[str] = set()
        results: list[tuple[str, str]] = []
        for a in soup.select(".list-group-item-heading a[href*='/handle/']"):
            href = a.get("href", "").strip()
            label = a.get_text(" ", strip=True)
            if href and href not in seen:
                seen.add(href)
                results.append((label, href))
        return results

    def _extract_item_handles(self, soup: BeautifulSoup) -> list[tuple[str, str]]:
        # Item pages use table.itemDisplayTable for metadata (dc.identifier.uri, etc.);
        # skip those so we don't treat metadata links as collection items.
        if soup.select_one("table.itemDisplayTable") or soup.select_one("a[href*='/bitstream/']"):
            return []

        seen: set[str] = set()
        results: list[tuple[str, str]] = []
        for a in soup.select("table.table td a[href*='/handle/']"):
            href = a.get("href", "").strip()
            label = a.get_text(" ", strip=True)
            if href and href not in seen:
                seen.add(href)
                results.append((label, href))
        return results

    def _extract_next_page(self, soup: BeautifulSoup) -> str | None:
        for a in soup.select(".pagination a[href]"):
            text = a.get_text(" ", strip=True).lower()
            if "next" in text or text in {">", "»"}:
                href = a.get("href", "").strip()
                if href and href != "#":
                    return href
        return None

    def _extract_pdf_bitstreams(self, soup: BeautifulSoup) -> list[tuple[str, str]]:
        seen: set[str] = set()
        results: list[tuple[str, str]] = []
        for a in soup.select("a[href*='/bitstream/']"):
            href = a.get("href", "").strip()
            if not href:
                continue
            # Ignore non-PDFs if any thumbnails/text bundles appear
            clean_path = href.split("?", 1)[0].lower()
            if not clean_path.endswith(".pdf"):
                continue
            if href in seen:
                continue
            seen.add(href)
            label = a.get_text(" ", strip=True)
            filename = clean_path.rsplit("/", 1)[-1]
            # Keep original casing from href for filename
            orig_filename = href.split("?", 1)[0].rsplit("/", 1)[-1]
            results.append((orig_filename or label, href))
        return results
