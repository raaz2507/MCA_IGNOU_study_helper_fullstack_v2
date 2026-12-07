from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path
import pymupdf


@dataclass(frozen=True)
class PageProfile:
    """Zero-token layout & content analysis of a single PDF page."""

    page_index: int
    image_path: Path
    is_two_column: bool
    has_pua_or_math: bool
    has_visual_diagrams: bool
    plain_text: str

    @property
    def needs_vision(self) -> bool:
        """Use Vision only when layout/math/diagrams actually require visual reading."""
        return self.is_two_column or self.has_pua_or_math or self.has_visual_diagrams


class PdfPageRenderer:
    """SRP: Renders PDF pages to WebP images and analyzes whether each page needs Vision or text-only."""

    PUA_RE = re.compile(r"[\uf000-\uf8ff]")

    def __init__(self, dpi: int = 200, webp_quality: int = 85) -> None:
        self.dpi = dpi
        self.webp_quality = webp_quality

    def render_pages(self, pdf_path: Path, out_dir: Path) -> list[Path]:
        """Render all pages of pdf_path into out_dir/page_001.webp ... (skips existing)."""
        return [p.image_path for p in self.analyze_and_render(pdf_path, out_dir)]

    def analyze_and_render(self, pdf_path: Path, out_dir: Path) -> list[PageProfile]:
        """Render WebP images (for preview/vision) and profile each page for Hybrid extraction."""
        out_dir.mkdir(parents=True, exist_ok=True)
        profiles: list[PageProfile] = []
        doc = pymupdf.open(str(pdf_path))
        try:
            zoom = self.dpi / 72.0
            matrix = pymupdf.Matrix(zoom, zoom)
            for idx, page in enumerate(doc):
                img_path = out_dir / f"page_{idx + 1:03d}.webp"
                if not img_path.exists():
                    pix = page.get_pixmap(matrix=matrix, alpha=False)
                    pix.pil_save(str(img_path), format="WEBP", quality=self.webp_quality)

                profiles.append(self._profile_page(page, idx, img_path))
        finally:
            doc.close()
        return profiles

    def _profile_page(self, page: pymupdf.Page, page_index: int, image_path: Path) -> PageProfile:
        w = float(page.rect.width)
        h = float(page.rect.height)
        raw_dict = page.get_text("dict")
        plain_text = page.get_text("text").strip()

        has_pua = bool(self.PUA_RE.search(plain_text))
        left_lines = 0
        right_lines = 0

        for block in raw_dict.get("blocks", []):
            if block.get("type") != 0:
                continue
            for line in block.get("lines", []):
                bbox = line.get("bbox", (0, 0, 0, 0))
                x0, x1 = float(bbox[0]), float(bbox[2])
                spans = line.get("spans", [])
                line_txt = "".join(s.get("text", "") for s in spans).strip()
                if not line_txt:
                    continue
                if x1 < w * 0.49:
                    left_lines += 1
                elif x0 > w * 0.51:
                    right_lines += 1

        is_two_column = w > h * 1.1 and left_lines >= 3 and right_lines >= 3
        has_images = len(page.get_images()) > 0
        drawings = page.get_drawings()
        non_rule_drawings = sum(
            1 for d in drawings if d.get("rect") and d["rect"].height > 3.5 and d["rect"].width < w * 0.85
        )
        has_visual_diagrams = has_images or non_rule_drawings >= 4

        return PageProfile(
            page_index=page_index,
            image_path=image_path,
            is_two_column=is_two_column,
            has_pua_or_math=has_pua,
            has_visual_diagrams=has_visual_diagrams,
            plain_text=plain_text,
        )
