from __future__ import annotations

import json
import sys
from pathlib import Path

SRC_DIR = Path(__file__).resolve().parents[1] / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from pyq_pdf2html.discovery import CatalogScanner  # noqa: E402
from pyq_pdf2html.domain.models import (  # noqa: E402
    DiagramKind,
    DiagramSpec,
    ExtractedQuestionItem,
    GraphEdge,
    GraphNode,
    PageExtractionResult,
)
from pyq_pdf2html.export import QBankExporter  # noqa: E402
from pyq_pdf2html.extraction import DiagramResolver  # noqa: E402
from pyq_pdf2html.processing import PaperAssembler  # noqa: E402
from pyq_pdf2html.storage import CheckpointStore, PromptStore  # noqa: E402
from pyq_pdf2html.validation import PaperValidator  # noqa: E402


def test_assembler_stitches_pages_and_deduplicates_diagrams(tmp_path: Path) -> None:
    pdf_path = tmp_path / "MCS-212_2021_Dec.pdf"
    pdf_path.write_bytes(b"%PDF-1.4")

    table_spec = DiagramSpec(
        local_id="m1",
        kind=DiagramKind.TABLE,
        headers=["p", "q"],
        rows=[["T", "F"]],
    )
    p1 = PageExtractionResult(
        page_index=0,
        session="December, 2021",
        year=2021,
        time_allowed="2 hours",
        max_marks=50,
        note="1. There are two sections. 2. Attempt both.",
        questions=[
            ExtractedQuestionItem(
                q_num="1. (a)",
                question_text="Make truth table for $p \\rightarrow q$:",
                marks=5,
                diagrams=[table_spec],
                continues_next_page=True,
            )
        ],
    )
    p2 = PageExtractionResult(
        page_index=1,
        continuation_text="(ii) Also verify tautology.",
        questions=[
            ExtractedQuestionItem(
                q_num="1(b)",
                question_text="Show $\\sqrt{5}$ is irrational.",
                marks=5,
            )
        ],
    )

    assembler = PaperAssembler()
    doc = assembler.assemble("MCA_NEW", "MCS-212", pdf_path, [tmp_path / "p1.png"], [p1, p2])

    assert doc.paper_id == "mcs212_2021_dec"
    assert doc.time_allowed == "2 hours"
    assert doc.max_marks == 50
    assert doc.note == "1. There are two sections.\n2. Attempt both."
    assert len(doc.questions) == 2
    assert doc.questions[0].q_num == "1a"
    assert doc.questions[0].question_code == "MCA_MCS212_2021_DEC_SET1_Q1A"
    assert "(ii) Also verify tautology." in doc.questions[0].question_text
    assert "{{MEDIA:m1}}" in doc.questions[0].question_text
    assert doc.questions[0].media_refs == [{"id": "m1", "diagramId": "DIAG_001"}]
    assert "DIAG_001" in doc.diagrams

    report = PaperValidator().validate(doc)
    assert report.is_valid
    assert report.errors == []


def test_validator_catches_pua_and_media_mismatch(tmp_path: Path) -> None:
    pdf_path = tmp_path / "MCS-212_2021_Dec.pdf"
    p1 = PageExtractionResult(
        page_index=0,
        questions=[
            ExtractedQuestionItem(
                q_num="1a",
                question_text="Bad symbol \uf0ae and unbalanced $math",
                marks=5,
            ),
            ExtractedQuestionItem(
                q_num="1c",
                question_text="Jump from 1a to 1c {{MEDIA:m1}}",
                marks=5,
            ),
        ],
    )
    doc = PaperAssembler().assemble("MCA_NEW", "MCS-212", pdf_path, [], [p1])
    report = PaperValidator().validate(doc)
    assert not report.is_valid
    assert any("PUA" in e for e in report.errors)
    assert any("media mismatch" in e for e in report.errors)
    assert any("unusual" in w for w in report.warnings)


