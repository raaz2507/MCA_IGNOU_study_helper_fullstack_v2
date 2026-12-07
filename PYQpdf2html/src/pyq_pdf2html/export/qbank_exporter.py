from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from ..config import ExtractionRulesConfig
from ..domain.models import PaperDocument


class QBankExporter:
    """SRP: Exports validated PaperDocument(s) to Q-Bank v3 schema (metadata.json, i18n/en.json, diagrams.json)."""

    def __init__(self, rules: ExtractionRulesConfig | None = None) -> None:
        self.rules = rules or ExtractionRulesConfig()

    def export_documents(self, qbank_root: Path, docs: list[PaperDocument]) -> dict[str, Any]:
        if not docs:
            raise ValueError("No PaperDocument objects provided to export.")

        first = docs[0]
        out_dir = qbank_root / first.program_code / first.subject_code
        i18n_dir = out_dir / "i18n"
        i18n_dir.mkdir(parents=True, exist_ok=True)

        meta_path = out_dir / "metadata.json"
        diag_path = out_dir / "diagrams.json"
        en_path = i18n_dir / "en.json"

        existing_meta: dict[str, Any] = (
            json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
        )
        existing_diagrams: dict[str, Any] = (
            json.loads(diag_path.read_text(encoding="utf-8")) if diag_path.exists() else {}
        )
        existing_en: dict[str, Any] = (
            json.loads(en_path.read_text(encoding="utf-8")) if en_path.exists() else {}
        )

        # Preserve paperDefaults if already curated, otherwise build from extracted header
        paper_defaults = existing_meta.get("paperDefaults") or {
            "programTitle": first.program_title or f"{first.program_code}",
            "subjectLine": first.subject_line or f"{first.subject_code}",
            "time": first.time_allowed or self.rules.default_time,
            "maxMarks": first.max_marks or self.rules.default_max_marks,
            **({"weightage": first.weightage} if first.weightage else {}),
            "note": first.note or self.rules.default_note,
        }

        papers_by_id: dict[str, dict[str, Any]] = {
            p["id"]: p for p in existing_meta.get("papers", []) if "id" in p
        }
        questions_map: dict[str, dict[str, Any]] = dict(existing_meta.get("questions", {}))
        diagrams_map: dict[str, dict[str, Any]] = dict(existing_diagrams)
        en_map: dict[str, dict[str, str]] = dict(existing_en)

        # Build deduplication lookup from existing diagrams
        diag_sig_to_id: dict[str, str] = {
            json.dumps({k: v for k, v in payload.items() if k != "diagramId"}, sort_keys=True, ensure_ascii=False): did
            for did, payload in diagrams_map.items()
        }
        next_diag_num = len(diagrams_map) + 1

        def register_diagram(payload: dict[str, Any]) -> str:
            nonlocal next_diag_num
            clean = {k: v for k, v in payload.items() if k != "diagramId"}
            sig = json.dumps(clean, sort_keys=True, ensure_ascii=False)
            if sig in diag_sig_to_id:
                return diag_sig_to_id[sig]
            while True:
                candidate = f"DIAG_{next_diag_num:03d}"
                next_diag_num += 1
                if candidate not in diagrams_map:
                    diagrams_map[candidate] = clean
                    diag_sig_to_id[sig] = candidate
                    return candidate

        for doc in docs:
            # Remove old questions belonging to this paper_id before writing fresh ones
            old_paper = papers_by_id.get(doc.paper_id)
            if old_paper:
                for old_item in old_paper.get("items", []):
                    old_qc = old_item.get("questionCode")
                    if old_qc:
                        questions_map.pop(old_qc, None)
                        en_map.pop(old_qc, None)

            local_diag_remap: dict[str, str] = {
                local_did: register_diagram(payload)
                for local_did, payload in doc.diagrams.items()
            }

            items: list[dict[str, str]] = []
            for q in doc.questions:
                items.append({"qNum": q.q_num, "questionCode": q.question_code})
                q_entry: dict[str, Any] = {}
                if q.nature and q.nature != "THEORY":
                    q_entry["nature"] = q.nature
                if q.marks is not None:
                    q_entry["marks"] = q.marks
                if q.marks_label:
                    q_entry["marksLabel"] = q.marks_label
                if q.media_refs:
                    q_entry["media"] = [
                        {
                            "id": ref["id"],
                            "diagramId": local_diag_remap.get(ref["diagramId"], ref["diagramId"]),
                        }
                        for ref in q.media_refs
                    ]
                questions_map[q.question_code] = q_entry
                en_map[q.question_code] = {"question": q.question_text}

            paper_obj: dict[str, Any] = {
                "id": doc.paper_id,
                "year": doc.year,
                "session": doc.session,
                "items": items,
            }
            if doc.note:
                paper_obj["note"] = doc.note
            papers_by_id[doc.paper_id] = paper_obj

        sorted_papers = sorted(papers_by_id.values(), key=lambda p: (p.get("year", 0), p.get("id", "")))
        final_meta = {
            "schemaVersion": 3,
            "programCode": first.program_code,
            "subjectCode": first.subject_code,
            "paperDefaults": paper_defaults,
            "papers": sorted_papers,
            "questions": questions_map,
        }

        meta_path.write_text(json.dumps(final_meta, indent=2, ensure_ascii=False), encoding="utf-8")
        diag_path.write_text(json.dumps(diagrams_map, indent=2, ensure_ascii=False), encoding="utf-8")
        en_path.write_text(json.dumps(en_map, indent=2, ensure_ascii=False), encoding="utf-8")

        return {
            "out_dir": str(out_dir),
            "exported_papers": [d.paper_id for d in docs],
            "total_papers": len(sorted_papers),
            "total_questions": len(questions_map),
            "total_diagrams": len(diagrams_map),
        }
