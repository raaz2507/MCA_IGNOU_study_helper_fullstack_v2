import json
import re
from pathlib import Path
from .models import ExtractedPaper, PaperDefaults


class QBankWriter:
    """Writes separated metadata.json, diagrams.json, i18n/en.json, and lossless media (preserving curated data)."""

    CURATED_MEDIA_KINDS = ("graph", "tree", "math", "matrix")

    def write(
        self,
        out_dir: Path,
        program_code: str,
        subject_code: str,
        defaults: PaperDefaults,
        papers: list[ExtractedPaper],
    ) -> dict:
        i18n_dir = out_dir / "i18n"
        media_dir = out_dir / "media"
        i18n_dir.mkdir(parents=True, exist_ok=True)
        media_dir.mkdir(parents=True, exist_ok=True)

        meta_path = out_dir / "metadata.json"
        diag_path = out_dir / "diagrams.json"
        en_path = i18n_dir / "en.json"

        existing_meta: dict = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
        existing_diagrams: dict = json.loads(diag_path.read_text(encoding="utf-8")) if diag_path.exists() else {}
        existing_en: dict = json.loads(en_path.read_text(encoding="utf-8")) if en_path.exists() else {}
        existing_papers_by_id = {p["id"]: p for p in existing_meta.get("papers", []) if "id" in p}
        existing_questions: dict = existing_meta.get("questions", {})

        metadata = {
            "schemaVersion": 3,
            "programCode": program_code,
            "subjectCode": subject_code,
            "paperDefaults": {
                "programTitle": defaults.program_title,
                "subjectLine": defaults.subject_line,
                "time": defaults.time,
                "maxMarks": defaults.max_marks,
                "weightage": defaults.weightage,
                "note": defaults.note,
            },
            "papers": [],
            "questions": {},
        }

        diagrams: dict[str, dict] = {}
        diagram_hash_to_id: dict[str, str] = {}
        diag_counter = 1

        def register_diagram(diag_payload: dict, preferred_id: str | None = None) -> str:
            nonlocal diag_counter
            clean_payload = {k: v for k, v in diag_payload.items() if k != "id"}
            sig = json.dumps(clean_payload, sort_keys=True, ensure_ascii=False)
            if sig in diagram_hash_to_id:
                return diagram_hash_to_id[sig]
            diag_id = preferred_id if (preferred_id and preferred_id not in diagrams) else f"DIAG_{diag_counter:03d}"
            while diag_id in diagrams:
                diag_counter += 1
                diag_id = f"DIAG_{diag_counter:03d}"
            diagrams[diag_id] = clean_payload
            diagram_hash_to_id[sig] = diag_id
            diag_counter += 1
            return diag_id

        def resolve_prev_media(raw_list: list[dict]) -> list[dict]:
            resolved = []
            for item in raw_list:
                did = item.get("diagramId")
                if did and did in existing_diagrams:
                    resolved.append({"id": item.get("id", "m1"), "diagramId": did, **existing_diagrams[did]})
                else:
                    resolved.append(item)
            return resolved

        en_i18n: dict[str, dict] = {}
        total_media = 0

        for paper in papers:
            existing_paper = existing_papers_by_id.get(paper.id, {})
            if not paper.questions and existing_paper.get("items"):
                paper_obj = {
                    "id": paper.id,
                    "year": paper.year,
                    "session": paper.session,
                    "items": existing_paper["items"],
                }
                if existing_paper.get("set"):
                    paper_obj["set"] = existing_paper["set"]
                if existing_paper.get("note"):
                    paper_obj["note"] = existing_paper["note"]
                metadata["papers"].append(paper_obj)
                for item in existing_paper["items"]:
                    qc = item["questionCode"]
                    if qc in existing_questions:
                        q_copy = dict(existing_questions[qc])
                        if "media" in q_copy:
                            new_refs = []
                            for m in resolve_prev_media(q_copy["media"]):
                                did = register_diagram(m, m.get("diagramId"))
                                new_refs.append({"id": m.get("id", "m1"), "diagramId": did})
                            q_copy["media"] = new_refs
                            total_media += len(new_refs)
                        metadata["questions"][qc] = q_copy
                    if qc in existing_en:
                        en_i18n[qc] = existing_en[qc]
                continue

            paper_items = []
            for q in paper.questions:
                paper_items.append({"qNum": q.q_num, "questionCode": q.question_code})
                prev_q = existing_questions.get(q.question_code, {})
                prev_media = resolve_prev_media(prev_q.get("media", []))
                has_curated_media = any(
                    m.get("kind") in self.CURATED_MEDIA_KINDS
                    or (m.get("kind") == "table" and any(fm.kind in ("svg", "image") for fm in q.media))
                    for m in prev_media
                )

                media_refs = []
                if has_curated_media:
                    for m in prev_media:
                        did = register_diagram(m, m.get("diagramId"))
                        media_refs.append({"id": m.get("id", "m1"), "diagramId": did})
                        total_media += 1
                else:
                    for m in q.media:
                        if m.kind == "table":
                            did = register_diagram({"kind": "table", "headers": m.headers, "rows": m.rows})
                            media_refs.append({"id": m.id, "diagramId": did})
                        else:
                            (media_dir / m.file_name).write_bytes(m.data_bytes)
                            did = register_diagram({"kind": m.kind, "file": f"media/{m.file_name}"})
                            media_refs.append({"id": m.id, "diagramId": did})
                        total_media += 1

                q_entry: dict = {}
                effective_nature = prev_q.get("nature") if has_curated_media else q.nature
                if effective_nature and effective_nature != "THEORY":
                    q_entry["nature"] = effective_nature
                if q.marks is not None:
                    q_entry["marks"] = q.marks
                elif prev_q.get("marks") is not None:
                    q_entry["marks"] = prev_q["marks"]
                if q.marks_label:
                    q_entry["marksLabel"] = q.marks_label
                elif prev_q.get("marksLabel"):
                    q_entry["marksLabel"] = prev_q["marksLabel"]
                if media_refs:
                    q_entry["media"] = media_refs

                metadata["questions"][q.question_code] = q_entry

                prev_text = existing_en.get(q.question_code, {}).get("question", "")
                if "$" in prev_text or (has_curated_media and prev_text):
                    final_text = prev_text
                else:
                    final_text = q.text
                    if has_curated_media and "{{MEDIA:" not in final_text:
                        final_text = f"{final_text}\n{{{{MEDIA:m1}}}}"
                    elif not media_refs and "{{MEDIA:" in final_text:
                        final_text = re.sub(r"\n?\{\{MEDIA:[^}]+\}\}", "", final_text).strip()
                en_i18n[q.question_code] = {"question": final_text}

            paper_obj: dict = {
                "id": paper.id,
                "year": paper.year,
                "session": paper.session,
                "items": paper_items,
            }
            if paper.set_code and paper.set_code != "SET1":
                paper_obj["set"] = paper.set_code
            if paper.scanned_pages:
                scanned_refs = []
                for sp in paper.scanned_pages:
                    (media_dir / sp.file_name).write_bytes(sp.data_bytes)
                    scanned_refs.append(f"media/{sp.file_name}")
                    total_media += 1
                paper_obj["scannedPages"] = scanned_refs
            if paper.note and paper.note.lower() != defaults.note.lower():
                paper_obj["note"] = paper.note
            metadata["papers"].append(paper_obj)

        meta_path.write_text(json.dumps(metadata, indent=2, ensure_ascii=False), encoding="utf-8")
        diag_path.write_text(json.dumps(diagrams, indent=2, ensure_ascii=False), encoding="utf-8")
        en_path.write_text(json.dumps(en_i18n, indent=2, ensure_ascii=False), encoding="utf-8")

        return {
            "papersCount": len(papers),
            "questionsCount": len(en_i18n),
            "diagramsCount": len(diagrams),
            "mediaCount": total_media,
            "metadataKb": round(meta_path.stat().st_size / 1024, 1),
            "diagramsKb": round(diag_path.stat().st_size / 1024, 1),
            "enI18nKb": round(en_path.stat().st_size / 1024, 1),
        }
