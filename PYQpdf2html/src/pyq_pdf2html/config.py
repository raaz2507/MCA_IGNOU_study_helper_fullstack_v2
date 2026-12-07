from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from dotenv import load_dotenv


_DEFAULT_PUA_MAP: dict[str, str] = {
    "\u201e": "‘", "\u201f": "’",
    "\uf022": "∀", "\uf024": "∃", "\uf028": "(", "\uf029": ")", "\uf02b": "+",
    "\uf02d": "-", "\uf03c": "<", "\uf03d": "=", "\uf03e": ">", "\uf051": "Θ",
    "\uf053": "Σ", "\uf057": "Ω", "\uf066": "φ", "\uf06a": "φ", "\uf071": "θ",
    "\uf07e": "~", "\uf0a3": "≤", "\uf0a7": "▪", "\uf0ab": "↔", "\uf0ae": "→",
    "\uf0b3": "≥", "\uf0b4": "×", "\uf0b7": "•", "\uf0b9": "≠", "\uf0ba": "≡",
    "\uf0c5": "⊕", "\uf0c6": "φ", "\uf0c7": "∩", "\uf0c8": "∪", "\uf0cc": "⊂",
    "\uf0cd": "⊆", "\uf0ce": "∈", "\uf0cf": "∉", "\uf0d6": "√", "\uf0d9": "∧",
    "\uf0da": "∨", "\uf0db": "⇔", "\uf0de": "⇒", "\uf0e5": "∑",
}


@dataclass(frozen=True)
class ExtractionRulesConfig:
    """Centralized, non-secret extraction & cleaning rules loaded from config.json."""

    symbol_pua_map: dict[str, str] = field(default_factory=lambda: dict(_DEFAULT_PUA_MAP))
    header_noise_patterns: tuple[str, ...] = (
        r"No\.?\s+of\s+Printed\s+Pages\s*:.*",
        r"P\.?\s*T\.?\s*O\.?",
        r"(?:\[\s*\d+\s*\]\s*)?(?:[A-Z]{1,4}\s*[–-]\s*\d+\s*/\s*)?[A-Z]{2,5}\s*[–-]\s*\d{2,4}(?:\s+(?:\[\s*\d+\s*\]|\d+))?(?:\s+P\.?\s*T\.?\s*O\.?)?",
        r"\[\s*\d+\s*\]",
        r"×\s*×\s*×.*",
        r"Question\s*:|Questions\s*:",
    )
    instruction_prefixes: tuple[str, ...] = ("You may use", "Write approximately", "Note :")
    fill_blank_min_spaces: int = 4
    diagram_min_bytes: int = 900
    diagram_min_width: int = 20
    diagram_min_height: int = 15
    diagram_min_attr_px: int = 12
    default_time: str = "3 Hours"
    default_max_marks: int = 100
    default_note: str = "Answer all questions."
    program_keywords: tuple[str, ...] = ("MASTER OF COMPUTER", "BACHELOR OF COMPUTER", "POST GRADUATE")

    def symbol_pua_trans_table(self) -> dict[int, str]:
        return str.maketrans(self.symbol_pua_map)

    @classmethod
    def from_json_file(cls, path: Path) -> "ExtractionRulesConfig":
        if not path.exists():
            return cls()
        data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
        df = data.get("diagram_filter") or {}
        hd = data.get("header_defaults") or {}
        return cls(
            symbol_pua_map=dict(data.get("symbol_pua_map") or _DEFAULT_PUA_MAP),
            header_noise_patterns=tuple(data.get("header_noise_patterns") or cls.header_noise_patterns),
            instruction_prefixes=tuple(data.get("instruction_prefixes") or cls.instruction_prefixes),
            fill_blank_min_spaces=int(data.get("fill_blank_min_spaces", 4)),
            diagram_min_bytes=int(df.get("min_bytes", 900)),
            diagram_min_width=int(df.get("min_width", 20)),
            diagram_min_height=int(df.get("min_height", 15)),
            diagram_min_attr_px=int(df.get("min_attr_px", 12)),
            default_time=str(hd.get("time", "3 Hours")),
            default_max_marks=int(hd.get("max_marks", 100)),
            default_note=str(hd.get("note", "Answer all questions.")),
            program_keywords=tuple(hd.get("program_keywords") or cls.program_keywords),
        )


@dataclass(frozen=True)
class Settings:
    """Centralized, immutable configuration loaded from .env, config.json, and repo defaults."""

    tool_root: Path
    repo_root: Path
    source_root: Path
    qbank_root: Path
    workspace_root: Path
    gemini_api_key: str
    gemini_model: str
    rpm_limit: int
    pdf_render_dpi: int
    preview_port: int
    rules: ExtractionRulesConfig = field(default_factory=ExtractionRulesConfig)

    @classmethod
    def load(cls, tool_root: Path | None = None) -> "Settings":
        resolved_tool_root = (tool_root or Path(__file__).resolve().parents[2]).resolve()
        load_dotenv(resolved_tool_root / ".env", override=False)

        repo_root = resolved_tool_root.parent
        source_root = Path(
            os.getenv("PYQ_SOURCE_ROOT", str(repo_root / "Ignout_book_downlaod" / "down_clean"))
        ).resolve()
        qbank_root = Path(
            os.getenv("PYQ_QBANK_ROOT", str(repo_root / "apps" / "api" / "content" / "qbank"))
        ).resolve()
        workspace_root = Path(
            os.getenv("PYQ_WORKSPACE_ROOT", str(resolved_tool_root / "workspace"))
        ).resolve()

        return cls(
            tool_root=resolved_tool_root,
            repo_root=repo_root,
            source_root=source_root,
            qbank_root=qbank_root,
            workspace_root=workspace_root,
            gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
            gemini_model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip(),
            rpm_limit=max(1, int(os.getenv("GEMINI_RPM_LIMIT", "10"))),
            pdf_render_dpi=max(120, int(os.getenv("PDF_RENDER_DPI", "200"))),
            preview_port=int(os.getenv("PREVIEW_PORT", "8765")),
            rules=ExtractionRulesConfig.from_json_file(resolved_tool_root / "config.json"),
        )

    def resolve_subject_pdf_dir(self, program_code: str, subject_code: str) -> Path | None:
        """Locate exam_papers/ directory for a program & subject (case/underscore tolerant)."""
        prog_norm = program_code.lower()
        subj_underscore = subject_code.upper().replace("-", "_")
        subj_hyphen = subject_code.upper().replace("_", "-")

        for prog_dir in self.source_root.iterdir():
            if not prog_dir.is_dir():
                continue
            if prog_dir.name.lower() != prog_norm:
                continue
            for candidate in prog_dir.rglob("exam_papers"):
                parent_name = candidate.parent.name.upper()
                if parent_name in (subj_underscore, subj_hyphen):
                    return candidate
        return None