def test_exporter_preserves_other_papers_and_writes_schema_v3(tmp_path: Path) -> None:
    qbank_root = tmp_path / "qbank"
    subj_dir = qbank_root / "MCA_NEW" / "MCS-212"
    (subj_dir / "i18n").mkdir(parents=True)
    (subj_dir / "metadata.json").write_text(
        json.dumps(
            {
                "schemaVersion": 3,
                "programCode": "MCA_NEW",
                "subjectCode": "MCS-212",
                "papers": [{"id": "mcs212_2022_jun", "year": 2022, "session": "June, 2022", "items": []}],
                "questions": {},
            }
        ),
        encoding="utf-8",
    )

    p1 = PageExtractionResult(
        page_index=0,
        session="December, 2021",
        year=2021,
        questions=[ExtractedQuestionItem(q_num="1a", question_text="Prove $P(n)$.", marks=5)],
    )
    doc = PaperAssembler().assemble("MCA_NEW", "MCS-212", tmp_path / "MCS-212_2021_Dec.pdf", [], [p1])
    summary = QBankExporter().export_documents(qbank_root, [doc])

    assert summary["total_papers"] == 2
    meta = json.loads((subj_dir / "metadata.json").read_text(encoding="utf-8"))
    assert meta["schemaVersion"] == 3
    assert {p["id"] for p in meta["papers"]} == {"mcs212_2021_dec", "mcs212_2022_jun"}
    en = json.loads((subj_dir / "i18n" / "en.json").read_text(encoding="utf-8"))
    assert en["MCA_MCS212_2021_DEC_SET1_Q1A"]["question"] == "Prove $P(n)$."


def test_catalog_scanner_and_prompt_store(tmp_path: Path) -> None:
    ep = tmp_path / "MCA_new" / "Sem_1" / "MCS_212" / "exam_papers"
    ep.mkdir(parents=True)
    (ep / "MCS-212_2021_Dec.pdf").write_bytes(b"%PDF-1.4")

    scanner = CatalogScanner(tmp_path)
    assert scanner.list_programs() == ["MCA_NEW"]
    subjects = scanner.list_subjects("MCA_NEW")
    assert len(subjects) == 1
    assert subjects[0].subject_code == "MCS-212"
    assert [p.name for p in subjects[0].pdf_files] == ["MCS-212_2021_Dec.pdf"]

    ps = PromptStore(tmp_path / "ws")
    default_p = ps.load()
    assert "READING ORDER" in default_p
    ps.save("Custom prompt")
    assert ps.load() == "Custom prompt"
    assert ps.reset() == default_p


def test_diagram_resolver_replaces_image_and_deletes_temp_file(tmp_path: Path) -> None:
    store = CheckpointStore(tmp_path / "ws")
    pdir = store.paper_dir("MCA_NEW", "MCS-212", "mcs212_2021_dec")
    raw_dir = pdir / "diagrams_raw"
    raw_dir.mkdir(parents=True)
    crop = raw_dir / "diag_p1_1.webp"
    crop.write_bytes(b"RIFFWEBP")

    from pyq_pdf2html.domain.models import AssembledQuestion, PaperDocument

    doc = PaperDocument(
        paper_id="mcs212_2021_dec",
        program_code="MCA_NEW",
        subject_code="MCS-212",
        year=2021,
        session="December, 2021",
        month_short="DEC",
        source_pdf="MCS-212_2021_Dec.pdf",
        questions=[
            AssembledQuestion(
                q_num="1k",
                question_code="MCA_MCS212_2021_DEC_SET1_Q1K",
                question_text="Check graph:\n{{MEDIA:m1}}",
                marks=4,
                nature="DIAGRAM",
                media_refs=[{"id": "m1", "diagramId": "DIAG_001"}],
            )
        ],
        diagrams={"DIAG_001": {"kind": "image", "file": "diagrams_raw/diag_p1_1.webp"}},
    )
    store.save_paper_document(doc)

    class StubExtractor:
        def extract_diagram(self, image_path: Path, question_text: str) -> DiagramSpec:
            return DiagramSpec(
                kind=DiagramKind.GRAPH,
                directed=False,
                nodes=[GraphNode(id="a", x=20, y=50), GraphNode(id="b", x=80, y=50)],
                edges=[GraphEdge(source="a", target="b")],
            )

    resolver = DiagramResolver(StubExtractor(), store, PaperValidator())  # type: ignore[arg-type]
    count = resolver.resolve_paper("MCA_NEW", "MCS-212", "mcs212_2021_dec")
    assert count == 1
    assert not crop.exists()
    assert not raw_dir.exists()
    updated = store.load_paper_document("MCA_NEW", "MCS-212", "mcs212_2021_dec")
    assert updated is not None
    assert updated.diagrams["DIAG_001"]["kind"] == "graph"


