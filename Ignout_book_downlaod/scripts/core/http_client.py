from __future__ import annotations

import time
from pathlib import Path

import requests
import urllib3
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry


class HttpClient:
    """Resilient HTTP client with retries, rate-limiting, and streaming downloads."""

    def __init__(
        self,
        base_url: str,
        verify_ssl: bool = False,
        request_delay: float = 0.25,
        max_retries: int = 3,
        timeout: int = 30,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.verify_ssl = verify_ssl
        self.request_delay = request_delay
        self.timeout = timeout

        if not self.verify_ssl:
            urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

        self.session = requests.Session()
        self.session.headers.update(
            {
                "User-Agent": (
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                    "IGNOU-StudyHelper-Archiver/1.0"
                )
            }
        )
        retry_strategy = Retry(
            total=max_retries,
            backoff_factor=1.0,
            status_forcelist=[429, 500, 502, 503, 504],
            allowed_methods=["GET", "HEAD"],
        )
        adapter = HTTPAdapter(max_retries=retry_strategy)
        self.session.mount("https://", adapter)
        self.session.mount("http://", adapter)

    def normalize_url(self, href: str) -> str:
        if href.startswith("http://egyankosh.ac.in"):
            href = "https://egyankosh.ac.in" + href[len("http://egyankosh.ac.in") :]
        if href.startswith("http://") or href.startswith("https://"):
            scheme, rest = href.split("://", 1)
            while "//" in rest:
                rest = rest.replace("//", "/")
            return f"{scheme}://{rest}"
        clean_path = "/" + href.lstrip("/")
        while "//" in clean_path:
            clean_path = clean_path.replace("//", "/")
        return f"{self.base_url}{clean_path}"

    def get_html(self, url_or_path: str) -> str:
        url = self.normalize_url(url_or_path)
        if self.request_delay > 0:
            time.sleep(self.request_delay)
        resp = self.session.get(url, timeout=self.timeout, verify=self.verify_ssl)
        resp.raise_for_status()
        return resp.text

    def download_file(self, url_or_path: str, dest_path: Path) -> int:
        url = self.normalize_url(url_or_path)
        dest_path.parent.mkdir(parents=True, exist_ok=True)
        temp_path = dest_path.with_suffix(dest_path.suffix + ".part")

        if self.request_delay > 0:
            time.sleep(self.request_delay)

        with self.session.get(
            url, stream=True, timeout=max(self.timeout, 60), verify=self.verify_ssl
        ) as resp:
            resp.raise_for_status()
            written = 0
            with temp_path.open("wb") as fh:
                for chunk in resp.iter_content(chunk_size=65536):
                    if chunk:
                        fh.write(chunk)
                        written += len(chunk)

        temp_path.replace(dest_path)
        return written
