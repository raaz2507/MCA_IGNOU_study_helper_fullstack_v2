import re
from dataclasses import dataclass
import pymupdf


@dataclass
class TextLine:
    page_index: int
    x0: float
    y0: float
    y1: float
    text: str
    page_width: float = 595.0


class PdfPageCleaner:
    """Extracts clean text lines from PDF pages while stripping running headers, footers, and diagram labels."""

    NOISE_LINE_PATTERNS = [
        re.compile(r"^P\.?\s*T\.?\s*O\.?$", re.IGNORECASE),
        re.compile(r"^No\.?\s*of\s*Printed\s*Pages\s*:\s*\d+$", re.IGNORECASE),
        re.compile(r"^\[?\s*\d+\s*\]?$"),
        re.compile(r"^[C-Z][–-]\d+/[A-Z]{2,5}[–-]?\d+$", re.IGNORECASE),
        re.compile(r"^[×xX\s]{3,}$"),
    ]

    SYMBOL_PUA_MAP = str.maketrans({
        "\uf028": "(",
        "\uf029": ")",
        "\uf02b": "+",
        "\uf02d": "-",
        "\uf03d": "=",
        "\uf03e": ">",
        "\uf03c": "<",
        "\uf051": "Θ",
        "\uf057": "Ω",
        "\uf071": "θ",
        "\uf0b4": "×",
        "\uf0e5": "∑",
        "\uf0e6": "(",
        "\uf0e7": "|",
        "\uf0e8": "(",
        "\uf0e9": "[",
        "\uf0ea": "|",
        "\uf0eb": "[",
        "\uf0ec": "{",
        "\uf0ed": "{",
        "\uf0ee": "{",
        "\uf0ef": "|",
        "\uf0f6": ")",
        "\uf0f7": "|",
        "\uf0f8": ")",
        "\uf0f9": "]",
        "\uf0fa": "|",
        "\uf0fb": "]",
    })

    def __init__(self, subject_code: str):
        self.subject_code = subject_code
        parts = [re.escape(p) for p in re.split(r"[–-]", subject_code)]
        subj_pat = r"[–-]".join(parts)
        norm = re.sub(r"[^A-Za-z0-9]", "", subject_code)
        # Matches running subject code headers like MCS-211, MCS–211, D–3033/MCS–211
        self.subject_header_re = re.compile(rf"^(?:[A-Z][–-]\d+\s*/\s*)?{subj_pat}$", re.IGNORECASE)
        self.inline_subject_re = re.compile(rf"\s*(?:[A-Z][–-]\d+\s*/\s*)?\b{subj_pat}\b\.?", re.IGNORECASE)
        self.alt_subject_re = re.compile(rf"^[C-Z][–-]\d+/{norm[:3]}[–-]?{norm[3:]}$", re.IGNORECASE)

    def extract_clean_lines(
        self,
        page: pymupdf.Page,
        page_index: int,
        diagram_bboxes: list[tuple[float, float, float, float]],
    ) -> list[TextLine]:
        page_h = page.rect.height
        raw_dict = page.get_text("dict")
        lines: list[TextLine] = []

        for block in raw_dict.get("blocks", []):
            if block.get("type") != 0:
                continue
            for line in block.get("lines", []):
                bbox = line.get("bbox", (0, 0, 0, 0))
                x0, y0, x1, y1 = float(bbox[0]), float(bbox[1]), float(bbox[2]), float(bbox[3])
                cx = (x0 + x1) / 2.0
                cy = (y0 + y1) / 2.0

                # Skip text embedded inside extracted diagram/table bounding boxes
                if any(b[0] - 4 <= cx <= b[2] + 4 and b[1] - 4 <= cy <= b[3] + 4 for b in diagram_bboxes):
                    continue

                raw_text = self._extract_line_with_scripts(line)
                raw_text = raw_text.translate(self.SYMBOL_PUA_MAP)
                raw_text = re.sub(r"[\uf000-\uf8ff]", "", raw_text)
                text = re.sub(r"\s+", " ", raw_text).strip()
                if not text:
                    continue

                # Strip running subject code (e.g., MCS-211 / MCS–211) and P.T.O. at header/footer or line end
                text = re.sub(r"\s*\bP\.?\s*T\.?\s*O\.?$", "", text, flags=re.IGNORECASE).strip()
                text = self.inline_subject_re.sub("", text).strip()
                if not text:
                    continue

                if self._is_running_noise(text, y0, page_h, x0, float(page.rect.width)):
                    continue

                lines.append(TextLine(page_index=page_index, x0=x0, y0=y0, y1=y1, text=text, page_width=float(page.rect.width)))

        lines.sort(key=lambda ln: (round(ln.y0, 1), ln.x0))
        return lines

    @staticmethod
    def _extract_line_with_scripts(line: dict) -> str:
        spans = [s for s in line.get("spans", []) if s.get("text")]
        if not spans:
            return ""
        sizes = [float(s.get("size", 11.0)) for s in spans if s.get("text", "").strip()]
        base_size = max(sizes) if sizes else 11.0
        line_bbox = line.get("bbox", (0, 0, 0, 0))
        line_mid_y = (float(line_bbox[1]) + float(line_bbox[3])) / 2.0

        parts: list[str] = []
        for s in spans:
            txt = s.get("text", "")
            stripped = txt.strip()
            if not stripped:
                parts.append(txt)
                continue
            flags = int(s.get("flags", 0))
            size = float(s.get("size", base_size))
            sb = s.get("bbox", line_bbox)
            span_mid_y = (float(sb[1]) + float(sb[3])) / 2.0

            is_small = size < base_size * 0.85
            is_super = bool(flags & 1) or (is_small and span_mid_y < line_mid_y - base_size * 0.14)
            is_sub = (not is_super) and is_small and (span_mid_y > line_mid_y + base_size * 0.12)

            if is_super and len(stripped) <= 6 and re.match(r"^[0-9a-zA-Z+\-*/()]+$", stripped):
                token = stripped if len(stripped) == 1 else f"{{{stripped}}}"
                parts.append(f"^{token}")
            elif is_sub and len(stripped) <= 6 and re.match(r"^[0-9a-zA-Z+\-,]+$", stripped):
                token = stripped if len(stripped) == 1 else f"{{{stripped}}}"
                parts.append(f"_{token}")
            else:
                parts.append(txt)
        return "".join(parts)

    def _is_running_noise(self, text: str, y0: float, page_h: float, x0: float = 0.0, page_w: float = 595.0) -> bool:
        if self.subject_header_re.match(text) or self.alt_subject_re.match(text):
            return True
        # Top running header zone or bottom P.T.O. / end marker
        if y0 < 85 or y0 > page_h - 65:
            # Right-aligned bare digits at bottom are question marks (e.g., 10, 5), not centered page numbers
            if text.isdigit() and x0 >= page_w * 0.65:
                return False
            for pat in self.NOISE_LINE_PATTERNS:
                if pat.match(text):
                    return True
        if re.match(r"^[×xX\s]{3,}$", text):
            return True
        return False
