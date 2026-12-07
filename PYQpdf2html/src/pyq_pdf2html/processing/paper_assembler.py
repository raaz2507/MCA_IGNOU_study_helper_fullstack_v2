from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from ..domain.models import (
    AssembledQuestion,
    DiagramSpec,
    PageExtractionResult,
    PaperDocument,
)


MONTH_MAP = {
    "jan": "JAN", "january": "JAN",
    "feb": "FEB", "february": "FEB",
    "mar": "MAR", "march": "MAR",
    "apr": "APR", "april": "APR",
    "may": "MAY",
    "jun": "JUN", "june": "JUN",
    "jul": "JUL", "july": "JUL",
    "aug": "AUG", "august": "AUG",
    "sep": "SEP", "sept": "SEP", "september": "SEP",
    "oct": "OCT", "october": "OCT",
    "nov": "NOV", "november": "NOV",
    "dec": "DEC", "december": "DEC",
}


class PaperAssembler:
    """SRP: Stitches page-level extractions into a complete PaperDocument with deterministic IDs."""

    UNICODE_MATH_MAP = (
        (r"\\bigleftrightarrow", "↔"), (r"\\leftrightarrow", "↔"),
        (r"\\rightarrow", "→"), (r"\\to(?![a-zA-Z])", "→"),
        (r"\\bigwedge", "∧"), (r"\\land", "∧"), (r"\\wedge", "∧"), (r"\\tand", "∧"),
        (r"\\bigvee", "∨"), (r"\\lor", "∨"), (r"\\vee", "∨"), (r"\\tor(?![a-zA-Z])", "∨"),
        (r"\\bigoplus", "⊕"), (r"\\oplus", "⊕"),
        (r"\\bigequiv", "≡"), (r"\\equiv", "≡"), (r"\\triv", "≡"),
        (r"\\thicksim", "~"), (r"\\thinsim", "~"), (r"\\textasciitilde", "~"), (r"\\sim(?![a-zA-Z])", "~"),
        (r"\\times", "×"), (r"\\leq", "≤"), (r"\\le(?![a-zA-Z])", "≤"),
        (r"\\geq", "≥"), (r"\\ge(?![a-zA-Z])", "≥"), (r"\\neq", "≠"), (r"\\ne(?![a-zA-Z])", "≠"),
        (r"\\notin", "∉"), (r"\\in(?![a-zA-Z])", "∈"),
        (r"\\cup", "∪"), (r"\\cap", "∩"), (r"\\subseteq", "⊆"), (r"\\subset", "⊂"),
        (r"\\forall", "∀"), (r"\\exists", "∃"), (r"\\emptyset", "φ"), (r"\\phi", "φ"), (r"\\Sigma", "Σ"), (r"\\Delta", "Δ"),
    )

    @classmethod
    def sanitize_text(cls, text: str) -> str:
        """Recover eaten JSON-escaped LaTeX, convert logic/set LaTeX to clean Unicode, and normalize newlines."""
        text = re.sub(r"\x08([a-zA-Z]+)", r"\\b\1", text)
        text = re.sub(r"\x0c([a-zA-Z]+)", r"\\f\1", text)
        text = re.sub(r"\r([a-zA-Z]+)", r"\\r\1", text)
        text = re.sub(r"`(\$[^`\n]+\$)`", r"\1", text)
        text = re.sub(r"\$\$([\s\S]*?)\$\$", lambda m: f"${m.group(1).strip()}$", text)
        parts = re.split(r"(\$[^$]*?\$)", text)
        for i, part in enumerate(parts):
            if part.startswith("$"):
                part = re.sub(r"\t([a-zA-Z]+)", r"\\t\1", part)
                part = re.sub(r"\\n(?![a-zA-Z])", " ", part)
                part = re.sub(r"\s*\n\s*", " ", part)
                for pat, uni in cls.UNICODE_MATH_MAP:
                    part = re.sub(pat, uni, part)
                parts[i] = part
            else:
                part = part.replace("\\n", "\n")
                for pat, uni in cls.UNICODE_MATH_MAP:
                    part = re.sub(pat, uni, part)
                parts[i] = part
        out = "".join(parts).strip()
        out = re.sub(r"`\s*(\d)", r"₹ \1", out)
        # Normalize wide-spaced trailing marks on (i)/(a) sub-items to [marks]
        out = re.sub(r"(?m)^(\((?:[ivxlcdm]+|[a-z])\)\s+.+?)\s{3,}(\d+(?:\s*[+×]\s*\d+)*)$", r"\1 [\2]", out)
        if "symmetric difference" in out.lower() and "⊕" in out:
            out = out.replace("⊕", "Δ")
        return out

    @staticmethod
    def sanitize_marks_label(label: str | None) -> str | None:
        if not label:
            return None
        cleaned = label.replace("$", "").replace("\\times", "×").strip()
        return re.sub(r"\s+", "", cleaned) or None

    @classmethod
    def normalize_diagram_payload(cls, payload: dict[str, Any]) -> dict[str, Any]:
        """Sanitize table cells and ensure graph/tree node coordinates fit inside 0..100 viewBox space."""
        if payload.get("kind") == "table":
            def clean_cell(val: Any) -> Any:
                if not isinstance(val, str):
                    return val
                s = cls.sanitize_text(val)
                return re.sub(r"^\$([^$\\{}^_]+)\$$", r"\1", s)

            if isinstance(payload.get("headers"), list):
                payload["headers"] = [clean_cell(h) for h in payload["headers"]]
            if isinstance(payload.get("rows"), list):
                payload["rows"] = [[clean_cell(c) for c in r] if isinstance(r, list) else r for r in payload["rows"]]
            return payload
        nodes = payload.get("nodes")
        if not isinstance(nodes, list) or not nodes:
            return payload
        xs = [float(n["x"]) for n in nodes if isinstance(n.get("x"), (int, float))]
        ys = [float(n["y"]) for n in nodes if isinstance(n.get("y"), (int, float))]
        if xs and (min(xs) < 0 or max(xs) > 100):
            lo, hi = min(xs), max(xs)
            span = (hi - lo) or 1.0
            for n in nodes:
                if isinstance(n.get("x"), (int, float)):
                    n["x"] = round(10.0 + ((float(n["x"]) - lo) / span) * 80.0, 1)
        if ys and (min(ys) < 0 or max(ys) > 100):
            lo, hi = min(ys), max(ys)
            span = (hi - lo) or 1.0
            for n in nodes:
                if isinstance(n.get("y"), (int, float)):
                    n["y"] = round(10.0 + ((float(n["y"]) - lo) / span) * 80.0, 1)
        return payload

    @staticmethod
    def normalize_q_num(raw: str) -> str:
        cleaned = re.sub(r"[^0-9a-zA-Z]", "", raw).lower()
        return cleaned or raw.strip().lower()

    @staticmethod
    def guess_session_from_filename(stem: str) -> tuple[int, str, str]:
        year_m = re.search(r"(20\d{2})", stem)
        year = int(year_m.group(1)) if year_m else 2024
        month_short = "TEE"
        session_month = "TEE"
        for token in re.split(r"[_\-\s]+", stem.lower()):
            if token in MONTH_MAP:
                month_short = MONTH_MAP[token]
                session_month = token.capitalize()
                break
        session = f"{session_month}, {year}" if month_short != "TEE" else f"TEE, {year}"
        return year, session, month_short

    @staticmethod
    def guess_set_code_from_filename(stem: str) -> str | None:
        m = re.search(r"(?:^|[_\-\s])set[_\-\s]*(\d+|[a-z])(?:$|[_\-\s])", stem, re.IGNORECASE)
        return f"SET{m.group(1).upper()}" if m else None

    @classmethod
    def build_paper_id_and_set(cls, subject_code: str, stem: str) -> tuple[str, int, str, str, str]:
        """Return (paper_id, year, session, month_short, set_code) preserving Set-N suffix when present."""
        year, session, month_short = cls.guess_session_from_filename(stem)
        subj_slug = re.sub(r"[^A-Za-z0-9]", "", subject_code).lower()
        explicit_set = cls.guess_set_code_from_filename(stem)
        if explicit_set:
            return f"{subj_slug}_{year}_{month_short.lower()}_{explicit_set.lower()}", year, session, month_short, explicit_set
        return f"{subj_slug}_{year}_{month_short.lower()}", year, session, month_short, "SET1"

    @staticmethod
    def parse_month_short(session: str, fallback: str) -> str:
        for word in re.findall(r"[A-Za-z]+", session.lower()):
            if word in MONTH_MAP:
                return MONTH_MAP[word]
        return fallback

    def assemble(
        self,
        program_code: str,
        subject_code: str,
        pdf_path: Path,
        page_images: list[Path],
        pages: list[PageExtractionResult],
    ) -> PaperDocument:
        paper_id, default_year, default_session, default_month, set_code = self.build_paper_id_and_set(
            subject_code, pdf_path.stem
        )

        session = default_session if default_month != "TEE" else (next((p.session for p in pages if p.session), None) or default_session)
        year = default_year
        month_short = default_month
        program_title = next((p.program_title for p in pages if p.program_title), None)
        subject_line = next((p.subject_line for p in pages if p.subject_line), None)
        time_allowed = next((p.time_allowed for p in pages if p.time_allowed), None)
        max_marks = next((p.max_marks for p in pages if p.max_marks is not None), None)
        weightage = next((p.weightage for p in pages if p.weightage), None)
        note = next((p.note for p in pages if p.note), None)
        if note:
            note = re.sub(r"\s+(?=(?:\([ivxlcdm]+\)|\d+\.)\s+[A-Z])", "\n", note.strip())

        subj_slug = re.sub(r"[^A-Za-z0-9]", "", subject_code).upper()
        prog_prefix = program_code.split("_")[0].upper()

        diagrams: dict[str, dict[str, Any]] = {}
        diagram_hash_to_id: dict[str, str] = {}
        diag_counter = 1

        def register_diagram(spec: DiagramSpec) -> str:
            nonlocal diag_counter
            payload = self.normalize_diagram_payload(spec.to_qbank_diagram_payload())
            sig = json.dumps(payload, sort_keys=True, ensure_ascii=False)
            if sig in diagram_hash_to_id:
                return diagram_hash_to_id[sig]
            diag_id = f"DIAG_{diag_counter:03d}"
            diagrams[diag_id] = payload
            diagram_hash_to_id[sig] = diag_id
            diag_counter += 1
            return diag_id

        assembled_questions: list[AssembledQuestion] = []
        seen_q_nums: set[str] = set()
        max_main_seen = 0

        for page in sorted(pages, key=lambda p: p.page_index):
            if page.continuation_text and assembled_questions:
                cont = self.sanitize_text(page.continuation_text)
                first_q_text = self.sanitize_text(page.questions[0].question_text) if page.questions else ""
                is_duplicate = bool(first_q_text and cont and (cont in first_q_text or first_q_text in cont))
                if cont and not is_duplicate:
                    last_q = assembled_questions[-1]
                    prev_txt = last_q.question_text.rstrip()
                    is_mid_sentence = bool(
                        prev_txt
                        and (not re.search(r"[.?!:]$", prev_txt) or re.match(r"^[a-z,;)\]]", cont))
                    )
                    sep = " " if is_mid_sentence else "\n"
                    last_q.question_text = f"{prev_txt}{sep}{cont}".strip()
            if assembled_questions and (page.continuation_marks is not None or page.continuation_marks_label):
                last_q = assembled_questions[-1]
                if last_q.marks is None and page.continuation_marks is not None:
                    last_q.marks = page.continuation_marks
                    last_q.marks_label = self.sanitize_marks_label(page.continuation_marks_label or str(page.continuation_marks))
            if page.continuation_diagrams and assembled_questions:
                last_q = assembled_questions[-1]
                first_q_sigs = {
                    json.dumps(self.normalize_diagram_payload(d.to_qbank_diagram_payload()), sort_keys=True, ensure_ascii=False)
                    for d in (page.questions[0].diagrams if page.questions else [])
                }
                prev_looks_complete = bool(re.search(r"[.?!]$", last_q.question_text.rstrip()))
                for c_diag in page.continuation_diagrams:
                    c_sig = json.dumps(self.normalize_diagram_payload(c_diag.to_qbank_diagram_payload()), sort_keys=True, ensure_ascii=False)
                    if c_sig in first_q_sigs or (not page.continuation_text and prev_looks_complete):
                        continue
                    # If previous question already has a table diagram that hasn't ended with Total
                    # and the continuation table has no new headers, merge rows into the previous table!
                    merged_into_prev = False
                    has_own_headers = bool(c_diag.headers or c_diag.headerRows)
                    if c_diag.kind == "table" and c_diag.rows and not has_own_headers and last_q.media_refs:
                        prev_did = last_q.media_refs[-1].get("diagramId", "")
                        prev_diag = diagrams.get(prev_did)
                        if prev_diag and prev_diag.get("kind") == "table" and isinstance(prev_diag.get("rows"), list):
                            last_row_first = str(prev_diag["rows"][-1][0]).strip().lower() if prev_diag["rows"] and prev_diag["rows"][-1] else ""
                            prev_cols = len(prev_diag["rows"][0]) if prev_diag["rows"] else len(prev_diag.get("headers") or [])
                            new_cols = len(c_diag.rows[0]) if c_diag.rows else 0
                            if last_row_first != "total" and (prev_cols == new_cols or prev_cols == 0):
                                prev_diag["rows"].extend(c_diag.rows)
                                merged_into_prev = True
                    if merged_into_prev:
                        continue
                    did = register_diagram(c_diag)
                    local_id = c_diag.local_id or f"m{len(last_q.media_refs) + 1}"
                    if any(r.get("id") == local_id for r in last_q.media_refs):
                        local_id = f"m{len(last_q.media_refs) + 1}"
                    last_q.media_refs.append({"id": local_id, "diagramId": did})
                    marker = f"{{{{MEDIA:{local_id}}}}}"
                    if marker not in last_q.question_text:
                        last_q.question_text = f"{last_q.question_text}\n{marker}"

            for item in page.questions:
                q_num = self.normalize_q_num(item.q_num)
                m_main = re.match(r"^(\d+)", q_num)
                main_n = int(m_main.group(1)) if m_main else 0
                is_sub = bool(re.match(r"^\d+[a-z]+$", q_num))
                if is_sub and main_n > max_main_seen + 1:
                    corrected_main = max_main_seen or 1
                    q_num = re.sub(r"^\d+", str(corrected_main), q_num)
                    main_n = corrected_main
                elif is_sub and 0 < main_n < max_main_seen and q_num in seen_q_nums:
                    sub_suffix = re.sub(r"^\d+", "", q_num)
                    if f"{max_main_seen}{sub_suffix}" not in seen_q_nums:
                        q_num = f"{max_main_seen}{sub_suffix}"
                        main_n = max_main_seen
                if q_num in seen_q_nums and main_n == 1 and max_main_seen >= 2:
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
                        questions=assembled_questions,
                        diagrams=diagrams,
                    )
                # If the same q_num is emitted again immediately on the next page (e.g. a multi-page passage or diagram),
                # merge its text/diagrams/marks into the previous question instead of creating a duplicate q_num.
                if assembled_questions and assembled_questions[-1].q_num == q_num:
                    prev_q = assembled_questions[-1]
                    cont = re.sub(r"\{\{MEDIA:[^}]+\}\}", "", self.sanitize_text(item.question_text)).strip()
                    if cont and cont not in prev_q.question_text:
                        prev_txt = prev_q.question_text.rstrip()
                        is_mid_sentence = bool(
                            prev_txt
                            and (not re.search(r"[.?!:]$", prev_txt) or re.match(r"^[a-z,;)\]]", cont))
                        )
                        sep = " " if is_mid_sentence else "\n\n"
                        prev_q.question_text = f"{prev_txt}{sep}{cont}".strip()
                    existing_dids = {r.get("diagramId") for r in prev_q.media_refs}
                    for d_idx, diag in enumerate(item.diagrams, start=1):
                        did = register_diagram(diag)
                        if did not in existing_dids:
                            existing_dids.add(did)
                            local_id = f"m{len(prev_q.media_refs) + 1}"
                            prev_q.media_refs.append({"id": local_id, "diagramId": did})
                            prev_q.question_text = f"{prev_q.question_text.rstrip()}\n{{{{MEDIA:{local_id}}}}}"
                            prev_q.nature = "DIAGRAM" if prev_q.nature == "THEORY" else prev_q.nature
                    if prev_q.marks is None and item.marks is not None:
                        prev_q.marks = item.marks
                        prev_q.marks_label = self.sanitize_marks_label(item.marks_label)
                    continue

                seen_q_nums.add(q_num)
                max_main_seen = max(max_main_seen, main_n)
                is_sub = bool(re.match(r"^\d+[a-z]+$", q_num))
                question_code = f"{prog_prefix}_{subj_slug}_{year}_{month_short}_{set_code}_Q{q_num.upper()}"
                text = self.sanitize_text(item.question_text)
                if is_sub:
                    sub_letter = re.sub(r"^\d+", "", q_num)
                    if len(sub_letter) == 1:
                        text = re.sub(rf"^\({re.escape(sub_letter)}\)\s*", "", text, flags=re.IGNORECASE).strip()
                elif main_n > 0:
                    # Strip redundant leading "2. " after optional SECTION header/subtitle lines
                    text = re.sub(
                        rf"^((?:SECTION[\s\-–:]*(?:\d+|[A-Z])\b[^\n]*\n(?:\([^)]+\)\n)?(?:Note\s*:[^\n]*\n)?)\s*){main_n}\.\s+",
                        r"\1",
                        text,
                        flags=re.IGNORECASE,
                    )

                # If Gemini split Roman sub-parts (i), (ii), (iii), (iv), (v)... of a numeric parent question
                # (e.g. 5i..5v when 5a was not seen), merge them back into the numeric parent (5) so 5ii isn't
                # mis-parsed as 5i + i.
                m_num_rom = re.match(r"^(\d+)(i|ii|iii|iv|v|vi|vii|viii|ix|x)$", q_num)
                if m_num_rom and not item.diagrams and f"{m_num_rom.group(1)}a" not in seen_q_nums:
                    parent_num, rom = m_num_rom.group(1), m_num_rom.group(2)
                    parent_q = next((aq for aq in reversed(assembled_questions) if aq.q_num == parent_num), None)
                    if parent_q is not None:
                        clean_body = re.sub(rf"^\({re.escape(rom)}\)\s*", "", text, flags=re.IGNORECASE).strip()
                        parent_q.question_text = f"{parent_q.question_text.rstrip()}\n({rom}) {clean_body}".strip()
                        if parent_q.marks is None and item.marks is not None:
                            parent_q.marks = item.marks
                            parent_q.marks_label = self.sanitize_marks_label(item.marks_label)
                        continue

                # If Gemini split sub-parts (i), (ii)... of an alpha question (e.g. 1ai..1aiv) into separate items,
                # merge them back into the parent alpha question (1a) so they render as a clean nested (i)..(iv) list.
                m_alpha_rom = re.match(r"^(\d+[a-z])(i|ii|iii|iv|v|vi|vii|viii|ix|x)$", q_num)
                if m_alpha_rom and not item.diagrams:
                    parent_num, rom = m_alpha_rom.group(1), m_alpha_rom.group(2)
                    parent_q = next((aq for aq in reversed(assembled_questions) if aq.q_num == parent_num), None)
                    if parent_q is not None:
                        clean_body = re.sub(rf"^\({re.escape(rom)}\)\s*", "", text, flags=re.IGNORECASE).strip()
                        parent_q.question_text = f"{parent_q.question_text.rstrip()}\n({rom}) {clean_body}".strip()
                        if parent_q.marks is None and item.marks is not None:
                            parent_q.marks = item.marks
                            parent_q.marks_label = self.sanitize_marks_label(item.marks_label)
                        continue

                # If Gemini split only "(i)" into e.g. "2i" while keeping "(ii), (iii)..." inside its text,
                # merge "(i) ..." back into parent stem "2" so (i)..(iv) render at the same indentation level.
                if (
                    re.match(r"^\d+i$", q_num)
                    and assembled_questions
                    and assembled_questions[-1].q_num == str(main_n)
                    and re.search(r"(?:^|\n)\((?:i|ii)\)\s+", text, flags=re.IGNORECASE)
                    and not item.diagrams
                ):
                    prefix = "" if re.match(r"^\(i\)\s+", text, flags=re.IGNORECASE) else "(i) "
                    assembled_questions[-1].question_text = f"{assembled_questions[-1].question_text.rstrip()}\n{prefix}{text}".strip()
                    continue

                marks = item.marks
                marks_label = self.sanitize_marks_label(item.marks_label)
                if marks is not None or marks_label:
                    q_lines = text.splitlines()
                    if q_lines:
                        lbl = marks_label or str(marks)
                        q_lines[0] = re.sub(rf"(:)\s*{re.escape(lbl)}\s*$", r"\1", q_lines[0], flags=re.IGNORECASE)
                    cleaned_lines: list[str] = []
                    for l_idx, ql in enumerate(q_lines):
                        s_ql = ql.strip()
                        if l_idx in (1, 2) and (
                            (marks is not None and s_ql == str(marks))
                            or (marks_label and s_ql.lower() == marks_label.lower())
                        ):
                            continue
                        cleaned_lines.append(ql)
                    text = "\n".join(cleaned_lines).strip()

                media_refs: list[dict[str, str]] = []
                has_inline_latex_matrix = bool(re.search(r"\\begin\{[bpvV]?matrix\}", text))
                for idx, diag in enumerate(item.diagrams, start=1):
                    if diag.kind == "matrix" and has_inline_latex_matrix and f"{{{{MEDIA:{diag.local_id or f'm{idx}'}}}}}" not in text:
                        continue
                    did = register_diagram(diag)
                    local_id = diag.local_id or f"m{idx}"
                    media_refs.append({"id": local_id, "diagramId": did})
                    marker = f"{{{{MEDIA:{local_id}}}}}"
                    if marker not in text:
                        text = f"{text}\n{marker}"

                q_obj = AssembledQuestion(
                    q_num=q_num,
                    question_code=question_code,
                    question_text=text,
                    marks=marks,
                    marks_label=marks_label,
                    nature=item.nature,
                    media_refs=media_refs,
                )

                # Auto-split collapsed alpha sub-parts like "1a: Going concern (b) Accrual (c) Matching"
                m_sub_alpha = re.match(r"^(\d+)([a-z])$", q_num)
                if (
                    m_sub_alpha
                    and marks is None
                    and not media_refs
                    and "(i)" not in text.lower()
                ):
                    main_prefix, start_ch = m_sub_alpha.group(1), m_sub_alpha.group(2)
                    next_ch = chr(ord(start_ch) + 1)
                    if re.search(rf"(?:^|\s|\n)\({next_ch}\)\s+", text, flags=re.IGNORECASE):
                        parts = re.split(r"(?:^|\s+|\n+)\(([a-z])\)\s+", text, flags=re.IGNORECASE)
                        if len(parts) >= 3:
                            first_txt = parts[0].strip()
                            if first_txt:
                                q_obj.question_text = first_txt
                                assembled_questions.append(q_obj)
                            for p_idx in range(1, len(parts) - 1, 2):
                                sub_ch = parts[p_idx].lower()
                                sub_body = parts[p_idx + 1].strip()
                                sub_qnum = f"{main_prefix}{sub_ch}"
                                seen_q_nums.add(sub_qnum)
                                assembled_questions.append(
                                    AssembledQuestion(
                                        q_num=sub_qnum,
                                        question_code=f"{prog_prefix}_{subj_slug}_{year}_{month_short}_{set_code}_Q{sub_qnum.upper()}",
                                        question_text=sub_body,
                                        marks=None,
                                        marks_label=None,
                                        nature=item.nature,
                                        media_refs=[],
                                    )
                                )
                            continue

                assembled_questions.append(q_obj)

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
            questions=assembled_questions,
            diagrams=diagrams,
        )
