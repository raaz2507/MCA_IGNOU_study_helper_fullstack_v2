from __future__ import annotations

import time
from collections.abc import Callable
from pathlib import Path
from google import genai
from google.genai import types

from ..domain.models import DiagramSpec, PageExtractionResult
from .base import ExtractionContext, VisionExtractor


SYSTEM_PROMPT = """You are an expert IGNOU University exam paper digitizer.
Your task is to accurately transcribe a single rendered PDF page of an exam paper into structured JSON.

CRITICAL RULES:
1. READING ORDER (2-COLUMN & 1-COLUMN):
   - Many IGNOU PDFs have 2 columns (or 2-up pages side-by-side).
   - ALWAYS read the LEFT column completely from top to bottom FIRST, then read the RIGHT column from top to bottom.
   - NEVER merge text horizontally across columns!
   - Ignore running headers/footers like page numbers ("[2]", "No. of Printed Pages : 7"), subject codes ("MCS-212"), and "P. T. O.".

2. QUESTION NUMBERING:
   - Normalize question numbers to lowercase combined form: "1a", "1b", ..., "2a", "2b", etc.
   - NEVER confuse a centered page number like `[ 4 ]` or `[ 3 ]` at the top of a page with Question `4.` or `3.`! Continue the previous main question number (e.g. `1a`, `1b`) until an actual numbered main question (`2.`, `3.`, `4.`) starts.
   - If a main question has no sub-parts (e.g. "3. Explain..."), use "3".
   - If a main question has an introductory stem line before "(a)" (e.g. "5. Write short notes on any four of the following : 4×5=20"), ALWAYS extract that intro stem as `q_num: "5"` with its exact `marks_label` (e.g. `"4×5=20"`), AND extract `(a), (b), ...` as `"5a", "5b", ...`!
   - If a question has sub-parts like (i), (ii), (iii) inside "1. (a)", keep them inside question "1a"'s text as "(i) ...\n(ii) ...".
   - If text at the top of the LEFT column has NO question number and genuinely continues an incomplete sentence/question from the PREVIOUS page, put it in `continuation_text` (and if its marks appear at the end of that continuation, put them in `continuation_marks` / `continuation_marks_label`).
   - NEVER put a numbered question/sub-question (like `(c)`, `(d)`, `4.`) into `continuation_text`, NEVER leave a question's `question_text` empty, and NEVER duplicate text in both `continuation_text` and `questions[0]`.
   - If sub-parts like `(ii)` or `(iii)` at the top of the RIGHT column continue a question from the bottom of the LEFT column on the SAME page, append them to THAT question on the SAME page — NEVER put same-page continuations in `continuation_text`.

3. MATH EQUATIONS & SYMBOLS (UNICODE-FIRST):
   - For logic, set theory, and relational operators, ALWAYS write **plain Unicode symbols** directly:
     `→`, `↔`, `∧`, `∨`, `⊕`, `Δ`, `~`, `≡`, `≤`, `≥`, `≠`, `×`, `∈`, `∉`, `∪`, `∩`, `⊂`, `⊆`, `∀`, `∃`, `φ`, `Σ`.
     (Use `Δ` for symmetric difference of sets, `⊕` ONLY for XOR!)
     NEVER write LaTeX like `\\rightarrow`, `\\land`, `\\lor`, `\\bigwedge`, `\\bigvee`, `\\bigoplus`, `\\bigleftrightarrow`, `\\thicksim`, `\\textasciitilde`, `\\tand`, `\\triv`, `\\tor`, or `\\tag{}`!
   - Use single-dollar LaTeX `$...$` ONLY for fractions (`$\\frac{n}{6}$`), roots (`$\\sqrt{5}$`), or multi-character subscripts/superscripts (`$a_n = a_{n-1} + a_{n-2}$`, `$a_n = \\sqrt{a_{n-1}} + a_{n-2}^2$`).
   - CRITICAL JSON ESCAPING: Whenever you do use `$...$` (`\\frac`, `\\sqrt`), always double-escape backslashes in JSON.
   - NEVER include self-talk, reasoning, or meta-commentary (like "Wait,", "looking closely", "Let's write", "Actually the text is") inside any JSON field.

4. DIAGRAMS, TABLES, MATRICES, GRAPHS, LOGIC CIRCUITS (0-SVG POLICY):
   - NEVER write raw `<svg>` markup. All diagrams MUST use structured semantic JSON!
   - Whenever a question contains a table, graph, finite automaton, tree, matrix, or logic circuit:
     - Put `{{MEDIA:m1}}` (or `m2` if multiple in the same question) in `question_text` where the diagram belongs.
     - Add a corresponding `DiagramSpec` in `diagrams`:
       * `table`: ONLY for genuine tabular data (truth tables, marks/numeric/comparison tables). NEVER convert UML Class Diagrams, ER diagrams, flowcharts, or box-and-line diagrams (like two class boxes connected by `* — 1`) into a `table`!
       * `graph` / `tree` (including Finite Automata / DFA / NFA): provide `directed`, `weighted`, `title` (if the graph has a caption like `"G₁"`, `"G₂"`, `"C₆"`), `nodes` (`[{"id": "q0", "x": 20, "y": 25, "initial": true, "accepting": false}]` in 0-100 viewBox coordinates — spread vertices wide so inner nodes don't touch outer edges; if vertices are unlabeled dots in the PDF, set `label: ""`), and `edges` (`[{"source": "q0", "target": "q1", "label": "b"}]`). If a question shows TWO separate graphs (e.g. G₁ and G₂), emit TWO separate DiagramSpecs (`m1` and `m2`) with `title`! Use self-loops (`source == target`) for state self-transitions.
       * `circuit` (Digital Logic Circuits): provide `gates`: `[{"id": "g1", "type": "AND"|"OR"|"NOT"|"NAND"|"NOR"|"XOR"|"XNOR", "inputs": ["a", "b"], "output": "t1"}]` connected by signal names to final output (e.g. `"o"`).
       * `matrix`: provide `rows` (2D array of strings).
       * `math`: provide `text` for standalone display math blocks.

5. MARKS & NATURE (STRICT 1:1 PDF FIDELITY):
   - Extract `marks` / `marks_label` ONLY on the exact question/sub-question where the PDF actually prints marks on the right!
   - If `4×5=20` is printed on the intro line (`5.`) and `(a), (b), (c), (d)` have NO marks printed next to them, put `marks_label="4×5=20"`, `marks=20` on `"5"` and leave `marks=null, marks_label=null` on `"5a".."5d"` — NEVER invent or copy marks onto sub-parts!
   - In `marks_label`, ALWAYS use plain Unicode `×` (NEVER LaTeX `\\times` or `$`).
   - Set `nature` to one of: THEORY, NUMERICAL, CODING, DIAGRAM.

6. PAPER NOTE & SECTION HEADERS (DO NOT SUPPRESS INSTRUCTIONS):
   - If the top `Note:` has multiple numbered or roman items (e.g. `1. ...`, `2. ...`, `3. ...` or `(i) ...`, `(ii) ...`), separate each item with `\n` in `note` instead of joining them onto one line.
   - If the paper has section headings (`SECTION-1: OOAD`, `SECTION-A`, etc.) and/or a section-specific `Note:` above a question (e.g. `Note: Answer the following question. It carries 20 marks and the viva-voce is of 5 marks.`), ALWAYS prepend them to that question's `question_text` (separated by `\n`) so no section title or instruction is lost!
"""


