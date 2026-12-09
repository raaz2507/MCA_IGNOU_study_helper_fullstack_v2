from __future__ import annotations

import json
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urljoin

from bs4 import BeautifulSoup

from core.catalog_models import PdfEntry, ProgramConfig
from core.http_client import HttpClient


COURSE_CODE_RE = re.compile(r"\b([A-Z]{2,5})[-\s_]?(\d{2,3})\b", re.IGNORECASE)
SET_RE = re.compile(r"\bSet[-\s_]*(\d+)\b", re.IGNORECASE)


class QuestionPaperModule:
    """Discovers IGNOU previous-year question papers from both Pre-Question (2021-2024) and ldd (2025+)."""

    BASE_QP_URL = "https://www.ignou.ac.in/viewFile/ldd"
    PRE_QUESTION_INDEX = "https://webservices.ignou.ac.in/Pre-Question/"

    def __init__(
        self,
        program_cfg: ProgramConfig,
        http_client: HttpClient,
        data_dir: Path,
        qp_config: dict[str, Any] | None = None,
    ) -> None:
        self.config = program_cfg
        self.http = http_client
        self.data_dir = data_dir
        cfg = qp_config or {}
        self.ldd_base_url = cfg.get("ldd_base_url", self.BASE_QP_URL).rstrip("/")
        self.pre_question_index = cfg.get("pre_question_index", self.PRE_QUESTION_INDEX)
        self.start_year = int(cfg.get("start_year", 2021))
        self.end_year = int(cfg.get("end_year") or datetime.now().year)
        self.session_overrides: dict[str, str] = cfg.get("session_overrides", {})
        self.code_aliases: dict[str, list[str]] = {
            k.upper(): [a.upper() for a in v]
            for k, v in cfg.get("code_aliases", {}).items()
        }

    def _build_search_code_map(self, target_codes: set[str]) -> dict[str, str]:
        """Maps each searchable code (including aliases) to its canonical target code."""
        search_map: dict[str, str] = {code: code for code in target_codes}
        for target_code in target_codes:
            for alias in self.code_aliases.get(target_code, []):
                search_map.setdefault(alias, target_code)
        return search_map

    def _load_subject_semesters(self) -> dict[str, str]:
        slm_path = self.data_dir / self.config.catalog_file
        if not slm_path.exists():
            return {}
        with slm_path.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        mapping: dict[str, str] = {}
        for sem, courses in data.get("semesters", {}).items():
            for code in courses.keys():
                mapping[code] = sem
        return mapping

    def _check_url_exists(self, url: str) -> bool:
        try:
            with self.http.session.get(
                url,
                stream=True,
                timeout=12,
                allow_redirects=True,
                verify=self.http.verify_ssl,
            ) as resp:
                if resp.status_code != 200:
                    return False
                first_bytes = next(resp.iter_content(8), b"")
                return first_bytes.startswith(b"%PDF-")
        except Exception:  # noqa: BLE001
            return False

    def _collect_from_pre_question(
        self, search_to_target: dict[str, str]
    ) -> list[tuple[str, str, str, str, str, str]]:
        """Scrapes 2021-2024 question papers from all school pages on webservices.ignou.ac.in/Pre-Question/."""
        results: list[tuple[str, str, str, str, str, str]] = []
        try:
            resp = self.http.session.get(
                self.PRE_QUESTION_INDEX, timeout=20, verify=self.http.verify_ssl
            )
            resp.raise_for_status()
        except Exception as exc:  # noqa: BLE001
            print(f"[qp-collect] Pre-Question index skipped: {exc}", flush=True)
            return results

        soup = BeautifulSoup(resp.text, "html.parser")
        session_pages: list[tuple[str, str, str]] = []
        for a in soup.select("a[href]"):
            text = " ".join(a.get_text(" ", strip=True).split())
            href = a.get("href", "").strip()
            if not href or not href.lower().endswith(".htm"):
                continue
            yr_match = re.search(r"(20\d{2})", text)
            if not yr_match:
                continue
            yr = int(yr_match.group(1))
            if yr < self.start_year or yr > 2024:
                continue
            sess = "June" if "june" in text.lower() else ("Dec" if "dec" in text.lower() else "")
            if not sess:
                continue
            session_pages.append((str(yr), sess, urljoin(self.PRE_QUESTION_INDEX, href)))

        for yr_str, sess_name, sess_url in session_pages:
            try:
                s_resp = self.http.session.get(
                    sess_url, timeout=20, verify=self.http.verify_ssl
                )
                s_soup = BeautifulSoup(s_resp.text, "html.parser")
                school_hrefs: list[str] = []
                seen_hrefs: set[str] = set()
                for a in s_soup.select("a[href]"):
                    h = a.get("href", "").strip()
                    if not h or h.startswith("#") or "javascript:" in h.lower():
                        continue
                    if not h.lower().endswith((".htm", ".html")):
                        continue
                    lower_h = h.lower()
                    if any(skip in lower_h for skip in ("index.", "home.", "pre-question")):
                        continue
                    full_school_url = urljoin(sess_url, h)
                    if full_school_url not in seen_hrefs:
                        seen_hrefs.add(full_school_url)
                        school_hrefs.append(full_school_url)

                if not school_hrefs:
                    continue

                matched_in_sess = 0
                for school_url in school_hrefs:
                    try:
                        p_resp = self.http.session.get(
                            school_url, timeout=20, verify=self.http.verify_ssl
                        )
                        p_soup = BeautifulSoup(p_resp.text, "html.parser")
                    except Exception:  # noqa: BLE001
                        continue

                    for a in p_soup.select("a[href]"):
                        href = a.get("href", "").strip()
                        if ".pdf" not in href.lower():
                            continue
                        stem = unquote(href.rsplit("/", 1)[-1].rsplit(".", 1)[0])
                        m = COURSE_CODE_RE.search(stem)
                        if not m:
                            continue
                        norm_code = f"{m.group(1).upper()}_{m.group(2)}"
                        target_code = search_to_target.get(norm_code)
                        if not target_code:
                            continue
                        hyphen_code = target_code.replace("_", "-")
                        set_m = SET_RE.search(stem)
                        set_name = f"Set-{set_m.group(1)}" if set_m else ""
                        if set_name:
                            filename = f"{hyphen_code}_{yr_str}_{sess_name}_{set_name}.pdf"
                        else:
                            filename = f"{hyphen_code}_{yr_str}_{sess_name}.pdf"
                        full_url = urljoin(school_url, href)
                        results.append((target_code, yr_str, sess_name, set_name, filename, full_url))
                        matched_in_sess += 1
                print(
                    f"[qp-collect] Pre-Question {yr_str} {sess_name}: {matched_in_sess} PDFs matched",
                    flush=True,
                )
            except Exception as exc:  # noqa: BLE001
                print(f"[qp-collect] Skipped {yr_str} {sess_name}: {exc}", flush=True)

        return results

    def collect_and_save(self) -> tuple[Path, int]:
        subject_semesters = self._load_subject_semesters()
        if not subject_semesters:
            raise FileNotFoundError(
                f"Run study_material collect first for {self.config.key} so course list exists."
            )

        target_codes = set(subject_semesters.keys())
        search_to_target = self._build_search_code_map(target_codes)

        # 1. Collect 2021-2024 from Pre-Question portal
        found_items = self._collect_from_pre_question(search_to_target)

        # 2. Collect 2024 Dec (via override) + 2025+ from ignou.ac.in/viewFile/ldd/
        sessions: list[tuple[str, str, str]] = []
        for yr in range(self.end_year, 2024, -1):
            for sess_name, default_prefix in [("Dec", "qpdec"), ("June", "qpjune")]:
                key = f"{yr}_{sess_name}"
                slug = self.session_overrides.get(key, f"{default_prefix}{yr}")
                sessions.append((str(yr), sess_name, slug))
        for key, slug in self.session_overrides.items():
            yr_str, sess_name = key.split("_", 1)
            if int(yr_str) <= 2024:
                sessions.append((yr_str, sess_name, slug))

        tasks: list[tuple[str, str, str, str, str, str]] = []
        for code in sorted(target_codes):
            target_hyphen = code.replace("_", "-")
            search_codes = [code] + [a for a in self.code_aliases.get(code, []) if a != code]
            for search_code in search_codes:
                search_hyphen = search_code.replace("_", "-")
                for yr_str, sess_name, folder_slug in sessions:
                    url = f"{self.ldd_base_url}/{folder_slug}/{search_hyphen}.pdf"
                    filename = f"{target_hyphen}_{yr_str}_{sess_name}.pdf"
                    tasks.append((code, yr_str, sess_name, "", filename, url))

        print(
            f"[qp-collect] Checking {len(tasks)} candidate URLs (2025+) for {self.config.program_folder}...",
            flush=True,
        )

        total_tasks = len(tasks)
        checked = 0
        with ThreadPoolExecutor(max_workers=8) as pool:
            future_map = {
                pool.submit(self._check_url_exists, t[5]): t for t in tasks
            }
            for fut in as_completed(future_map):
                t = future_map[fut]
                checked += 1
                exists = fut.result()
                pct = checked / total_tasks * 100.0
                if exists:
                    found_items.append(t)
                    print(
                        f"[{checked}/{total_tasks} | {pct:5.1f}%] FOUND: {t[0]} ({t[1]} {t[2]})",
                        flush=True,
                    )
                elif checked % 25 == 0 or checked == total_tasks:
                    print(
                        f"[{checked}/{total_tasks} | {pct:5.1f}%] Checking... (found_2025+={len(found_items)})",
                        flush=True,
                    )

        # Deduplicate by (code, year, session, set_name)
        dedup: dict[tuple[str, str, str, str], tuple[str, str, str, str, str, str]] = {}
        for item in found_items:
            dedup[(item[0], item[1], item[2], item[3])] = item

        subjects_obj: dict[str, Any] = {}
        for code, yr_str, sess_name, set_name, filename, url in sorted(dedup.values()):
            sem = subject_semesters.get(code, "General")
            folder_path = f"{self.config.program_folder}/{sem}/{code}/exam_papers"
            subj = subjects_obj.setdefault(
                code, {"folder": folder_path, "papers": {}}
            )
            yr_bucket = subj["papers"].setdefault(yr_str, {})
            entry = {"filename": filename, "url": url}
            if set_name:
                yr_bucket.setdefault(sess_name, {})[set_name] = entry
            else:
                yr_bucket[sess_name] = entry

        qp_filename = self.config.catalog_file.replace("_catalog.json", "_qp_catalog.json")
        out_path = self.data_dir / qp_filename
        payload = {
            "program": self.config.program_folder,
            "type": "question_papers",
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "total_pdfs": len(dedup),
            "subjects": subjects_obj,
        }
        with out_path.open("w", encoding="utf-8") as fh:
            json.dump(payload, fh, indent=2, ensure_ascii=False)

        return out_path, len(dedup)

    def load_entries(self) -> list[PdfEntry]:
        qp_filename = self.config.catalog_file.replace("_catalog.json", "_qp_catalog.json")
        path = self.data_dir / qp_filename
        with path.open("r", encoding="utf-8") as fh:
            data = json.load(fh)

        entries: list[PdfEntry] = []
        for code, subj_obj in data.get("subjects", {}).items():
            folder = subj_obj["folder"]
            parts = folder.split("/")
            sem = parts[1] if len(parts) > 1 else "General"
            for yr_str, sessions in subj_obj.get("papers", {}).items():
                for sess_name, val in sessions.items():
                    if "url" in val:
                        entries.append(
                            PdfEntry(
                                program=data["program"],
                                semester=sem,
                                course_code=code,
                                course_title=code.replace("_", "-"),
                                block_title=yr_str,
                                unit_title=f"{yr_str} {sess_name}",
                                filename=val["filename"],
                                pdf_url=val["url"],
                                relative_path=f"{folder}/{val['filename']}",
                            )
                        )
                    else:
                        for set_name, item in val.items():
                            entries.append(
                                PdfEntry(
                                    program=data["program"],
                                    semester=sem,
                                    course_code=code,
                                    course_title=code.replace("_", "-"),
                                    block_title=yr_str,
                                    unit_title=f"{yr_str} {sess_name} {set_name}",
                                    filename=item["filename"],
                                    pdf_url=item["url"],
                                    relative_path=f"{folder}/{item['filename']}",
                                )
                            )
        return entries
