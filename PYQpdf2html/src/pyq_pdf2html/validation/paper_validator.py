from __future__ import annotations

import re
from ..domain.models import PaperDocument, ValidationReport


class PaperValidator:
    """SRP: Deterministic zero-token validator for assembled PaperDocument objects."""

    PUA_RE = re.compile(r"[\uf000-\uf8ff]")
    CTRL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\r]")
    LITERAL_NL_RE = re.compile(r"\\n(?![a-zA-Z])")
    AI_LEAK_RE = re.compile(r"\b(looking closely at the image|let's write|let us write|actually the text is|or something\? wait:)\b", re.IGNORECASE)
    BAD_LATEX_RE = re.compile(r"\\(tag|tand|triv|tor|textasciitilde|bigequiv|thinsim)\b")
    MEDIA_TAG_RE = re.compile(r"\{\{MEDIA:([^}]+)\}\}")

    def validate(self, doc: PaperDocument) -> ValidationReport:
        errors: list[str] = []
        warnings: list[str] = []

        if not doc.questions:
            errors.append("No questions extracted from paper.")
            return ValidationReport(is_valid=False, errors=errors, warnings=warnings)

        seen_qnums: set[str] = set()
        seen_codes: set[str] = set()
        mains_with_marks = {q.q_num for q in doc.questions if q.q_num.isdigit() and q.marks is not None}
        mains_with_sub_marks = {
            re.match(r"^(\d+)[a-z]+$", q.q_num).group(1)  # type: ignore[union-attr]
            for q in doc.questions
            if re.match(r"^(\d+)[a-z]+$", q.q_num) and q.marks is not None
        }

        for idx, q in enumerate(doc.questions):
            if q.q_num in seen_qnums:
                errors.append(f"Duplicate q_num detected: {q.q_num}")
            seen_qnums.add(q.q_num)

            if q.question_code in seen_codes:
                errors.append(f"Duplicate question_code detected: {q.question_code}")
            seen_codes.add(q.question_code)

            clean_q = re.sub(r"\{\{MEDIA:[^}]+\}\}", "", q.question_text).strip()
            if not clean_q:
                errors.append(f"Question {q.q_num} has empty text.")

            if idx > 0:
                prev_clean = re.sub(r"\{\{MEDIA:[^}]+\}\}", "", doc.questions[idx - 1].question_text).strip()
                if len(clean_q) > 20 and clean_q in prev_clean:
                    errors.append(
                        f"Question {q.q_num} text appears duplicated inside previous question {doc.questions[idx - 1].q_num}."
                    )

            if self.PUA_RE.search(q.question_text):
                errors.append(f"Question {q.q_num} still contains unmapped PUA symbol characters.")

            if self.CTRL_RE.search(q.question_text):
                errors.append(
                    f"Question {q.q_num} contains broken JSON escape control chars (likely unescaped LaTeX like \\rightarrow)."
                )

            if self.LITERAL_NL_RE.search(q.question_text):
                warnings.append(f"Question {q.q_num} contains literal '\\n' text instead of a newline.")

            if self.AI_LEAK_RE.search(q.question_text):
                errors.append(f"Question {q.q_num} contains leaked AI reasoning text.")

            if self.BAD_LATEX_RE.search(q.question_text):
                errors.append(f"Question {q.q_num} contains invalid/unconverted LaTeX macro.")

            # Validate MEDIA placeholder <-> diagramId consistency
            tag_ids = set(self.MEDIA_TAG_RE.findall(q.question_text))
            ref_ids = {ref.get("id", "") for ref in q.media_refs}
            if tag_ids != ref_ids:
                errors.append(
                    f"Question {q.q_num} media mismatch: placeholders={sorted(tag_ids)} vs refs={sorted(ref_ids)}"
                )
            for ref in q.media_refs:
                did = ref.get("diagramId", "")
                if did not in doc.diagrams:
                    errors.append(f"Question {q.q_num} references missing diagramId '{did}'.")

            # Check balanced inline math delimiters ($)
            unescaped_dollars = len(re.findall(r"(?<!\\)\$", q.question_text))
            if unescaped_dollars % 2 != 0:
                warnings.append(f"Question {q.q_num} has odd number of '$' math delimiters ({unescaped_dollars}).")

            if q.marks is None:
                m_sub = re.match(r"^(\d+)[a-z]+$", q.q_num)
                has_parent_marks = bool(m_sub and m_sub.group(1) in mains_with_marks)
                has_child_marks = q.q_num.isdigit() and q.q_num in mains_with_sub_marks
                has_inline_sub_marks = bool(re.search(r"\[\d+\]\s*$", q.question_text, flags=re.MULTILINE))
                if not has_parent_marks and not has_child_marks and not has_inline_sub_marks:
                    warnings.append(f"Question {q.q_num} has no marks extracted.")

        # Check for suspicious 2-column sub-letter jumps within same main question (e.g. 1a -> 1f)
        by_main: dict[int, list[str]] = {}
        for q in doc.questions:
            m = re.match(r"^(\d+)([a-z])?$", q.q_num)
            if m and m.group(2):
                by_main.setdefault(int(m.group(1)), []).append(m.group(2))
        for main_num, subs in by_main.items():
            expected = [chr(ord("a") + i) for i in range(len(subs))]
            if subs != expected:
                warnings.append(
                    f"Question {main_num} sub-parts order/sequence looks unusual: {subs} (expected {expected})."
                )

        for did, payload in doc.diagrams.items():
            svg = payload.get("content") or payload.get("svg")
            if isinstance(svg, str) and "$" in svg:
                warnings.append(f"Diagram {did} contains '$' inside SVG (KaTeX does not render inside SVG).")
            if payload.get("kind") == "table":
                hdrs = payload.get("headers") or []
                rows = payload.get("rows") or []
                if hdrs and rows and any(len(r) != len(hdrs) for r in rows):
                    warnings.append(f"Table {did} has column count mismatch between headers ({len(hdrs)}) and rows.")

        # Auto Marks-Sum Audit against doc.max_marks (accounting for viva-voce marks in lab papers)
        if doc.max_marks:
            total_marks = 0
            for q in doc.questions:
                if q.marks is not None:
                    total_marks += q.marks
                else:
                    for m_str in re.findall(r"\[(\d+)\]\s*$", q.question_text, flags=re.MULTILINE):
                        total_marks += int(m_str)
            note_lower = (doc.note or "").lower()
            viva_marks = 0
            m_viva = re.search(
                r"(?:(\d+)\s*marks?\s*(?:is\s+of|is\s+for|for|of)\s*viva[\s-]*voce|viva[\s-]*voce\s*(?:carries|is\s+of|of|:|-)?\s*(\d+)\s*marks?)",
                note_lower,
            )
            if m_viva:
                viva_marks = int(m_viva.group(1) or m_viva.group(2))
                if "two sections" in note_lower and "each section" in note_lower:
                    viva_marks *= 2
            effective_max = max(0, doc.max_marks - viva_marks)
            is_all_compulsory = "all questions" in note_lower and "any" not in note_lower
            if total_marks < effective_max:
                warnings.append(
                    f"Extracted marks total ({total_marks}) is less than Maximum Marks ({effective_max}) — check for missing question/marks."
                )
            elif is_all_compulsory and total_marks != effective_max:
                warnings.append(
                    f"Extracted marks total ({total_marks}) does not match Maximum Marks ({effective_max})."
                )

        return ValidationReport(is_valid=len(errors) == 0, errors=errors, warnings=warnings)
