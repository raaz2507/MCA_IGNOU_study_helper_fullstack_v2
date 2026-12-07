from __future__ import annotations

import re
from pathlib import Path
from typing import Literal
import pymupdf

from ..config import ExtractionRulesConfig
from ..domain.models import AssembledQuestion, PaperDocument
from ..processing.paper_assembler import PaperAssembler

LayoutMode = Literal["auto", "1col", "2col"]


class LocalPdfExtractor:
    """SRP: Layer 1 zero-API extractor using PyMuPDF (1-col/2-col reading + diagram cropping)."""

    NOISE_RE = [
        re.compile(r"^P\.?\s*T\.?\s*O\.?$", re.IGNORECASE),
        re.compile(r"^No\.?\s*of\s*Printed\s*Pages\s*:\s*\d+$", re.IGNORECASE),
        re.compile(r"^\[?\s*\d+\s*\]?$"),
        re.compile(r"^[C-Z][–-]\d+/[A-Z]{2,5}[–-]?\d+$", re.IGNORECASE),
    ]

    COMBINED_Q_RE = re.compile(r"^(\d+)\.\s*\(([a-z]+)\)\s*(.*)$", re.IGNORECASE)
    MAIN_Q_RE = re.compile(r"^(\d+)\.\s*(.*)$")
    SUB_Q_RE = re.compile(r"^\(([a-z])\)\s*(.*)$", re.IGNORECASE)
    ROMAN_II_RE = re.compile(r"^\((ii|iii|iv)\)\s*(.*)$", re.IGNORECASE)
    MARKS_SPLIT_END_RE = re.compile(r"(?:^|\s+)(\d+(?:\s*[+×x]\s*\d+)+(?:\s*=\s*\d+)?)\s*$")
    MARKS_EACH_RE = re.compile(r"\s+(\d+\s*each)\s*$", re.IGNORECASE)
    MARKS_END_RE = re.compile(r"\s+(\d{1,2})\s*$")

    def __init__(
        self,
        dpi: int = 200,
        webp_quality: int = 85,
        rules: ExtractionRulesConfig | None = None,
    ) -> None:
        self.dpi = dpi
        self.webp_quality = webp_quality
        self.rules = rules or ExtractionRulesConfig()
        self.SYMBOL_PUA_MAP = self.rules.symbol_pua_trans_table()
        self.assembler = PaperAssembler()

    def extract_paper(
        self,
        pdf_path: Path,
        program_code: str,
        subject_code: str,
        paper_dir: Path,
        layout_mode: LayoutMode = "auto",
    ) -> PaperDocument:
        paper_id, year, session, month_short, set_code = self.assembler.build_paper_id_and_set(
            subject_code, pdf_path.stem
        )
        subj_slug = re.sub(r"[^A-Za-z0-9]", "", subject_code).upper()
        prog_prefix = program_code.split("_")[0].upper()

        raw_diag_dir = paper_dir / "diagrams_raw"
        raw_diag_dir.mkdir(parents=True, exist_ok=True)
        pages_dir = paper_dir / "pages"
        pages_dir.mkdir(parents=True, exist_ok=True)

        doc = pymupdf.open(str(pdf_path))
        all_lines: list[dict] = []
        cropped_by_page: dict[int, list[dict]] = {}

        try:
            zoom = self.dpi / 72.0
            matrix = pymupdf.Matrix(zoom, zoom)
            for page_idx, page in enumerate(doc):
                page_img = pages_dir / f"page_{page_idx + 1:03d}.webp"
                if not page_img.exists():
                    page.get_pixmap(matrix=matrix, alpha=False).pil_save(
                        str(page_img), format="WEBP", quality=self.webp_quality
                    )

                diag_bboxes = self._detect_diagram_bboxes(page)
                page_crops: list[dict] = []
                for d_idx, bbox in enumerate(diag_bboxes, start=1):
                    crop_name = f"diag_p{page_idx + 1}_{d_idx}.webp"
                    crop_path = raw_diag_dir / crop_name
                    clip = pymupdf.Rect(bbox)
                    page.get_pixmap(matrix=matrix, clip=clip, alpha=False).pil_save(
                        str(crop_path), format="WEBP", quality=self.webp_quality
                    )
                    page_crops.append({
                        "bbox": bbox,
                        "rel_path": f"diagrams_raw/{crop_name}",
                        "col": 0 if ((bbox[0] + bbox[2]) / 2.0) < page.rect.width * 0.49 else 1,
                        "y0": bbox[1],
                    })
                cropped_by_page[page_idx] = page_crops

                page_lines = self._extract_page_lines(page, page_idx, subject_code, diag_bboxes, layout_mode)
                all_lines.extend(page_lines)
        finally:
            doc.close()

        questions, diagrams = self._parse_questions(
            all_lines, cropped_by_page, prog_prefix, subj_slug, year, month_short, set_code
        )

        page_images = [str(pages_dir / f"page_{i + 1:03d}.webp") for i in range(len(cropped_by_page))]
        return PaperDocument(
            paper_id=paper_id,
            program_code=program_code.upper(),
            subject_code=subject_code.upper(),
            year=year,
            session=session,
            month_short=month_short,
            set_code=set_code,
            source_pdf=str(pdf_path),
            page_images=page_images,
            questions=questions,
            diagrams=diagrams,
        )

    def _detect_diagram_bboxes(self, page: pymupdf.Page) -> list[tuple[float, float, float, float]]:
        items: list[tuple[pymupdf.Rect, bool]] = []
        page_area = page.rect.width * page.rect.height
        for info in page.get_image_info(xrefs=True):
            r = pymupdf.Rect(info["bbox"])
            if 20 < r.width < page.rect.width * 0.95 and 20 < r.height < page.rect.height * 0.85:
                items.append((r, True))

        for d in page.get_drawings():
            r = d.get("rect")
            if not r:
                continue
            if r.height <= 3.5 and r.width > page.rect.width * 0.2:
                continue
            if r.width > page.rect.width * 0.85 or r.height > page.rect.height * 0.65:
                continue
            if r.width * r.height > page_area * 0.5:
                continue
            items.append((pymupdf.Rect(r), False))

        # Cluster nearby drawing primitives into bounding boxes and count primitives per cluster
        clusters: list[tuple[pymupdf.Rect, int, bool]] = []
        for r, is_img in items:
            expanded = pymupdf.Rect(r.x0 - 14, r.y0 - 14, r.x1 + 14, r.y1 + 14)
            placed = False
            for i, (m, cnt, has_img) in enumerate(clusters):
                if m.intersects(expanded):
                    clusters[i] = (m | r, cnt + 1, has_img or is_img)
                    placed = True
                    break
            if not placed:
                clusters.append((pymupdf.Rect(r), 1, is_img))

        pad = 14.0
        final = []
        for m, cnt, has_img in clusters:
            if (has_img or cnt >= 4) and m.width >= 32 and m.height >= 28:
                final.append((
                    max(0.0, m.x0 - pad),
                    max(0.0, m.y0 - pad),
                    min(float(page.rect.width), m.x1 + pad),
                    min(float(page.rect.height), m.y1 + pad),
                ))
        return final

    def _extract_page_lines(
        self,
        page: pymupdf.Page,
        page_index: int,
        subject_code: str,
        diag_bboxes: list[tuple[float, float, float, float]],
        layout_mode: LayoutMode,
    ) -> list[dict]:
        page_w = float(page.rect.width)
        page_h = float(page.rect.height)
        raw = page.get_text("dict")
        subj_pat = r"[–-]".join(re.escape(p) for p in re.split(r"[–-]", subject_code))
        subj_re = re.compile(rf"\b{subj_pat}\b", re.IGNORECASE)

        extracted: list[dict] = []
        left_count = 0
        right_count = 0

        for block in raw.get("blocks", []):
            if block.get("type") != 0:
                continue
            for line in block.get("lines", []):
                x0, y0, x1, y1 = [float(v) for v in line.get("bbox", (0, 0, 0, 0))]
                cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
                if any(b[0] <= cx <= b[2] and b[1] <= cy <= b[3] for b in diag_bboxes):
                    continue
                txt = "".join(s.get("text", "") for s in line.get("spans", []))
                txt = txt.translate(self.SYMBOL_PUA_MAP)
                txt = re.sub(r"[\uf000-\uf8ff]", "", txt)
                txt = re.sub(r"\s+", " ", txt).strip()
                if not txt:
                    continue
                if y0 < 48 or y0 > page_h - 55:
                    is_right_marks = txt.isdigit() and (x0 >= page_w * 0.35)
                    if not is_right_marks and (any(p.match(txt) for p in self.NOISE_RE) or subj_re.match(txt)):
                        continue
                txt = subj_re.sub("", txt).strip()
                if not txt:
                    continue

                if x1 < page_w * 0.49:
                    left_count += 1
                elif x0 > page_w * 0.51:
                    right_count += 1

                extracted.append({
                    "page": page_index,
                    "x0": x0,
                    "y0": y0,
                    "cx": cx,
                    "text": txt,
                })

        is_2col = (layout_mode == "2col") or (
            layout_mode == "auto" and page_w > page_h * 1.1 and left_count >= 3 and right_count >= 3
        )
        for item in extracted:
            item["col"] = 0 if (not is_2col or item["cx"] < page_w * 0.49) else 1

        # Group fragments on the same visual row (within 3.5pt y0) inside each column, ordered left-to-right by x0
        extracted.sort(key=lambda ln: (ln["col"], ln["y0"], ln["x0"]))
        merged_rows: list[dict] = []
        for item in extracted:
            if (
                merged_rows
                and merged_rows[-1]["col"] == item["col"]
                and abs(merged_rows[-1]["y0"] - item["y0"]) <= 3.5
            ):
                if item["x0"] < merged_rows[-1]["x0"]:
                    merged_rows[-1]["text"] = f"{item['text']} {merged_rows[-1]['text']}".strip()
                    merged_rows[-1]["x0"] = item["x0"]
                else:
                    merged_rows[-1]["text"] = f"{merged_rows[-1]['text']} {item['text']}".strip()
            else:
                merged_rows.append(dict(item))
        return merged_rows

    SUB_ITEM_RE = re.compile(r"^(?:\([ivxlcdm]+\)|\(\d+\)|[a-z]\)|[•▪❖\-]\s+|\([a-z]\)\s+|You may use|Note\s*:|Text\s*:|Pattern\s*:)", re.IGNORECASE)

    @classmethod
    def _join_wrapped_lines(cls, lines: list[str]) -> str:
        """Join wrapped PDF lines into single sentences while keeping line breaks before sub-items or after ':'."""
        out: list[str] = []
        for raw in lines:
            line = raw.strip()
            if not line:
                continue
            if not out:
                out.append(line)
                continue
            prev = out[-1]
            if cls.SUB_ITEM_RE.match(line) or prev.endswith(":"):
                out.append(line)
            else:
                out[-1] = f"{prev} {line}"
        return "\n".join(out).strip()

    def _parse_questions(
        self,
        lines: list[dict],
        cropped_by_page: dict[int, list[dict]],
        prog_prefix: str,
        subj_slug: str,
        year: int,
        month_short: str,
        set_code: str = "SET1",
    ) -> tuple[list[AssembledQuestion], dict[str, dict]]:
        buckets: list[dict] = []
        current_main = 0
        current: dict | None = None
        in_body = False

        def flush() -> None:
            if current is not None:
                buckets.append(current)

        for ln in lines:
            txt = ln["text"]
            if not in_body and (
                self.COMBINED_Q_RE.match(txt) or self.MAIN_Q_RE.match(txt) or self.SUB_Q_RE.match(txt)
            ):
                in_body = True
            if not in_body:
                continue

            if current_main >= 2 and re.search(r"^(MASTER OF|BACHELOR OF|POST GRADUATE|Term-End Examination|No\.?\s*of\s*Printed\s*Pages)", txt, re.IGNORECASE):
                break

            comb = self.COMBINED_Q_RE.match(txt)
            if comb:
                new_main = int(comb.group(1))
                if new_main == 1 and current_main >= 2:
                    break
                flush()
                current_main = new_main
                current = {"q_num": f"{current_main}{comb.group(2).lower()}", "lines": [comb.group(3)], "page": ln["page"], "col": ln["col"], "y0": ln["y0"]}
                continue

            main_m = self.MAIN_Q_RE.match(txt)
            if main_m and int(main_m.group(1)) <= 10:
                num = int(main_m.group(1))
                if num == 1 and current_main >= 2:
                    break
                rest = main_m.group(2).strip()
                if not rest:
                    flush()
                    current_main = num
                    current = None
                    continue
                sub_in = self.SUB_Q_RE.match(rest)
                is_roman_start = bool(sub_in and sub_in.group(1).lower() in ("i", "v"))
                flush()
                current_main = num
                q_num = f"{current_main}{sub_in.group(1).lower()}" if (sub_in and not is_roman_start) else str(current_main)
                body = sub_in.group(2) if (sub_in and not is_roman_start) else rest
                current = {"q_num": q_num, "lines": [body], "page": ln["page"], "col": ln["col"], "y0": ln["y0"]}
                continue

            # If current main question started with Roman (i) (e.g. 3i), treat (ii)/(iii) as sibling sub-questions (3ii) and keep (a)..(e) nested inside!
            roman_m = self.ROMAN_II_RE.match(txt)
            if roman_m and current and current["q_num"] == f"{current_main}i":
                flush()
                current = {"q_num": f"{current_main}{roman_m.group(1).lower()}", "lines": [roman_m.group(2)], "page": ln["page"], "col": ln["col"], "y0": ln["y0"]}
                continue

            sub_m = self.SUB_Q_RE.match(txt)
            if sub_m and current_main > 0:
                letter = sub_m.group(1).lower()
                if current and re.match(rf"^{current_main}i+$", current["q_num"]):
                    # Nested (a)..(e) inside 3(ii) — keep indented inside current question!
                    current["lines"].append(txt)
                    continue
                prev_sub = current["q_num"][-1] if (current and current["q_num"][-1].isalpha()) else ""
                is_roman_i = letter == "i" and prev_sub != "h"
                is_roman_v = letter == "v" and prev_sub != "u"
                if not is_roman_i and not is_roman_v:
                    flush()
                    current = {"q_num": f"{current_main}{letter}", "lines": [sub_m.group(2)], "page": ln["page"], "col": ln["col"], "y0": ln["y0"]}
                    continue

            if current is not None:
                current["lines"].append(txt)

        flush()

        # Attach cropped diagram images to the nearest preceding question on the same page/column
        diagrams: dict[str, dict] = {}
        diag_counter = 1
        for page_idx, crops in cropped_by_page.items():
            for crop in crops:
                candidates = [
                    b for b in buckets
                    if b["page"] == page_idx and (b["col"] < crop["col"] or (b["col"] == crop["col"] and b["y0"] <= crop["y0"] + 20))
                ]
                target = candidates[-1] if candidates else (buckets[-1] if buckets else None)
                if target is None:
                    continue
                did = f"DIAG_{diag_counter:03d}"
                diag_counter += 1
                diagrams[did] = {"kind": "image", "file": crop["rel_path"]}
                target.setdefault("media", []).append({"id": f"m{len(target.get('media', [])) + 1}", "diagramId": did})

        questions: list[AssembledQuestion] = []
        for b in buckets:
            lines_list = [l.strip() for l in b["lines"] if l.strip()]
            marks = None
            marks_label = None
            # IGNOU prints marks at the end of line 0, as a solo line before (i), or at the end of the last line
            first_sub_idx = next((i for i, l in enumerate(lines_list) if self.SUB_ITEM_RE.match(l)), None)
            has_roman_subs = first_sub_idx is not None
            check_indices = list(dict.fromkeys([0, 1, 2, len(lines_list) - 1]))
            for check_idx in check_indices:
                if check_idx < 0 or check_idx >= len(lines_list):
                    continue
                if first_sub_idx is not None and check_idx >= first_sub_idx:
                    continue
                target_line = lines_list[check_idx]
                m_split = self.MARKS_SPLIT_END_RE.search(target_line)
                if m_split:
                    marks_label = m_split.group(1).replace("x", "×")
                    nums = [int(x) for x in re.findall(r"\d+", marks_label)]
                    marks = nums[-1] if "=" in marks_label and nums else sum(nums)
                    lines_list[check_idx] = target_line[:m_split.start()].strip()
                    break
                m_each = self.MARKS_EACH_RE.search(target_line)
                if m_each:
                    marks_label = m_each.group(1).strip()
                    marks = int(re.match(r"\d+", marks_label).group(0))  # type: ignore[union-attr]
                    lines_list[check_idx] = target_line[:m_each.start()].strip()
                    if marks_label.lower().startswith("2") and re.search(r"\s+1$", lines_list[check_idx]):
                        lines_list[check_idx] = re.sub(r"\s+1$", "", lines_list[check_idx]).strip()
                        marks_label = "½ each"
                    elif marks_label.lower().startswith("2") and check_idx > 0 and re.search(r"\s+1$", lines_list[check_idx - 1]):
                        lines_list[check_idx - 1] = re.sub(r"\s+1$", "", lines_list[check_idx - 1]).strip()
                        marks_label = "½ each"
                    break
                if re.match(r"^\d+\s*each$", target_line, re.IGNORECASE):
                    marks_label = target_line.strip()
                    marks = int(re.match(r"\d+", marks_label).group(0))  # type: ignore[union-attr]
                    lines_list.pop(check_idx)
                    if marks_label.lower().startswith("2") and check_idx > 0 and re.search(r"\s+1$", lines_list[check_idx - 1]):
                        lines_list[check_idx - 1] = re.sub(r"\s+1$", "", lines_list[check_idx - 1]).strip()
                        marks_label = "½ each"
                    break
                m_end = self.MARKS_END_RE.search(target_line)
                if m_end and int(m_end.group(1)) <= 40:
                    marks = int(m_end.group(1))
                    lines_list[check_idx] = target_line[:m_end.start()].strip()
                    break
                if target_line.isdigit() and int(target_line) <= 40:
                    marks = int(target_line)
                    lines_list.pop(check_idx)
                    break

            raw_text = self._join_wrapped_lines(lines_list)
            if has_roman_subs:
                formatted_lines: list[str] = []
                for ln in raw_text.splitlines():
                    if self.SUB_ITEM_RE.match(ln):
                        ln = re.sub(r"\s+(\d+(?:\s*[+×]\s*\d+)*)$", r" [\1]", ln)
                    formatted_lines.append(ln)
                raw_text = "\n".join(formatted_lines)

            media_refs = b.get("media", [])
            for ref in media_refs:
                raw_text = f"{raw_text}\n{{{{MEDIA:{ref['id']}}}}}"

            q_num = b["q_num"]
            q_code = f"{prog_prefix}_{subj_slug}_{year}_{month_short}_{set_code}_Q{q_num.upper()}"
            questions.append(
                AssembledQuestion(
                    q_num=q_num,
                    question_code=q_code,
                    question_text=raw_text,
                    marks=marks,
                    marks_label=marks_label,
                    nature="DIAGRAM" if media_refs else "THEORY",
                    media_refs=media_refs,
                )
            )
        return questions, diagrams
