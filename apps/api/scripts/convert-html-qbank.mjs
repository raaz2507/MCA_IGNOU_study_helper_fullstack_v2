import fs from "node:fs";
import path from "node:path";

const INPUT_HTML =
	process.argv[2] ||
	"d:\\projects\\MCA_IGNOU_study_helper_fullstack\\storage\\resources\\MCA_new\\Semester_1\\MCS_211\\exam_papers\\mcs_211.html";
const OUT_DIR =
	process.argv[3] ||
	"D:\\projects\\MCA_IGNOU_study_helper_fullstack_v2\\apps\\api\\content\\qbank\\MCA_NEW\\MCS-211";

function cleanText(raw) {
	return raw
		.replace(/\[cite:[^\]]*\]/gi, "")
		.replace(/<[^>]+>/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function parseTable(tableHtml, id) {
	const thMatches = Array.from(tableHtml.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)).map((m) => cleanText(m[1]));
	const rows = [];
	const tbodyMatch = tableHtml.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/i);
	const bodyHtml = tbodyMatch ? tbodyMatch[1] : tableHtml;
	for (const tr of bodyHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
		const tds = Array.from(tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)).map((m) => cleanText(m[1]));
		if (tds.length > 0) rows.push(tds);
	}
	return { id, kind: "table", headers: thMatches, rows };
}

function extractTopLevelLis(listHtml) {
	const items = [];
	const tokenRe = /<\/?(ol|ul|li)\b[^>]*>/gi;
	let depth = 0;
	let liStart = -1;
	let contentStart = -1;

	for (const m of listHtml.matchAll(tokenRe)) {
		const tag = m[0].toLowerCase();
		const isClose = tag.startsWith("</");
		const name = m[1].toLowerCase();
		if (name === "li") {
			if (!isClose) {
				if (depth === 0) {
					liStart = m.index;
					contentStart = m.index + m[0].length;
				}
				depth++;
			} else {
				depth--;
				if (depth === 0 && liStart !== -1) {
					items.push(listHtml.slice(contentStart, m.index));
					liStart = -1;
				}
			}
		} else {
			if (!isClose) depth++;
			else depth--;
		}
	}
	return items;
}

function parsePaperMeta(pageTag, headerHtml) {
	const idMatch = pageTag.match(/\bid=["']([^"']+)["']/i);
	const setMatch = pageTag.match(/\bdata-set=["']([^"']+)["']/i);
	const h3Match = headerHtml.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
	const sessionRaw = h3Match ? cleanText(h3Match[1]).replace(/^Term-End Examination:\s*/i, "") : "";
	const yearMatch = sessionRaw.match(/(20\d{2})/);
	const monthMatch = sessionRaw.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/i);
	const year = yearMatch ? Number(yearMatch[1]) : 2021;
	const monthShort = monthMatch ? monthMatch[1].slice(0, 3).toUpperCase() : "TEE";
	const setNum = setMatch ? `SET${setMatch[1]}` : "SET1";
	return {
		id: idMatch ? idMatch[1] : `mcs211_${year}_${monthShort.toLowerCase()}`,
		year,
		session: sessionRaw || `${monthShort} ${year}`,
		monthShort,
		set: setNum
	};
}

function parseMarksAndText(fragmentHtml) {
	const media = [];
	let working = fragmentHtml;
	let mediaIdx = 1;

	working = working.replace(/<table\b[\s\S]*?<\/table>/gi, (tbl) => {
		const id = `m${mediaIdx++}`;
		media.push(parseTable(tbl, id));
		return ` {{MEDIA:${id}}} `;
	});

	working = working.replace(/<svg\b[\s\S]*?<\/svg>/gi, (svg) => {
		const id = `m${mediaIdx++}`;
		media.push({ id, kind: "svg", content: svg.replace(/\s+/g, " ").trim() });
		return ` {{MEDIA:${id}}} `;
	});

	let text = working
		.replace(/\r?\n/g, " ")
		.replace(/<\/p>\s*<p[^>]*>/gi, "\n")
		.replace(/<sup[^>]*>(.*?)<\/sup>/gi, "^$1")
		.replace(/<sub[^>]*>(.*?)<\/sub>/gi, "_$1")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/\[cite:[^\]]*\]/gi, "")
		.replace(/<[^>]+>/g, " ")
		.replace(/[ \t]+/g, " ")
		.replace(/\s*\n\s*/g, "\n")
		.trim();

	let marks = null;
	const marksMatch = text.match(/\s*\[(\d{1,2})\s*(?:marks?)?\]/i) || text.match(/\s*\((\d{1,2})\s*marks?\)/i);
	if (marksMatch) {
		marks = Number(marksMatch[1]);
		text = (text.slice(0, marksMatch.index) + text.slice(marksMatch.index + marksMatch[0].length))
			.replace(/\n\s*\n/g, "\n")
			.trim();
	}

	return { text, marks, media };
}

