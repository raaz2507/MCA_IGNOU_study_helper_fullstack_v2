from __future__ import annotations

from pathlib import Path
import pymupdf

pymupdf.TOOLS.mupdf_display_errors(False)


class PdfWatermarkCleaner:
    """Removes 'Watermark' OCG layers and Adobe Watermark Form XObjects from PDFs."""

    def __init__(self, source_root: Path, output_root: Path) -> None:
        self.source_root = source_root
        self.output_root = output_root

    def _strip_watermark_xobjects(self, doc: pymupdf.Document, wm_xrefs: set[int]) -> None:
        """Clears streams and resources of Form XObjects marked as Watermark."""
        seen_xobjs: set[int] = set()
        for page in doc:
            for xref, _name, _invoker, _bbox in page.get_xobjects():
                if xref in seen_xobjs:
                    continue
                seen_xobjs.add(xref)
                try:
                    obj_str = doc.xref_object(xref, compressed=False)
                except Exception:  # noqa: BLE001
                    continue

                is_wm = "/Private /Watermark" in obj_str or any(
                    f"/OC {w} 0 R" in obj_str for w in wm_xrefs
                )
                if is_wm:
                    try:
                        doc.update_stream(xref, b"")
                        doc.xref_set_key(xref, "Resources", "<<>>")
                    except Exception:  # noqa: BLE001
                        pass

    def clean_file(self, src_pdf: Path, dest_pdf: Path, overwrite: bool = False) -> str:
        if dest_pdf.exists() and dest_pdf.stat().st_size > 0 and not overwrite:
            return "skipped"

        dest_pdf.parent.mkdir(parents=True, exist_ok=True)
        temp_pdf = dest_pdf.with_suffix(".pdf.part")

        doc = pymupdf.open(src_pdf)
        try:
            wm_xrefs = {
                xref
                for xref, info in doc.get_ocgs().items()
                if "watermark" in info.get("name", "").lower()
            }
            if wm_xrefs:
                doc.set_layer(-1, off=list(wm_xrefs))

            self._strip_watermark_xobjects(doc, wm_xrefs)

            try:
                doc.set_metadata({})
                doc.del_xml_metadata()
            except Exception:  # noqa: BLE001
                pass

            doc.save(temp_pdf, garbage=4, deflate=True)
        finally:
            doc.close()

        temp_pdf.replace(dest_pdf)
        return "cleaned"

    def clean_directory(
        self,
        program_folder: str,
        semester: str | None = None,
        course_code: str | None = None,
        overwrite: bool = False,
    ) -> tuple[int, int, int]:
        base_dir = self.source_root / program_folder
        if semester:
            base_dir = base_dir / semester
        if course_code and semester:
            base_dir = base_dir / course_code

        if not base_dir.exists():
            return 0, 0, 0

        pdfs = sorted(base_dir.rglob("*.pdf"))
        if course_code and not semester:
            code_low = course_code.lower().replace("-", "_")
            pdfs = [p for p in pdfs if code_low in str(p).lower().replace("-", "_")]

        total = len(pdfs)
        cleaned = 0
        skipped = 0
        failed = 0

        for idx, src_pdf in enumerate(pdfs, start=1):
            rel = src_pdf.relative_to(self.source_root)
            dest_pdf = self.output_root / rel
            pct = (idx / total * 100.0) if total else 100.0
            try:
                status = self.clean_file(src_pdf, dest_pdf, overwrite=overwrite)
                if status == "skipped":
                    skipped += 1
                    print(f"[{idx}/{total} | {pct:5.1f}%] SKIP (exists): {rel}", flush=True)
                else:
                    cleaned += 1
                    print(f"[{idx}/{total} | {pct:5.1f}%] CLEANED: {rel}", flush=True)
            except Exception as exc:  # noqa: BLE001
                failed += 1
                print(f"[{idx}/{total} | {pct:5.1f}%] FAILED ({exc}): {rel}", flush=True)

        return cleaned, skipped, failed