def test_config_json_loaded_and_shared_dry_rules() -> None:
    from pyq_pdf2html.config import Settings
    from pyq_pdf2html.extraction import AcrobatHtmlExtractor, LocalPdfExtractor

    settings = Settings.load()
    assert settings.rules.fill_blank_min_spaces == 4
    assert settings.rules.diagram_min_bytes == 900
    assert settings.rules.symbol_pua_map["\uf0da"] == "∨"

    local = LocalPdfExtractor(rules=settings.rules)
    acrobat = AcrobatHtmlExtractor(rules=settings.rules)
    assert local.SYMBOL_PUA_MAP == acrobat._pua_trans
    assert acrobat._clean_symbol_pua("x \uf0da y") == "x ∨ y"


def test_validator_marks_sum_audit() -> None:
    from pyq_pdf2html.domain.models import AssembledQuestion, PaperDocument

    doc = PaperDocument(
        paper_id="mcs214_2025_jun",
        program_code="MCA_NEW",
        subject_code="MCS-214",
        year=2025,
        session="June, 2025",
        month_short="JUN",
        max_marks=50,
        note="Answer all questions.",
        source_pdf="MCS-214_2025_June.pdf",
        questions=[
            AssembledQuestion(q_num="1", question_code="Q1", question_text="Q1", marks=20),
            AssembledQuestion(q_num="2", question_code="Q2", question_text="Q2", marks=25),
        ],
    )
    rep = PaperValidator().validate(doc)
    assert any("Extracted marks total (45) is less than Maximum Marks (50)" in w for w in rep.warnings)


def test_acrobat_distinguishes_data_table_from_layout_table(tmp_path: Path) -> None:
    import pymupdf
    from pyq_pdf2html.extraction import AcrobatHtmlExtractor

    pdf_path = tmp_path / "MCS-212_2023_Dec.pdf"
    doc_pdf = pymupdf.open()
    page = doc_pdf.new_page()
    page.insert_text((72, 72), "MCS-212 : DISCRETE MATHEMATICS\nMaximum Marks : 50\nNote : Answer all questions.")
    doc_pdf.save(pdf_path)
    doc_pdf.close()

    html_dir = tmp_path / "Acrobat_html"
    html_dir.mkdir()
    (html_dir / "MCS-212_2023_Dec.html").write_text(
        """<html><body>
        <ol>
          <li data-list-text="1."><p>Verify the truth table below: 5</p>
            <table>
              <tr><th>A</th><th>B</th><th>Out</th></tr>
              <tr><td>0</td><td>1</td><td>1</td></tr>
            </table>
          </li>
        </ol>
        <table>
          <tr><td>2. (a)</td><td>Explain graphs.</td><td>5</td></tr>
        </table>
        </body></html>""",
        encoding="utf-8",
    )

    doc = AcrobatHtmlExtractor().extract_paper(pdf_path, "MCA_NEW", "MCS-212", tmp_path / "out")
    assert [q.q_num for q in doc.questions] == ["1", "2a"]
    assert "{{MEDIA:m1}}" in doc.questions[0].question_text
    assert doc.diagrams["DIAG_001"] == {"kind": "table", "headers": ["A", "B", "Out"], "rows": [["0", "1", "1"]]}


