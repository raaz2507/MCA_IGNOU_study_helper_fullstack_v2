import path from "node:path";
import { pathToFileURL } from "node:url";

// Usage: node render_via_main_app.mjs <qbankRoot> <programCode> <subjectCode>
const [, , qbankRoot, programCode, subjectCode] = process.argv;
if (!qbankRoot || !programCode || !subjectCode) {
  console.error("Usage: node render_via_main_app.mjs <qbankRoot> <programCode> <subjectCode>");
  process.exit(1);
}

process.env.QBANK_ROOT = path.resolve(qbankRoot);

const servicePath = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  "..",
  "..",
  "apps",
  "api",
  "dist",
  "modules",
  "catalog",
  "html-paper.service.js"
);

const { htmlPaperService } = await import(pathToFileURL(servicePath).href);
const html = await htmlPaperService.loadHtmlContent(`qbank://${programCode}/${subjectCode}`, "en");
process.stdout.write(html);
