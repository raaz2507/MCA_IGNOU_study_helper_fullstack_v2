import pymupdf
from .models import ExtractedMedia


class MediaExtractor:
    """Extracts lossless embedded raster images and cropped vector SVG diagrams from PDF pages."""

    def __init__(self, cluster_gap: float = 28.0, min_size: float = 35.0):
        self.cluster_gap = cluster_gap
        self.min_size = min_size

    def extract_page_media(
        self,
        doc: pymupdf.Document,
        page: pymupdf.Page,
        page_index: int,
        paper_prefix: str,
    ) -> list[ExtractedMedia]:
        items: list[ExtractedMedia] = []
        counter = 1

        # 0. Real tables via PyMuPDF find_tables() -> clean structured JSON
        table_bboxes: list[tuple[float, float, float, float]] = []
        try:
            found_tables = page.find_tables()
            for tbl in found_tables.tables:
                raw_rows = tbl.extract()
                clean_rows: list[list[str]] = []
                for row in raw_rows:
                    if not any((cell or "").strip() for cell in row):
                        continue
                    split_cols = [
                        [" ".join(part.split()).strip() for part in (cell or "").splitlines() if part.strip()]
                        for cell in row
                    ]
                    counts = {len(col) for col in split_cols if col}
                    if len(counts) == 1 and next(iter(counts)) > 1:
                        n_sub = next(iter(counts))
                        for idx in range(n_sub):
                            clean_rows.append([col[idx] if idx < len(col) else "" for col in split_cols])
                    else:
                        clean_rows.append([(" ".join((cell or "").split())).strip() for cell in row])
                if len(clean_rows) < 2:
                    continue
                bbox = (float(tbl.bbox[0]), float(tbl.bbox[1]), float(tbl.bbox[2]), float(tbl.bbox[3]))
                table_bboxes.append(bbox)
                items.append(
                    ExtractedMedia(
                        id=f"m{counter}",
                        kind="table",
                        file_name="",
                        page_index=page_index,
                        y_top=bbox[1],
                        bbox=bbox,
                        headers=clean_rows[0],
                        rows=clean_rows[1:],
                    )
                )
                counter += 1
        except Exception:
            pass

        # 1. Embedded raster images (lossless original bytes)
        for img_info in page.get_image_info(xrefs=True):
            xref = img_info.get("xref")
            bbox = img_info.get("bbox")
            if not xref or not bbox:
                continue
            w = bbox[2] - bbox[0]
            h = bbox[3] - bbox[1]
            if w < self.min_size or h < self.min_size:
                continue
            extracted = doc.extract_image(xref)
            if not extracted or not extracted.get("image"):
                continue
            ext = extracted.get("ext", "png")
            file_name = f"{paper_prefix}_p{page_index + 1}_img{counter}.{ext}"
            items.append(
                ExtractedMedia(
                    id=f"m{counter}",
                    kind="image",
                    file_name=file_name,
                    page_index=page_index,
                    y_top=float(bbox[1]),
                    bbox=(float(bbox[0]), float(bbox[1]), float(bbox[2]), float(bbox[3])),
                    data_bytes=extracted["image"],
                )
            )
            counter += 1

        # 2. Vector drawing clusters (graphs, trees, recurrence diagrams) -> lossless SVG
        vector_boxes = self._cluster_vector_drawings(page, table_bboxes)
        for v_rect in vector_boxes:
            # Skip if this vector box is already covered by a raster image or table
            if any(self._rects_overlap(v_rect, m.bbox) for m in items):
                continue
            pad = 6.0
            clip = pymupdf.Rect(
                max(0.0, v_rect[0] - pad),
                max(0.0, v_rect[1] - pad),
                min(page.rect.width, v_rect[2] + pad),
                min(page.rect.height, v_rect[3] + pad),
            )
            tmp_doc = pymupdf.open()
            tmp_page = tmp_doc.new_page(width=clip.width, height=clip.height)
            tmp_page.show_pdf_page(tmp_page.rect, doc, page_index, clip=clip)
            svg_text = tmp_page.get_svg_image()
            tmp_doc.close()
            file_name = f"{paper_prefix}_p{page_index + 1}_vec{counter}.svg"
            items.append(
                ExtractedMedia(
                    id=f"m{counter}",
                    kind="svg",
                    file_name=file_name,
                    page_index=page_index,
                    y_top=float(clip.y0),
                    bbox=(float(clip.x0), float(clip.y0), float(clip.x1), float(clip.y1)),
                    data_bytes=svg_text.encode("utf-8"),
                )
            )
            counter += 1

        items.sort(key=lambda m: m.y_top)
        return items

    def _cluster_vector_drawings(
        self,
        page: pymupdf.Page,
        exclude_bboxes: list[tuple[float, float, float, float]] | None = None,
    ) -> list[tuple[float, float, float, float]]:
        page_w = page.rect.width
        page_h = page.rect.height
        raw_rects: list[tuple[float, float, float, float]] = []

        for d in page.get_drawings():
            r = d.get("rect")
            if not r:
                continue
            rect_tuple = (float(r.x0), float(r.y0), float(r.x1), float(r.y1))
            if exclude_bboxes and any(self._rects_overlap(rect_tuple, ex) for ex in exclude_bboxes):
                continue
            w = r.width
            h = r.height
            # Ignore full-page borders or tiny 1px underlines/glyph strokes
            if w > page_w * 0.92 and h > page_h * 0.85:
                continue
            if w < 4 and h < 4:
                continue
            # Ignore isolated short horizontal rules (e.g. fraction bars or header lines)
            if h < 2.5 and w < 60:
                continue
            raw_rects.append((float(r.x0), float(r.y0), float(r.x1), float(r.y1)))

        if not raw_rects:
            return []

        clusters = list(raw_rects)
        changed = True
        while changed:
            changed = False
            merged: list[tuple[float, float, float, float]] = []
            used = [False] * len(clusters)
            for i in range(len(clusters)):
                if used[i]:
                    continue
                cur = clusters[i]
                used[i] = True
                for j in range(i + 1, len(clusters)):
                    if used[j]:
                        continue
                    if self._rects_close(cur, clusters[j], self.cluster_gap):
                        cur = (
                            min(cur[0], clusters[j][0]),
                            min(cur[1], clusters[j][1]),
                            max(cur[2], clusters[j][2]),
                            max(cur[3], clusters[j][3]),
                        )
                        used[j] = True
                        changed = True
                merged.append(cur)
            clusters = merged

        return [
            c
            for c in clusters
            if (c[2] - c[0]) >= self.min_size and (c[3] - c[1]) >= self.min_size
        ]

    @staticmethod
    def _rects_close(a: tuple[float, float, float, float], b: tuple[float, float, float, float], gap: float) -> bool:
        return not (
            a[2] + gap < b[0]
            or b[2] + gap < a[0]
            or a[3] + gap < b[1]
            or b[3] + gap < a[1]
        )

    @staticmethod
    def _rects_overlap(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> bool:
        return not (a[2] < b[0] or b[2] < a[0] or a[3] < b[1] or b[3] < a[1])