const html = fs.readFileSync(INPUT_HTML, "utf8");
const pageMatches = Array.from(html.matchAll(/<div\b[^>]*class=["'][^"']*\bpage\b[^"']*["'][^>]*>/gi));

const metadata = {
	schemaVersion: 2,
	programCode: "MCA_NEW",
	subjectCode: "MCS-211",
	paperDefaults: {
		programTitle: "MASTER IN COMPUTER APPLICATIONS (MCA-NEW)",
		subjectLine: "MCS-211: DESIGN AND ANALYSIS OF ALGORITHMS",
		time: "3 Hours",
		maxMarks: 100,
		weightage: "70%",
		note: "Question No. 1 is compulsory. Attempt any three questions from the rest."
	},
	papers: [],
	questions: {},
	concepts: {}
};

const enI18n = {};

for (let i = 0; i < pageMatches.length; i++) {
	const start = pageMatches[i].index;
	const end = pageMatches[i + 1]?.index ?? html.length;
	const pageBlock = html.slice(start, end);
	const headerMatch = pageBlock.match(/<header\b[^>]*>([\s\S]*?)<\/header>/i);
	const paperInfo = parsePaperMeta(pageMatches[i][0], headerMatch ? headerMatch[1] : "");

	const olStart = pageBlock.indexOf("<ol");
	const olEnd = pageBlock.lastIndexOf("</ol>");
	const bodyOl = olStart !== -1 && olEnd !== -1 ? pageBlock.slice(pageBlock.indexOf(">", olStart) + 1, olEnd) : "";
	const topQuestions = extractTopLevelLis(bodyOl);

	const paperItems = [];
	topQuestions.forEach((qBlock, qIdx) => {
		const qNumber = qIdx + 1;
		const subOlMatch = qBlock.match(/<ol\b[^>]*>([\s\S]*)<\/ol>/i);
		const subItems = subOlMatch ? extractTopLevelLis(subOlMatch[1]) : [qBlock];

		subItems.forEach((subHtml, subIdx) => {
			const subLetter = subOlMatch ? String.fromCharCode(97 + subIdx) : "";
			const qNum = `${qNumber}${subLetter}`;
			const questionCode = `MCA_MCS211_${paperInfo.year}_${paperInfo.monthShort}_${paperInfo.set}_Q${qNum.toUpperCase()}`;
			const parsed = parseMarksAndText(subHtml);
			if (!parsed.text) return;

			paperItems.push({ qNum, questionCode });
			metadata.questions[questionCode] = {
				...(parsed.marks !== null ? { marks: parsed.marks } : {}),
				nature: parsed.media.some((m) => m.kind === "svg" || m.kind === "table") ? "NUMERICAL" : "THEORY",
				matchType: "UNIQUE",
				...(parsed.media.length > 0 ? { media: parsed.media } : {})
			};

			const firstSentence = parsed.text.split(/[?.!\n]/)[0].trim();
			enI18n[questionCode] = {
				title: firstSentence.slice(0, 90) + (firstSentence.length > 90 ? "..." : ""),
				question: parsed.text
			};
		});
	});

	metadata.papers.push({
		id: paperInfo.id,
		year: paperInfo.year,
		session: paperInfo.session,
		set: paperInfo.set,
		items: paperItems
	});
}

fs.mkdirSync(path.join(OUT_DIR, "i18n"), { recursive: true });
const metaPath = path.join(OUT_DIR, "metadata.json");
const enPath = path.join(OUT_DIR, "i18n", "en.json");
fs.writeFileSync(metaPath, JSON.stringify(metadata, null, 2), "utf8");
fs.writeFileSync(enPath, JSON.stringify(enI18n, null, 2), "utf8");

const metaKb = (fs.statSync(metaPath).size / 1024).toFixed(1);
const enKb = (fs.statSync(enPath).size / 1024).toFixed(1);
const origKb = (fs.statSync(INPUT_HTML).size / 1024).toFixed(1);

console.log(
	JSON.stringify(
		{
			papersCount: metadata.papers.length,
			questionsCount: Object.keys(metadata.questions).length,
			mediaCount: Object.values(metadata.questions).reduce((acc, q) => acc + (q.media?.length || 0), 0),
			originalHtmlKb: Number(origKb),
			metadataJsonKb: Number(metaKb),
			enI18nJsonKb: Number(enKb)
		},
		null,
		2
	)
);
