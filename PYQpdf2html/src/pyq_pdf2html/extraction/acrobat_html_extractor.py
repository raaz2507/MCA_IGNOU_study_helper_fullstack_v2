from __future__ import annotations

import re
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

import pymupdf
from PIL import Image

from ..config import ExtractionRulesConfig
from ..domain.models import (
    AssembledQuestion,
    PaperDocument,
)
from ..processing.paper_assembler import PaperAssembler
from ..rendering.pdf_renderer import PdfPageRenderer
from .base import ExtractionContext, VisionExtractor
from .local_extractor import LocalPdfExtractor


_MARKS_END_RE = re.compile(
    r"^(.*?)\s+(\d+(?:\s*[+×x*]\s*\d+)*(?:\s*=\s*\d+)?|½\s*each|\d+\s*each)\s*$",
    re.IGNORECASE,
)


@dataclass
class _DomNode:
    tag: str
    attrs: dict[str, str] = field(default_factory=dict)
    children: list[_DomNode] = field(default_factory=list)
    text: str = ""


class _DomBuilder(HTMLParser):
    """Builds a lightweight DOM tree from Acrobat XHTML."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.root = _DomNode("root")
        self.stack: list[_DomNode] = [self.root]

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_dict = {k: (v or "") for k, v in attrs}
        node = _DomNode(tag.lower(), attr_dict)
        self.stack[-1].children.append(node)
        if tag.lower() not in ("br", "img", "hr", "meta", "link", "input"):
            self.stack.append(node)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_dict = {k: (v or "") for k, v in attrs}
        self.stack[-1].children.append(_DomNode(tag.lower(), attr_dict))

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == t:
                del self.stack[i:]
                break

    def handle_data(self, data: str) -> None:
        if self.stack:
            self.stack[-1].children.append(_DomNode("#text", text=data))


class AcrobatHtmlExtractor:
    """SRP: Extracts structured PaperDocument from Adobe Acrobat HTML exports,
    with optional selective Gemini Vision AI fallback ONLY for broken math/diagram questions.
    """

    def __init__(self, dpi: int = 180, rules: ExtractionRulesConfig | None = None) -> None:
        self.dpi = dpi
        self.rules = rules or ExtractionRulesConfig()
        self._pua_trans = self.rules.symbol_pua_trans_table()
        self._noise_re = re.compile(
            "^(?:" + "|".join(self.rules.header_noise_patterns) + ")$",
            re.IGNORECASE,
        )
        self._instr_re = re.compile(
            "^(?:" + "|".join(re.escape(p) for p in self.rules.instruction_prefixes) + ")",
            re.IGNORECASE,
        )
        self.assembler = PaperAssembler()
        self.renderer = PdfPageRenderer(dpi=dpi)
        self.local_helper = LocalPdfExtractor(dpi=dpi, rules=self.rules)

    @staticmethod
    def find_html_for_pdf(pdf_path: Path) -> Path | None:
        candidates = [
            pdf_path.parent / "Acrobat_html" / f"{pdf_path.stem}.html",
            pdf_path.with_suffix(".html"),
        ]
        for c in candidates:
            if c.exists():
                return c
        return None

    def _clean_symbol_pua(self, text: str) -> str:
        text = text.translate(self._pua_trans)
        return re.sub(r"\s+", " ", text).strip()

    @staticmethod
    def _has_unresolved_pua(text: str) -> bool:
        return bool(re.search(r"[\uf000-\uf8ff]", text))

    def _collect_text_and_imgs(self, node: _DomNode, html_dir: Path) -> tuple[str, list[Path]]:
        parts: list[str] = []
        imgs: list[Path] = []

        def walk(n: _DomNode) -> None:
            if n.tag == "#text":
                parts.append(n.text)
                return
            if n.tag == "u":
                inner_u = "".join(c.text for c in n.children if c.tag == "#text")
                if inner_u and not inner_u.strip():
                    parts.append(" .......... ")
                    return
            if n.tag == "img":
                src = n.attrs.get("src", "")
                if src:
                    img_path = (html_dir / src).resolve()
                    if img_path.exists() and self._is_real_diagram_image(img_path, n.attrs):
                        imgs.append(img_path)
                return
            for ch in n.children:
                walk(ch)

        walk(node)
        raw_txt = "".join(parts).replace("\u00a0", " ")
        # Preserve fill-in-the-blank gaps that Acrobat exported as ".    word"
        # (do NOT convert plain multi-space justified text between words into dots).
        min_sp = max(2, self.rules.fill_blank_min_spaces)
        raw_txt = re.sub(r"^\.\s{2,}(?=[A-Za-z])", ".......... ", raw_txt.lstrip())
        raw_txt = re.sub(rf"\.\s{{{min_sp},}}(?=[a-z])", " .......... ", raw_txt)
        # Strip IGNOU page footer if Acrobat merged it onto the end of a question line
        raw_txt = re.sub(
            r"\s+(?:[A-Z]{1,4}\s*[–-]\s*\d+\s*/\s*)?[A-Z]{2,5}\s*[–-]\s*\d{2,4}(?:\s+(?:\[\s*\d+\s*\]|\d+))?(?:\s+P\.?\s*T\.?\s*O\.?)?\s*$",
            "",
            raw_txt,
        )
        return self._clean_symbol_pua(raw_txt), imgs

    def _is_real_diagram_image(self, img_path: Path, attrs: dict[str, str]) -> bool:
        try:
            w = int(attrs.get("width", "0") or 0)
            h = int(attrs.get("height", "0") or 0)
            apx = self.rules.diagram_min_attr_px
            if (w and w <= apx) or (h and h <= apx):
                return False
            if img_path.stat().st_size < self.rules.diagram_min_bytes:
                return False
            with Image.open(img_path) as im:
                iw, ih = im.size
                if iw <= self.rules.diagram_min_width or ih <= self.rules.diagram_min_height:
                    return False
        except Exception:
            return False
        return True

    @staticmethod
    def _split_trailing_marks(line: str) -> tuple[str, int | None, str | None]:
        m = _MARKS_END_RE.match(line.strip())
        if not m:
            return line.strip(), None, None
        body, raw_m = m.group(1).strip(), m.group(2).strip()
        if not body:
            return line.strip(), None, None
        # Avoid stripping years or numbers that are part of a sentence (e.g., "about 150")
        if re.search(r"(?:about|year|para|page|in|from|step|figure)\s*$", body, re.IGNORECASE):
            return line.strip(), None, None
        marks_label = raw_m.replace("x", "×").replace("*", "×").replace(" ", "")
        if "each" in raw_m.lower():
            marks_label = raw_m.strip()
        val: int | None = None
        if "=" in marks_label:
            try:
                val = int(marks_label.split("=")[-1])
            except ValueError:
                val = None
        elif "+" in marks_label:
            try:
                val = sum(int(x) for x in marks_label.split("+"))
            except ValueError:
                val = None
        elif "×" in marks_label:
            parts = marks_label.split("×")
            if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
                val = int(parts[0]) * int(parts[1])
        elif marks_label.isdigit():
            val = int(marks_label)
        return body, val, marks_label

    def _is_noise_line(self, text: str) -> bool:
        t = text.strip()
        if not t:
            return True
        if self._noise_re.match(t):
            return True
        if re.match(r"^\[\s*\d+\s*\]\s*MCS\s*[–-]\s*\d+", t, re.IGNORECASE):
            return True
        return False

    def _extract_header_from_lines(
        self, p0_lines: list[str], program_code: str, subject_code: str
    ) -> tuple[str, str, str, str | None, int | None, str | None]:
        program_parts: list[str] = []
        in_prog = False
        subject_parts: list[str] = []
        in_subj = False
        time_allowed: str | None = None
        max_marks: int | None = None
        weightage: str | None = None
        note_parts: list[str] = []
        in_note = False

        subj_prefix, _, subj_num = subject_code.partition("-")
        subj_re = re.compile(rf"^{re.escape(subj_prefix)}\s*[–-]?\s*{re.escape(subj_num)}\s*:", re.I)

        for ln in p0_lines:
            s = ln.strip()
            if not s:
                continue
            if "TERM-END EXAMINATION" in s.upper():
                in_prog = False
                continue
            if not in_prog and any(k in s.upper() for k in self.rules.program_keywords):
                in_prog = True
                program_parts.append(s)
                continue
            if in_prog:
                program_parts.append(s)
                continue
            if subj_re.match(s):
                in_subj = True
                subject_parts.append(s)
                continue
            if in_subj:
                if re.search(r"Time\s*:|Maximum\s+Marks\s*:|^Note\s*:", s, re.I):
                    in_subj = False
                else:
                    subject_parts.append(s)
                    continue
            m_time = re.search(r"Time\s*:\s*([^M\n]+?)(?:\s+Maximum|\s*$)", s, re.I)
            if m_time:
                time_allowed = m_time.group(1).strip()
            m_marks = re.search(r"Maximum\s+Marks\s*:\s*(\d+)", s, re.I)
            if m_marks:
                max_marks = int(m_marks.group(1))
            m_wt = re.search(r"Weightage\s*:\s*([^)\s]+)", s, re.I)
            if m_wt:
                weightage = m_wt.group(1).strip()
            if re.match(r"^Note\s*:", s, re.I):
                in_note = True
                first_n = re.sub(r"^Note\s*:\s*", "", s, flags=re.I).strip()
                if first_n:
                    note_parts.append(first_n)
                continue
            if in_note:
                if re.match(r"^1\.", s):
                    in_note = False
                else:
                    note_parts.append(s)

        program_title = " ".join(program_parts).strip() or (
            "MASTER OF COMPUTER APPLICATIONS (MCA-NEW)" if "MCA" in program_code.upper() else program_code
        )
        subject_line = " ".join(subject_parts).strip() or subject_code.upper()
        note = " ".join(note_parts).strip() or self.rules.default_note
        return program_title, subject_line, note, time_allowed, max_marks, weightage

    def extract_paper(
        self,
        pdf_path: Path,
        program_code: str,
        subject_code: str,
        paper_dir: Path,
        gemini_extractor: VisionExtractor | None = None,
        log_fn: Any = None,
    ) -> PaperDocument:
        html_path = self.find_html_for_pdf(pdf_path)
        if not html_path:
            raise FileNotFoundError(f"Acrobat HTML not found for {pdf_path.name}")

        raw_html = html_path.read_text("utf-8", errors="replace")
        builder = _DomBuilder()
        builder.feed(raw_html)

        body = next((c for c in builder.root.children if c.tag == "html"), builder.root)
        body = next((c for c in body.children if c.tag == "body"), builder.root)

        paper_id, year, session, month_short, set_code = self.assembler.build_paper_id_and_set(
            subject_code, pdf_path.stem
        )
        subj_slug = subject_code.upper().replace("-", "").replace("_", "")
        prog_prefix = program_code.upper().split("_")[0]

        # Render page images so dashboard Left Pane ("Images" view) works seamlessly
        page_images = self.renderer.render_pages(pdf_path, paper_dir / "pages")

        # Extract header info from PDF page 0 (accurate) with HTML fallback
        pdf_doc = pymupdf.open(pdf_path)
        p0_lines = [ln.strip() for ln in pdf_doc[0].get_text("text").splitlines() if ln.strip()]
        pdf_doc.close()
        program_title, subject_line, note, time_allowed, max_marks, weightage = self._extract_header_from_lines(
            p0_lines, program_code, subject_code
        )

        # Parse DOM into ordered questions
        questions_raw: list[dict[str, Any]] = []
        current_main: int = 0
        current_sub: str = ""
        started_questions = False

        def ensure_q(q_num: str) -> dict[str, Any]:
            if questions_raw and questions_raw[-1]["q_num"] == q_num:
                return questions_raw[-1]
            q = {
                "q_num": q_num,
                "paras": [],
                "marks": None,
                "marks_label": None,
                "imgs": [],
            }
            questions_raw.append(q)
            return q

        def append_para(q: dict[str, Any], text: str, imgs: list[Path], force_new_para: bool = False) -> None:
            q["imgs"].extend(imgs)
            t = text.strip()
            if not t or self._is_noise_line(t):
                return
            # Solo marks line (e.g. "5×2=10", "5", "10")
            if re.match(r"^(?:\d+(?:\s*[+×x*]\s*\d+)*(?:\s*=\s*\d+)?|½\s*each|\d+\s*each)$", t, re.I):
                if q["marks"] is None:
                    _, m_val, m_lbl = self._split_trailing_marks(f"x {t}")
                    if m_lbl is not None:
                        q["marks"] = m_val
                        q["marks_label"] = m_lbl
                return
            # Handle inline marks between instruction sentence and body (e.g. "...article. 5 Let us go...")
            m_inline_m = re.match(
                r"^(.+?[.?:])\s+(\d+(?:\s*[+×x*]\s*\d+)*(?:\s*=\s*\d+)?)\s+([A-Z].*)$",
                t,
            )
            if m_inline_m and q["marks"] is None:
                instr, raw_m, rest_body = m_inline_m.group(1).strip(), m_inline_m.group(2).strip(), m_inline_m.group(3).strip()
                _, m_val, m_lbl = self._split_trailing_marks(f"x {raw_m}")
                if m_lbl is not None:
                    q["marks"] = m_val
                    q["marks_label"] = m_lbl
                    append_para(q, instr, [], force_new_para=force_new_para)
                    append_para(q, rest_body, [], force_new_para=True)
                    return
            # Check trailing marks
            clean_t, m_val, m_lbl = self._split_trailing_marks(t)
            if m_lbl is not None:
                if q["marks"] is None and not re.match(r"^\([ivxlcdm]+\)\s+", clean_t, re.I):
                    q["marks"] = m_val
                    q["marks_label"] = m_lbl
                    t = clean_t
                elif re.match(r"^\([ivxlcdm]+\)\s+", clean_t, re.I):
                    t = f"{clean_t} [{m_lbl}]"

            if not t:
                return
            if q["paras"] and not force_new_para:
                prev = q["paras"][-1]
                # Heal mid-sentence page-break splits, but don't glue a Capitalized follow-up sentence
                # (e.g. "Also, compare...") onto the end of a short (i)/(a)/bullet list item.
                is_list_item = bool(re.match(r"^(?:\([ivxlcdm]+\)|\([a-z]\)|•)\s+", t, re.I))
                is_prev_list_item = bool(re.match(r"^(?:\([ivxlcdm]+\)|\([a-z]\)|•)\s+", prev, re.I))
                is_prev_intro = bool(re.search(r":\s*$", prev))
                is_instruction = bool(self._instr_re.match(t))
                if (
                    not is_list_item
                    and not is_prev_intro
                    and not is_instruction
                    and not (is_prev_list_item and re.match(r"^[A-Z]", t))
                    and (not re.search(r"[.?!:]$", prev) or re.match(r"^[a-z,;)\]]", t))
                ):
                    q["paras"][-1] = f"{prev} {t}"
                    return
            q["paras"].append(t)

        def process_list(list_node: _DomNode, depth: int) -> None:
            nonlocal current_main, current_sub, started_questions
            for child in list_node.children:
                if child.tag != "li":
                    continue
                lbl = child.attrs.get("data-list-text", "").strip()
                # Main question: "1.", "2.", ...
                m_main = re.match(r"^(\d+)\.$", lbl)
                m_roman = re.match(r"^\((i|ii|iii|iv|v|vi|vii|viii|ix|x)\)$", lbl, re.I)
                m_alpha = None if m_roman else re.match(r"^\(([a-z])\)$", lbl, re.I)
                is_bullet = lbl in ("", "•", "▪", "❖")

                if m_main:
                    started_questions = True
                    current_main = int(m_main.group(1))
                    current_sub = ""
                    # Peek first <p> to see if it starts with "(a) " or "(i) "
                    first_p = next((c for c in child.children if c.tag == "p"), None)
                    first_txt = self._collect_text_and_imgs(first_p, html_path.parent)[0] if first_p else ""
                    m_lead_a = re.match(r"^\(([a-z])\)\s+(.*)$", first_txt, re.I)
                    m_lead_i = re.match(r"^\(([ivxlcdm]+)\)\s+(.*)$", first_txt, re.I)
                    if m_lead_a:
                        current_sub = m_lead_a.group(1).lower()
                        q = ensure_q(f"{current_main}{current_sub}")
                        _, imgs = self._collect_text_and_imgs(first_p, html_path.parent)
                        append_para(q, m_lead_a.group(2), imgs)
                        skip_first_p = True
                    elif m_lead_i:
                        current_sub = m_lead_i.group(1).lower()
                        q = ensure_q(f"{current_main}{current_sub}")
                        _, imgs = self._collect_text_and_imgs(first_p, html_path.parent)
                        append_para(q, m_lead_i.group(2), imgs)
                        skip_first_p = True
                    else:
                        q = ensure_q(str(current_main))
                        skip_first_p = False

                    for sub_node in child.children:
                        if sub_node is first_p and skip_first_p:
                            continue
                        if sub_node.tag in ("p", "h1", "h2", "h3", "h4"):
                            t, imgs = self._collect_text_and_imgs(sub_node, html_path.parent)
                            # Handle inline "(d) ..." inside <p> after page break
                            m_inline_sub = re.match(r"^\(([a-z])\)\s+(.*)$", t, re.I)
                            if m_inline_sub and current_main > 0:
                                current_sub = m_inline_sub.group(1).lower()
                                target_q = ensure_q(f"{current_main}{current_sub}")
                                append_para(target_q, m_inline_sub.group(2), imgs)
                            else:
                                append_para(questions_raw[-1], t, imgs)
                        elif sub_node.tag in ("ol", "ul"):
                            process_list(sub_node, depth + 1)
                        elif sub_node.tag == "table":
                            process_table(sub_node)

                elif m_alpha and started_questions:
                    letter = m_alpha.group(1).lower()
                    # Check if we are inside a Roman sub-question (e.g. 3ii -> (a)..(e))
                    if current_sub in ("i", "ii", "iii", "iv", "v") and questions_raw:
                        target_q = questions_raw[-1]
                        first_p_done = False
                        for sub_node in child.children:
                            if sub_node.tag in ("p", "h1", "h2", "h3", "h4"):
                                t, imgs = self._collect_text_and_imgs(sub_node, html_path.parent)
                                if not first_p_done:
                                    append_para(target_q, f"({letter}) {t}", imgs, force_new_para=True)
                                    first_p_done = True
                                else:
                                    append_para(target_q, t, imgs)
                            elif sub_node.tag in ("ol", "ul"):
                                process_list(sub_node, depth + 1)
                    else:
                        current_sub = letter
                        q = ensure_q(f"{current_main}{current_sub}")
                        for sub_node in child.children:
                            if sub_node.tag in ("p", "h1", "h2", "h3", "h4"):
                                t, imgs = self._collect_text_and_imgs(sub_node, html_path.parent)
                                append_para(q, t, imgs)
                            elif sub_node.tag in ("ol", "ul"):
                                process_list(sub_node, depth + 1)
                            elif sub_node.tag == "table":
                                process_table(sub_node)

                elif m_roman and started_questions:
                    rom = m_roman.group(1).lower()
                    # Top-level Roman sub-part (e.g. 3i, 3ii) ONLY when no alpha sub-part exists
                    # and either it's already a Roman sub-question or this Roman item has its own marks/children
                    has_nested_ol = any(c.tag in ("ol", "ul") for c in child.children)
                    first_p_rom = next((c for c in child.children if c.tag == "p"), None)
                    first_rom_txt = self._collect_text_and_imgs(first_p_rom, html_path.parent)[0] if first_p_rom else ""
                    _, rom_m_val, _ = self._split_trailing_marks(first_rom_txt)
                    is_split_roman = (
                        not current_sub
                        and depth <= 2
                        and (has_nested_ol or (rom_m_val is not None and current_main == 3))
                    ) or (current_sub in ("i", "ii", "iii", "iv", "v") and depth <= 2)

                    if is_split_roman:
                        current_sub = rom
                        q = ensure_q(f"{current_main}{current_sub}")
                        for sub_node in child.children:
                            if sub_node.tag in ("p", "h1", "h2", "h3", "h4"):
                                t, imgs = self._collect_text_and_imgs(sub_node, html_path.parent)
                                append_para(q, t, imgs)
                            elif sub_node.tag in ("ol", "ul"):
                                process_list(sub_node, depth + 1)
                            elif sub_node.tag == "table":
                                process_table(sub_node)
                    elif questions_raw:
                        target_q = questions_raw[-1]
                        first_p_done = False
                        for sub_node in child.children:
                            if sub_node.tag in ("p", "h1", "h2", "h3", "h4"):
                                t, imgs = self._collect_text_and_imgs(sub_node, html_path.parent)
                                if not first_p_done:
                                    append_para(target_q, f"({rom}) {t}", imgs, force_new_para=True)
                                    first_p_done = True
                                else:
                                    append_para(target_q, t, imgs)
                            elif sub_node.tag in ("ol", "ul"):
                                process_list(sub_node, depth + 1)

                elif is_bullet and questions_raw:
                    target_q = questions_raw[-1]
                    first_p_done = False
                    for sub_node in child.children:
                        if sub_node.tag in ("p", "h1", "h2", "h3", "h4"):
                            t, imgs = self._collect_text_and_imgs(sub_node, html_path.parent)
                            if not first_p_done:
                                append_para(target_q, f"• {t}", imgs, force_new_para=True)
                                first_p_done = True
                            else:
                                append_para(target_q, t, imgs)

        def handle_text_block(t: str, imgs: list[Path]) -> None:
            nonlocal started_questions, current_main, current_sub
            m_top_q = re.match(r"^(\d+)\.\s+(.*)$", t)
            if m_top_q:
                started_questions = True
                current_main = int(m_top_q.group(1))
                current_sub = ""
                rest = m_top_q.group(2).strip()
                m_lead_a = re.match(r"^\(([a-z])\)\s+(.*)$", rest, re.I)
                if m_lead_a:
                    current_sub = m_lead_a.group(1).lower()
                    q = ensure_q(f"{current_main}{current_sub}")
                    append_para(q, m_lead_a.group(2), imgs)
                else:
                    q = ensure_q(str(current_main))
                    append_para(q, rest, imgs)
                return
            m_top_sub = re.match(r"^\(([a-z])\)\s+(.*)$", t, re.I)
            if m_top_sub and started_questions and current_main > 0 and current_sub not in ("i", "ii", "iii", "iv", "v"):
                current_sub = m_top_sub.group(1).lower()
                q = ensure_q(f"{current_main}{current_sub}")
                append_para(q, m_top_sub.group(2), imgs)
            elif started_questions and questions_raw:
                append_para(questions_raw[-1], t, imgs)

        def process_table(tbl_node: _DomNode) -> None:
            rows: list[_DomNode] = []

            def collect_rows(n: _DomNode) -> None:
                if n.tag == "tr":
                    rows.append(n)
                    return
                for c in n.children:
                    collect_rows(c)

            collect_rows(tbl_node)
            parsed_rows: list[tuple[list[str], list[Path], bool]] = []
            for tr in rows:
                cells: list[str] = []
                row_imgs: list[Path] = []
                has_span = False
                for td in tr.children:
                    if td.tag in ("td", "th"):
                        if td.attrs.get("colspan") or td.attrs.get("rowspan"):
                            has_span = True
                        ct, ci = self._collect_text_and_imgs(td, html_path.parent)
                        cells.append(ct)
                        row_imgs.extend(ci)
                if any(c for c in cells):
                    parsed_rows.append((cells, row_imgs, has_span))

            if not parsed_rows:
                return

            is_q_layout = any(
                re.match(r"^(?:\d+\.\s*(?:\([a-z]+\))?|\([a-z]\))$", r[0][0].strip(), re.I)
                for r in parsed_rows
                if r[0] and r[0][0].strip()
            )
            has_th = any(td.tag == "th" for tr in rows for td in tr.children if td.tag in ("td", "th"))
            prev_q = questions_raw[-1] if questions_raw else None
            last_non_empty = [c.strip() for c in parsed_rows[-1][0] if c.strip()] if parsed_rows else []
            has_empty_in_last = any(not c.strip() for c in parsed_rows[-1][0]) if parsed_rows else False
            last_is_marks = bool(last_non_empty and re.match(r"^\d+(?:\s*[×x*+]\s*\d+)?(?:\s*=\s*\d+)?$", last_non_empty[-1]))
            row0_single_words = sum(1 for c in parsed_rows[0][0] if c.strip() and " " not in c.strip()) >= 3
            prev_mid_sentence = bool(
                prev_q and prev_q["paras"] and not re.search(r"[.?!:]$", prev_q["paras"][-1].strip())
            )
            starts_with_qnum = bool(
                parsed_rows and parsed_rows[0][0] and re.match(r"^\d+\.\s+\S", parsed_rows[0][0][0].strip())
            )
            is_prose_layout = (
                not has_th
                and len(parsed_rows) <= 3
                and (
                    (has_empty_in_last and last_is_marks)
                    or starts_with_qnum
                    or (prev_mid_sentence and row0_single_words)
                )
            )
            if is_q_layout or is_prose_layout or not started_questions or not questions_raw:
                for cells, row_imgs, _ in parsed_rows:
                    non_empty = [c for c in cells if c]
                    if non_empty:
                        handle_text_block(" ".join(non_empty), row_imgs)
                return

            # Real data table inside a question -> preserve as 0-SVG table diagram!
            q = questions_raw[-1]
            q.setdefault("tables", [])
            table_idx = len(q["tables"]) + 1
            local_id = f"m{table_idx}"
            col_count = max(len(r[0]) for r in parsed_rows)
            norm_rows = [r[0] + [""] * (col_count - len(r[0])) for r in parsed_rows]
            has_complex_span = any(r[2] for r in parsed_rows)
            if len(norm_rows) >= 2 and col_count >= 2 and not has_complex_span:
                q["tables"].append({"local_id": local_id, "headers": norm_rows[0], "rows": norm_rows[1:]})
                q["paras"].append(f"{{{{MEDIA:{local_id}}}}}")
            else:
                # Complex merged-header table: flag for Selective Vision AI
                q["force_ai"] = True
                for _, row_imgs, _ in parsed_rows:
                    q["imgs"].extend(row_imgs)

        for top_node in body.children:
            if top_node.tag in ("ol", "ul"):
                process_list(top_node, 1)
            elif top_node.tag == "table":
                process_table(top_node)
            elif top_node.tag in ("p", "h1", "h2", "h3", "h4"):
                t, imgs = self._collect_text_and_imgs(top_node, html_path.parent)
                handle_text_block(t, imgs)

        # Build AssembledQuestion list & check which questions need Selective Vision AI
        assembled: list[AssembledQuestion] = []
        diagrams: dict[str, dict[str, Any]] = {}
        diag_counter = 1
        ai_needed_qnums: list[str] = []

        for q in questions_raw:
            q_num = self.assembler.normalize_q_num(q["q_num"])
            q_text = "\n\n".join(q["paras"]) if not any(
                re.match(r"^(?:\([ivxlcdm]+\)|\([a-z]\)|•)\s+", p, re.I) for p in q["paras"]
            ) else "\n".join(q["paras"])
            q_text = self.assembler.sanitize_text(q_text)
            q_code = f"{prog_prefix}_{subj_slug}_{year}_{month_short}_{set_code}_Q{q_num.upper()}"

            q_media_refs: list[dict[str, str]] = []
            for tbl in q.get("tables", []):
                did = f"DIAG_{diag_counter:03d}"
                diag_counter += 1
                diagrams[did] = {"kind": "table", "headers": tbl["headers"], "rows": tbl["rows"]}
                q_media_refs.append({"id": tbl["local_id"], "diagramId": did})

            has_pua = self._has_unresolved_pua(q_text)
            has_imgs = bool(q["imgs"])
            if has_pua or has_imgs or q.get("force_ai"):
                ai_needed_qnums.append(q_num)

            assembled.append(
                AssembledQuestion(
                    q_num=q_num,
                    question_code=q_code,
                    question_text=q_text,
                    marks=q["marks"],
                    marks_label=self.assembler.sanitize_marks_label(q["marks_label"]),
                    nature="DIAGRAM" if (has_imgs or q_media_refs) else "THEORY",
                    media_refs=q_media_refs,
                )
            )

        # Selective Online Vision AI ONLY for questions with broken math (PUA) or real diagrams
        if ai_needed_qnums and gemini_extractor is not None:
            if log_fn:
                log_fn(f"  [Selective AI] {len(ai_needed_qnums)} question(s) need Vision AI: {ai_needed_qnums}")
            self._enrich_selective_with_ai(
                pdf_path=pdf_path,
                assembled=assembled,
                diagrams=diagrams,
                ai_qnums=set(ai_needed_qnums),
                page_images=page_images,
                program_code=program_code,
                subject_code=subject_code,
                gemini_extractor=gemini_extractor,
                log_fn=log_fn,
            )
        elif ai_needed_qnums and log_fn:
            log_fn(f"  [Acrobat HTML] {len(ai_needed_qnums)} question(s) flagged for math/diagram: {ai_needed_qnums}")

        return PaperDocument(
            paper_id=paper_id,
            program_code=program_code.upper(),
            subject_code=subject_code.upper(),
            year=year,
            session=session,
            month_short=month_short,
            set_code=set_code,
            program_title=program_title,
            subject_line=subject_line,
            time_allowed=time_allowed,
            max_marks=max_marks,
            weightage=weightage,
            note=note,
            source_pdf=str(pdf_path),
            page_images=[str(p) for p in page_images],
            questions=assembled,
            diagrams=diagrams,
        )

    def _enrich_selective_with_ai(
        self,
        pdf_path: Path,
        assembled: list[AssembledQuestion],
        diagrams: dict[str, dict[str, Any]],
        ai_qnums: set[str],
        page_images: list[Path],
        program_code: str,
        subject_code: str,
        gemini_extractor: VisionExtractor,
        log_fn: Any = None,
    ) -> None:
        """Runs Vision AI ONLY on PDF pages that contain flagged math/diagram questions."""
        if not page_images:
            return
        pdf_doc = pymupdf.open(pdf_path)
        page_texts = [re.sub(r"\s+", " ", p.get_text("text")).lower() for p in pdf_doc]
        pdf_doc.close()

        # Find which pages actually contain any flagged question's anchor snippet
        target_pages: set[int] = set()
        for q in assembled:
            if q.q_num not in ai_qnums:
                continue
            words = [w.lower() for w in re.findall(r"[A-Za-z]{4,}", q.question_text)][:4]
            for p_idx, ptxt in enumerate(page_texts):
                if words and all(w in ptxt for w in words[:2]):
                    target_pages.add(p_idx)
                    break
        if not target_pages:
            target_pages = set(range(len(page_images)))

        diag_counter = len(diagrams) + 1
        prev_q: str | None = None
        for p_idx in sorted(target_pages):
            img_path = page_images[p_idx]
            ctx = ExtractionContext(
                program_code=program_code,
                subject_code=subject_code,
                page_index=p_idx,
                total_pages=len(page_images),
                previous_q_num=prev_q,
            )
            res = gemini_extractor.extract_page(img_path, ctx)
            for item in res.questions:
                qn = self.assembler.normalize_q_num(item.q_num)
                prev_q = qn
                if qn not in ai_qnums:
                    continue
                target = next((q for q in assembled if q.q_num == qn), None)
                if not target:
                    continue
                target.question_text = self.assembler.sanitize_text(item.question_text)
                target.nature = item.nature
                if target.marks is None and item.marks is not None:
                    target.marks = item.marks
                    target.marks_label = self.assembler.sanitize_marks_label(item.marks_label)
                for d_idx, diag in enumerate(item.diagrams, start=1):
                    did = f"DIAG_{diag_counter:03d}"
                    diag_counter += 1
                    payload = diag.to_qbank_diagram_payload()
                    diagrams[did] = self.assembler.normalize_diagram_payload(payload)
                    lid = diag.local_id or f"m{d_idx}"
                    target.media_refs.append({"id": lid, "diagramId": did})
                    marker = f"{{{{MEDIA:{lid}}}}}"
                    if marker not in target.question_text:
                        target.question_text = f"{target.question_text}\n{marker}"
                ai_qnums.discard(qn)
                if log_fn:
                    log_fn(f"    -> AI enriched Q{qn} from page {p_idx + 1}")
            if not ai_qnums:
                break