def test_dashboard_static_assets_separated_and_modern_css() -> None:
    from pyq_pdf2html.preview.preview_server import STATIC_DIR

    server_src = (STATIC_DIR.parent / "preview_server.py").read_text(encoding="utf-8")
    assert "<style>" not in server_src
    assert "<script>" not in server_src

    index_html = (STATIC_DIR / "index.html").read_text(encoding="utf-8")
    styles_css = (STATIC_DIR / "styles.css").read_text(encoding="utf-8")
    app_js = (STATIC_DIR / "app.js").read_text(encoding="utf-8")

    assert '/static/styles.css' in index_html
    assert '/static/app.js' in index_html
    assert "@layer reset, tokens, layout, components, utilities;" in styles_css
    assert '[data-theme="sepia"]' in styles_css
    assert "&.active" in styles_css
    assert "@media" not in styles_css
    assert "applyTheme" in app_js


def test_assembler_merges_roman_subparts_into_numeric_parent(tmp_path: Path) -> None:
    pdf_path = tmp_path / "MCS-226_2024_June.pdf"
    pdf_path.write_bytes(b"%PDF-1.4")

    p1 = PageExtractionResult(
        page_index=0,
        questions=[
            ExtractedQuestionItem(q_num="5", question_text="Explain R-programming for:", marks=20, marks_label="5×4=20"),
            ExtractedQuestionItem(q_num="5i", question_text="Logistic Regression"),
            ExtractedQuestionItem(q_num="5ii", question_text="K-mean Clustering"),
            ExtractedQuestionItem(q_num="5iii", question_text="Random Forest"),
            ExtractedQuestionItem(q_num="5iv", question_text="Association Rules"),
            ExtractedQuestionItem(q_num="5v", question_text="Time Series Analysis"),
        ],
    )

    doc = PaperAssembler().assemble("MCA_NEW", "MCS-226", pdf_path, [tmp_path / "p1.png"], [p1])
    assert [q.q_num for q in doc.questions] == ["5"]
    txt = doc.questions[0].question_text
    assert "(i) Logistic Regression" in txt
    assert "(ii) K-mean Clustering" in txt
    assert "(iii) Random Forest" in txt
    assert "(iv) Association Rules" in txt
    assert "(v) Time Series Analysis" in txt
    report = PaperValidator().validate(doc)
    assert not any("sub-parts order/sequence looks unusual" in w for w in report.warnings)


def test_build_paper_id_and_set_preserves_set_suffix() -> None:
    pid1, _, _, _, set1 = PaperAssembler.build_paper_id_and_set("MCSL-228", "MCSL-228_2023_June_Set-1")
    pid2, _, _, _, set2 = PaperAssembler.build_paper_id_and_set("MCSL-228", "MCSL-228_2023_June_Set-2")
    pid_plain, _, _, _, set_plain = PaperAssembler.build_paper_id_and_set("MCS-226", "MCS-226_2024_June")
    assert (pid1, set1) == ("mcsl228_2023_jun_set1", "SET1")
    assert (pid2, set2) == ("mcsl228_2023_jun_set2", "SET2")
    assert (pid_plain, set_plain) == ("mcs226_2024_jun", "SET1")


def test_validator_accounts_for_viva_voce_marks_in_note() -> None:
    from pyq_pdf2html.domain.models import AssembledQuestion, PaperDocument

    doc = PaperDocument(
        paper_id="mcsl228_2023_jun_set4",
        program_code="MCA_NEW",
        subject_code="MCSL-228",
        year=2023,
        session="June, 2023",
        month_short="JUN",
        set_code="SET4",
        source_pdf="dummy.pdf",
        max_marks=50,
        note="This question paper consists of a single question. The maximum marks in 40 and 10 marks is of viva-voce.",
        questions=[
            AssembledQuestion(q_num="1", question_code="MCA_MCSL228_2023_JUN_SET4_Q1", question_text="Q1", marks=20),
            AssembledQuestion(q_num="2", question_code="MCA_MCSL228_2023_JUN_SET4_Q2", question_text="Q2", marks=20),
        ],
    )
    rep = PaperValidator().validate(doc)
    assert rep.is_valid
    assert not any("less than Maximum Marks" in w for w in rep.warnings)
