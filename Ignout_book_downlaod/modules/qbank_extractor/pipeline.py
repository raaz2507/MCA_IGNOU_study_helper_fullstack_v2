import re
from pathlib import Path
import pymupdf
from .media_extractor import MediaExtractor
from .models import ExtractedMedia, ExtractedPaper, PaperDefaults
from .pdf_cleaner import PdfPageCleaner, TextLine
from .qbank_writer import QBankWriter
from .question_parser import QuestionParser


class SubjectQBankPipeline:
    """Orchestrates PDF extraction for an entire subject's exam_papers directory."""

    def __init__(self, program_code: str, subject_code: str, subject_title: str):
        self.program_code = program_code
        self.subject_code = subject_code
        self.subject_title = subject_title
        self.media_extractor = MediaExtractor()
        self.page_cleaner = PdfPageCleaner(subject_code)
        self.question_parser = QuestionParser()
        self.writer = QBankWriter()

    def run(self, exam_papers_dir: Path, out_dir: Path) -> dict:
        pdf_files = sorted(exam_papers_dir.glob("*.pdf"))
        papers: list[ExtractedPaper] = []

        for pdf_path in pdf_files:
            year, session = self._guess_session_from_filename(pdf_path.stem)
            paper_prefix = pdf_path.stem.replace("-", "_").lower()
            doc = pymupdf.open(str(pdf_path))

            all_lines: list[TextLine] = []
            all_media: list[ExtractedMedia] = []

            for page_idx, page in enumerate(doc):
                page_media = self.media_extractor.extract_page_media(doc, page, page_idx, paper_prefix)
                bboxes = [m.bbox for m in page_media]
                clean_lines = self.page_cleaner.extract_clean_lines(page, page_idx, bboxes)
                all_lines.extend(clean_lines)
                all_media.extend(page_media)

            paper = self.question_parser.parse_paper(
                lines=all_lines,
                media_items=all_media,
                program_code=self.program_code,
                subject_code=self.subject_code,
                default_session=session,
                default_year=year,
            )
            if not paper.questions:
                for page_idx, page in enumerate(doc):
                    pix = page.get_pixmap(dpi=150)
                    paper.scanned_pages.append(
                        ExtractedMedia(
                            id=f"scan_p{page_idx + 1}",
                            kind="image",
                            file_name=f"{paper_prefix}_scan_p{page_idx + 1}.png",
                            page_index=page_idx,
                            y_top=0.0,
                            bbox=(0.0, 0.0, float(page.rect.width), float(page.rect.height)),
                            data_bytes=pix.tobytes("png"),
                        )
                    )
            papers.append(paper)

        defaults = PaperDefaults(
            program_title=f"MASTER IN COMPUTER APPLICATIONS ({self.program_code.replace('_', '-')})",
            subject_line=f"{self.subject_code}: {self.subject_title.upper()}",
        )
        return self.writer.write(out_dir, self.program_code, self.subject_code, defaults, papers)

    @staticmethod
    def _guess_session_from_filename(stem: str) -> tuple[int, str]:
        m = re.search(r"(20\d{2})[_-]([A-Za-z]+)", stem)
        if m:
            return int(m.group(1)), f"{m.group(2).capitalize()}, {m.group(1)}"
        return 2021, "Unknown"