class GeminiVisionExtractor(VisionExtractor):
    """SRP: Extracts structured PageExtractionResult from a page image using Google Gemini Vision API."""

    def __init__(
        self,
        api_key: str,
        model: str = "gemini-2.5-flash",
        rpm_limit: int = 10,
        max_retries: int = 4,
        system_prompt: str | None = None,
        log_fn: Callable[[str], None] | None = None,
        usage_fn: Callable[[int, int, int], None] | None = None,
    ) -> None:
        if not api_key or api_key == "your_google_ai_studio_key_here":
            raise ValueError(
                "GEMINI_API_KEY is missing. Set it in PYQpdf2html/.env before running extraction."
            )
        self.client = genai.Client(api_key=api_key)
        self.model = model
        self.min_interval = 60.0 / max(1, rpm_limit)
        self.max_retries = max_retries
        self.system_prompt = (system_prompt or SYSTEM_PROMPT).strip()
        self.log_fn = log_fn
        self.usage_fn = usage_fn
        self._last_call_ts = 0.0

    def _record_usage(self, response: object) -> None:
        if not self.usage_fn:
            return
        um = getattr(response, "usage_metadata", None)
        p = int(getattr(um, "prompt_token_count", 0) or 0) if um else 0
        c = int(getattr(um, "candidates_token_count", 0) or 0) if um else 0
        t = int(getattr(um, "total_token_count", 0) or (p + c)) if um else 0
        self.usage_fn(p, c, t)

    def _throttle(self) -> None:
        elapsed = time.monotonic() - self._last_call_ts
        if elapsed < self.min_interval:
            time.sleep(self.min_interval - elapsed)
        self._last_call_ts = time.monotonic()

    def extract_page(self, image_path: Path, context: ExtractionContext) -> PageExtractionResult:
        image_bytes = image_path.read_bytes()
        mime_type = "image/webp" if image_path.suffix.lower() == ".webp" else "image/png"
        user_prompt = (
            f"Program: {context.program_code}\n"
            f"Subject: {context.subject_code}\n"
            f"Page: {context.page_index + 1} of {context.total_pages}\n"
            f"Previous question on prior page: {context.previous_q_num or 'None (this is the first page)'}\n"
            "Extract all questions, math equations, marks, and diagrams from this page."
        )
        return self._call_gemini(
            contents=[types.Part.from_bytes(data=image_bytes, mime_type=mime_type), user_prompt],
            context=context,
            label=image_path.name,
        )

    def extract_page_from_text(self, plain_text: str, context: ExtractionContext) -> PageExtractionResult:
        user_prompt = (
            f"Program: {context.program_code}\n"
            f"Subject: {context.subject_code}\n"
            f"Page: {context.page_index + 1} of {context.total_pages}\n"
            f"Previous question on prior page: {context.previous_q_num or 'None (this is the first page)'}\n"
            "This is a clean 1-column page extracted directly from the PDF text layer.\n"
            "Structure all questions, marks, and any inline math into JSON:\n\n"
            f"{plain_text}"
        )
        return self._call_gemini(contents=[user_prompt], context=context, label=f"page_{context.page_index + 1}_text")

    def extract_diagram(self, image_path: Path, question_text: str) -> DiagramSpec:
        """Layer 2: Convert a single cropped diagram image into 0-SVG structured DiagramSpec JSON."""
        image_bytes = image_path.read_bytes()
        mime_type = "image/webp" if image_path.suffix.lower() == ".webp" else "image/png"
        prompt = (
            "Convert this cropped exam diagram into a 0-SVG structured DiagramSpec JSON.\n"
            f"Question context:\n{question_text}\n\n"
            "Rules:\n"
            "- For tables: use kind='table' with headers & rows.\n"
            "- For graphs/trees/automata: use kind='graph' or 'tree' with 0-100 nodes & edges (label:'' if dots are unlabeled).\n"
            "- For logic gates: use kind='circuit' with gates=[{id, type, inputs, output}].\n"
            "- For matrices: use kind='matrix' with rows.\n"
            "- For display equations: use kind='math' with text."
        )
        last_err: Exception | None = None
        for attempt in range(self.max_retries):
            self._throttle()
            try:
                response = self.client.models.generate_content(
                    model=self.model,
                    contents=[types.Part.from_bytes(data=image_bytes, mime_type=mime_type), prompt],
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        response_schema=DiagramSpec,
                        temperature=0.1,
                    ),
                )
                if not response.text:
                    raise RuntimeError("Empty diagram response from Gemini API")
                self._record_usage(response)
                return DiagramSpec.model_validate_json(response.text)
            except Exception as exc:  # noqa: BLE001
                last_err = exc
                time.sleep(min(60.0, (2 ** attempt) * 4.0))
        raise RuntimeError(f"Gemini diagram extraction failed on {image_path.name}: {last_err}")

    def _call_gemini(self, contents: list, context: ExtractionContext, label: str) -> PageExtractionResult:
        last_err: Exception | None = None
        for attempt in range(self.max_retries):
            self._throttle()
            try:
                response = self.client.models.generate_content(
                    model=self.model,
                    contents=contents,
                    config=types.GenerateContentConfig(
                        system_instruction=self.system_prompt,
                        response_mime_type="application/json",
                        response_schema=PageExtractionResult,
                        temperature=0.1,
                        thinking_config=types.ThinkingConfig(thinking_budget=0),
                    ),
                )
                if not response.text:
                    raise RuntimeError("Empty response text from Gemini API")
                self._record_usage(response)
                result = PageExtractionResult.model_validate_json(response.text)
                result.page_index = context.page_index
                return result
            except Exception as exc:  # noqa: BLE001
                last_err = exc
                backoff = min(60.0, (2 ** attempt) * 4.0)
                if self.log_fn:
                    self.log_fn(f"    Retry {attempt + 1}/{self.max_retries} on {label} after {int(backoff)}s ({exc})")
                time.sleep(backoff)

        raise RuntimeError(
            f"Gemini extraction failed after {self.max_retries} attempts on {label}: {last_err}"
        )
