import re
from .models import ExtractedMedia, ExtractedPaper, ExtractedQuestion
from .pdf_cleaner import TextLine


class QuestionParser:
    """Parses cleaned PDF lines into structured exam paper metadata and numbered questions."""

    MAIN_Q_RE = re.compile(r"^(\d+)\.\s*(.*)$")
    SUB_Q_RE = re.compile(r"^\(([a-z])\)\s*(.*)$", re.IGNORECASE)
    COMBINED_Q_RE = re.compile(r"^(\d+)\.\s*\(([a-z])\)\s*(.*)$", re.IGNORECASE)
    MARKS_END_RE = re.compile(r"\s+(\d{1,2})\s*$")
    MARKS_SPLIT_END_RE = re.compile(r"\s+(\d+(?:\s*[+×x]\s*\d+)+(?:\s*=\s*\d+)?)\s*$")
    MARKS_SOLO_RE = re.compile(r"^(\d+(?:\s*[+×x]\s*\d+)*(?:\s*=\s*\d+)?)$")

    def parse_paper(
        self,
        lines: list[TextLine],
        media_items: list[ExtractedMedia],
        program_code: str,
        subject_code: str,
        default_session: str,
        default_year: int,
    ) -> ExtractedPaper:
        header_lines: list[TextLine] = []
        body_lines: list[TextLine] = []
        in_body = False

        for ln in lines:
            if not in_body and (
                self.COMBINED_Q_RE.match(ln.text)
                or self.MAIN_Q_RE.match(ln.text)
                or self.SUB_Q_RE.match(ln.text)
            ):
                in_body = True
            if in_body:
                body_lines.append(ln)
            else:
                header_lines.append(ln)

        header_text = "\n".join(l.text for l in header_lines)
        session = self._extract_session(header_text) or default_session
        year_m = re.search(r"(20\d{2})", session)
        year = int(year_m.group(1)) if year_m else default_year
        month_m = re.search(
            r"\b(January|February|March|April|May|June|July|August|September|October|November|December)\b",
            session,
            re.IGNORECASE,
        )
        month_short = month_m.group(1)[:3].upper() if month_m else "TEE"
        note = self._extract_note(header_lines)

        subj_slug = subject_code.upper().replace("-", "")
        prog_prefix = program_code.split("_")[0].upper()
        paper_id = f"{subj_slug.lower()}_{year}_{month_short.lower()}"

        questions = self._parse_questions(body_lines, media_items, prog_prefix, subj_slug, year, month_short)
        return ExtractedPaper(
            id=paper_id,
            year=year,
            session=session,
            month_short=month_short,
            set_code="SET1",
            note=note,
            questions=questions,
        )

    def _parse_questions(
        self,
        body_lines: list[TextLine],
        media_items: list[ExtractedMedia],
        prog_prefix: str,
        subj_slug: str,
        year: int,
        month_short: str,
    ) -> list[ExtractedQuestion]:
        raw_buckets: list[dict] = []
        current_main = 0
        current: dict | None = None

        def flush():
            if current is not None:
                raw_buckets.append(current)

        for ln in body_lines:
            txt = ln.text
            comb = self.COMBINED_Q_RE.match(txt)
            if comb:
                flush()
                current_main = int(comb.group(1))
                sub = comb.group(2).lower()
                rest = comb.group(3).strip()
                current = self._new_bucket(f"{current_main}{sub}", ln, rest)
                continue

            main_m = self.MAIN_Q_RE.match(txt)
            if main_m and int(main_m.group(1)) <= 10:
                num = int(main_m.group(1))
                rest = main_m.group(2).strip()
                if not rest:
                    current_main = num
                    continue
                flush()
                current_main = num
                current = self._new_bucket(str(current_main), ln, rest)
                continue

            sub_m = self.SUB_Q_RE.match(txt)
            if sub_m and current_main > 0:
                sub = sub_m.group(1).lower()
                # Do not split Roman sub-bullets like (i), (ii), (v) into separate sub-questions
                if sub in ("i", "v", "x") and current is not None:
                    current["lines"].append(ln)
                    continue
                flush()
                rest = sub_m.group(2).strip()
                current = self._new_bucket(f"{current_main}{sub}", ln, rest)
                continue

            if current is not None:
                current["lines"].append(ln)

        flush()

        # Attach each extracted media item to the latest question starting above/on the same page
        for m in media_items:
            owner = None
            for b in raw_buckets:
                start_ln: TextLine = b["start"]
                if (start_ln.page_index, start_ln.y0) <= (m.page_index, m.y_top + 12):
                    owner = b
                else:
                    break
            if owner is not None:
                owner["media"].append(m)

        questions: list[ExtractedQuestion] = []
        for b in raw_buckets:
            q_num = b["q_num"]
            q_code = f"{prog_prefix}_{subj_slug}_{year}_{month_short}_SET1_Q{q_num.upper()}"
            joined_text, marks, marks_label = self._join_lines_and_extract_marks(b["text_parts"], b["lines"])

            for idx, m in enumerate(b["media"], start=1):
                m.id = f"m{idx}"
                joined_text = f"{joined_text}\n{{{{MEDIA:{m.id}}}}}"

            nature = "DIAGRAM" if any(m.kind in ("svg", "image") for m in b["media"]) else "THEORY"
            questions.append(
                ExtractedQuestion(
                    q_num=q_num,
                    question_code=q_code,
                    text=joined_text,
                    marks=marks,
                    marks_label=marks_label,
                    nature=nature,
                    media=b["media"],
                )
            )
        return questions

    @staticmethod
    def _new_bucket(q_num: str, start_line: TextLine, initial_text: str) -> dict:
        return {
            "q_num": q_num,
            "start": start_line,
            "text_parts": [initial_text] if initial_text else [],
            "lines": [],
            "media": [],
        }

    @staticmethod
    def _parse_marks_expr(raw: str) -> tuple[int | None, str | None]:
        cleaned = re.sub(r"\s+", "", raw)
        if cleaned.isdigit():
            val = int(cleaned)
            return (val, None) if val in (2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20) else (None, None)
        if "=" in cleaned:
            rhs = cleaned.split("=")[-1]
            if rhs.isdigit():
                val = int(rhs)
                if 1 <= val <= 40:
                    return val, cleaned
        if "+" in cleaned:
            parts = cleaned.split("+")
            if all(p.isdigit() for p in parts):
                val = sum(int(p) for p in parts)
                if 2 <= val <= 40:
                    return val, cleaned
        m_mul = re.match(r"^(\d+)[×x](\d+)$", cleaned, re.IGNORECASE)
        if m_mul:
            val = int(m_mul.group(1)) * int(m_mul.group(2))
            if 2 <= val <= 40:
                return val, cleaned
        return None, None

    def _join_lines_and_extract_marks(
        self, initial_parts: list[str], extra_lines: list[TextLine]
    ) -> tuple[str, int | None, str | None]:
        all_texts = list(initial_parts)
        marks: int | None = None
        marks_label: str | None = None

        # Merge lines into clean paragraphs without breaking sentences mid-line
        for ln in extra_lines:
            t = ln.text.strip()
            if not t:
                continue
            solo_m = self.MARKS_SOLO_RE.match(t)
            if solo_m and ln.x0 >= ln.page_width * 0.65:
                parsed_val, parsed_lbl = self._parse_marks_expr(solo_m.group(1))
                if parsed_val is not None:
                    marks, marks_label = parsed_val, parsed_lbl
                    continue
            all_texts.append(t)

        joined = " ".join(all_texts)
        joined = re.sub(r"\s+", " ", joined).strip()

        # Check trailing split or single marks attached to end of text
        if marks is None:
            split_m = self.MARKS_SPLIT_END_RE.search(joined)
            if split_m:
                parsed_val, parsed_lbl = self._parse_marks_expr(split_m.group(1))
                if parsed_val is not None:
                    marks, marks_label = parsed_val, parsed_lbl
                    joined = joined[: split_m.start()].strip()
        if marks is None:
            end_m = self.MARKS_END_RE.search(joined)
            if end_m:
                parsed_val, parsed_lbl = self._parse_marks_expr(end_m.group(1))
                if parsed_val is not None:
                    marks, marks_label = parsed_val, parsed_lbl
                    joined = joined[: end_m.start()].strip()

        # Preserve clean line breaks before sub-parts like (i), (ii), Text :, Pattern :
        joined = re.sub(r"\s+(\((?:i|ii|iii|iv|v)\))", r"\n\1", joined, flags=re.IGNORECASE)
        joined = re.sub(r"\s+(Text\s*:|Pattern\s*:)", r"\n\1", joined)
        return joined.strip(), marks, marks_label

    @staticmethod
    def _extract_session(header_text: str) -> str | None:
        m = re.search(
            r"Term-End Examination\s*[:\n]+\s*((?:January|February|March|April|May|June|July|August|September|October|November|December)[,\s]+20\d{2})",
            header_text,
            re.IGNORECASE,
        )
        return re.sub(r"\s+", " ", m.group(1)).strip() if m else None

    @staticmethod
    def _extract_note(header_lines: list[TextLine]) -> str | None:
        collecting = False
        parts: list[str] = []
        for ln in header_lines:
            if re.match(r"^Note\s*:", ln.text, re.IGNORECASE):
                collecting = True
                parts.append(re.sub(r"^Note\s*:\s*", "", ln.text, flags=re.IGNORECASE))
            elif collecting:
                parts.append(ln.text)
        joined = " ".join(parts).strip()
        return joined or None
