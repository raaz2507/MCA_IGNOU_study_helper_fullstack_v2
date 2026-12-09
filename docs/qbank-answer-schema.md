# QBank Answer & Diagram Schema v2 (Clean Architecture — No Legacy Fallback)

यह नया v2 स्कीमा **Structure (लेआउट)**, **Language Text (`hi` / `en`)**, **Code**, और **Diagrams** को पूरी तरह अलग रखता है।

---

## 1. Folder Structure (`apps/api/content/qbank/<PROGRAM>/<SUBJECT>/`)

```text
MCS-211/
├── metadata.json                    # Papers, questionCode list, marks, question media refs
├── concepts.json                    # Blocks, Units, Concept IDs -> questionCode mapping
├── diagrams.que.json                # ONLY Question Paper diagrams (DIAG_*)
├── i18n/
│   ├── en.json                      # Question text & concept titles (English)
│   └── hi.json                      # (Optional) Question text & concept titles (Hindi/Hinglish)
└── answers/
    ├── index.json                   # Master Answer Manifest (per subject): status, mapping, counts
    ├── diagrams.ans.json            # ONLY Answer diagrams (ANS_DIAG_*)
    ├── structure/                   # Language-independent Answer Layout (heading, paragraph, code, diagram, table)
    │   └── <CONCEPT_ID>.json
    ├── hi/                          # ONLY Text map (key -> Hinglish/Hindi string)
    │   └── <CONCEPT_ID>.json
    └── en/                          # ONLY Text map (key -> Translated English string)
        └── <CONCEPT_ID>.json
```

### हर फाइल का रोल:
1. **`answers/index.json` (Master per Subject)**:
   - पूरे विषय के सभी कॉन्सेप्ट्स का मास्टर इंडेक्स — कौन-सा `conceptId` किस `questionCode` को `common` से या `variants` से सर्व करता है, और उसका स्टेटस (`missing` | `draft` | `approved` | `translated`) क्या है।
   - Editor Dashboard एक ही फाइल पढ़कर पूरा कवरेज और प्रोग्रेस दिखा देता है।
2. **`answers/structure/<CONCEPT_ID>.json` (Structure / Blueprint)**:
   - यह तय करता है कि **कहाँ Heading है**, **कहाँ Paragraph टूटेगा**, **कहाँ Code ब्लॉक है**, **कहाँ Diagram लगेगा**, **कहाँ Diagram का Caption आएगा**, **कहाँ Table बनेगी**, और **कहाँ Highlight बॉक्स रहेगा**।
   - इसमें कोई भाषा-विशेष टेक्स्ट नहीं होता — सिर्फ़ `textKey` (जैसे `"c.s1.h"`, `"c.s1.p1"`) होते हैं।
3. **`answers/hi/<CONCEPT_ID>.json` & `answers/en/<CONCEPT_ID>.json` (Pure Text Maps)**:
   - इनमें सिर्फ़ `{ "<textKey>": "<text>" }` होता है।
   - Translation के समय Gemini को सिर्फ़ `hi/<CONCEPT_ID>.json` के टेक्स्ट ट्रांसलेट करने होते हैं — Structure, Code, और Diagrams को हाथ भी नहीं लगाना पड़ता!
4. **`answers/diagrams.ans.json`**:
   - सिर्फ़ Answer के सभी डायग्राम (`graph`, `tree`, `table` आदि) `ANS_DIAG_*` ID के साथ यहाँ रहते हैं।

---

## 2. Master File Schema (`answers/index.json`)

```json
{
  "schemaVersion": 2,
  "subjectCode": "MCS-211",
  "updatedAt": "2026-12-07T13:30:00.000Z",
  "concepts": {
    "MCS211_KRUSKALS_MST": {
      "status": "draft",
      "hasCommon": true,
      "variantCodes": ["MCA_MCS211_2026_JUN_SET1_Q1H"],
      "diagramIds": ["ANS_DIAG_KRUSKAL_2026_Q1H_MST"],
      "languages": {
        "hi": { "ready": true, "style": "hinglish", "updatedAt": "2026-12-07T13:30:00.000Z" },
        "en": { "ready": false }
      }
    }
  }
}
```

---

## 3. Structure File Schema (`answers/structure/<CONCEPT_ID>.json`)

यह फाइल पूरे आंसर का **exact block-by-block layout** रखती है:

```ts
export interface AnswerStructureFile {
	schemaVersion: 2;
	conceptId: string;
	common?: AnswerModeLayout;
	variants?: Record<string, AnswerModeLayout>; // key = questionCode
}

export interface AnswerModeLayout {
	exam: AnswerBlock[];     // IGNOU Exam-ready structure
	simple?: AnswerBlock[];  // Optional simplified structure
}

export type AnswerBlock =
	| { id: string; type: "heading"; textKey: string }
	| { id: string; type: "paragraph"; textKey: string }
	| { id: string; type: "code"; language?: string; code: string; captionKey?: string }
	| { id: string; type: "diagram"; diagramId: string; captionKey?: string }
	| {
			id: string;
			type: "table";
			headersKeys: string[];
			rows: Array<Array<{ textKey?: string; raw?: string }>>; // numbers/formulas stay raw, text uses textKey
			captionKey?: string;
	  }
	| { id: string; type: "highlight"; textKey: string };
```

### Example (`answers/structure/MCS211_KRUSKALS_MST.json`)

```json
{
  "schemaVersion": 2,
  "conceptId": "MCS211_KRUSKALS_MST",
  "common": {
    "exam": [
      { "id": "b1", "type": "heading", "textKey": "common.exam.b1" },
      { "id": "b2", "type": "paragraph", "textKey": "common.exam.b2" },
      { "id": "b3", "type": "paragraph", "textKey": "common.exam.b3" },
      { "id": "b4", "type": "heading", "textKey": "common.exam.b4" },
      {
        "id": "b5",
        "type": "code",
        "language": "pseudocode",
        "code": "Kruskal_MST(G = (V, E)):\n  MST = {}\n  Sort E in ascending order of weight\n  for (u, v) in E:\n    if Find(u) != Find(v): MST.add(u, v); Union(u, v)\n  return MST"
      }
    ]
  },
  "variants": {
    "MCA_MCS211_2026_JUN_SET1_Q1H": {
      "exam": [
        { "id": "v1", "type": "heading", "textKey": "var.2026_Q1H.v1" },
        { "id": "v2", "type": "paragraph", "textKey": "var.2026_Q1H.v2" },
        {
          "id": "v3",
          "type": "table",
          "headersKeys": ["var.2026_Q1H.th1", "var.2026_Q1H.th2", "var.2026_Q1H.th3", "var.2026_Q1H.th4"],
          "rows": [
            [{ "raw": "1" }, { "raw": "(B, D)" }, { "raw": "2" }, { "textKey": "var.2026_Q1H.r1_act" }],
            [{ "raw": "2" }, { "raw": "(A, D)" }, { "raw": "4" }, { "textKey": "var.2026_Q1H.r2_act" }]
          ],
          "captionKey": "var.2026_Q1H.tcap"
        },
        {
          "id": "v4",
          "type": "diagram",
          "diagramId": "ANS_DIAG_KRUSKAL_2026_Q1H_MST",
          "captionKey": "var.2026_Q1H.dcap"
        },
        { "id": "v5", "type": "highlight", "textKey": "var.2026_Q1H.v5" }
      ]
    }
  }
}
```

---

## 4. Language Text Files (`answers/hi/<CONCEPT_ID>.json` & `answers/en/<CONCEPT_ID>.json`)

### `answers/hi/MCS211_KRUSKALS_MST.json` (Stage 1: Hinglish Draft)

```json
{
  "schemaVersion": 2,
  "conceptId": "MCS211_KRUSKALS_MST",
  "lang": "hi",
  "style": "hinglish",
  "texts": {
    "common.exam.b1": "1. Kruskal's Algorithm kya hai?",
    "common.exam.b2": "Kruskal's algorithm ek Greedy algorithm hai jo graph $G = (V, E)$ ka Minimum Cost Spanning Tree (MST) nikalta hai.",
    "common.exam.b3": "Pehle saari edges ko weight ke ascending order me sort karte hain, phir cycle check karke MST me add karte hain.",
    "common.exam.b4": "2. Algorithm (Pseudocode)",
    "var.2026_Q1H.v1": "3. Given Graph ka Step-by-Step MST",
    "var.2026_Q1H.v2": "Yahan $|V| = 4$ vertices hain, isliye MST me 3 edges hongi.",
    "var.2026_Q1H.th1": "Step",
    "var.2026_Q1H.th2": "Edge",
    "var.2026_Q1H.th3": "Weight",
    "var.2026_Q1H.th4": "Action",
    "var.2026_Q1H.r1_act": "Include -> {B, D}",
    "var.2026_Q1H.r2_act": "Include -> {A, B, D}",
    "var.2026_Q1H.tcap": "Table: Edges selection ka kram",
    "var.2026_Q1H.dcap": "Figure: Final Minimum Spanning Tree",
    "var.2026_Q1H.v5": "Total Minimum Cost = 2 + 4 + 4 = 10"
  }
}
```

### `answers/en/MCS211_KRUSKALS_MST.json` (Stage 2: Translated English)

- ठीक यही `texts` keys रहेंगी, बस वैल्यू **IGNOU Exam-ready English** में होगी!

---

## 5. Runtime / Student API पर Merging कैसे होगी?

जब स्टूडेंट `Show Answer` क्लिक करेगा (`conceptId`, `questionCode`, `lang`, `mode`):
1. Backend `answers/structure/<CONCEPT_ID>.json` से लेआउट लेगा (`variants[questionCode][mode]` या `common[mode]`).
2. `answers/<lang>/<CONCEPT_ID>.json` से `texts` मैप लेगा।
3. `answers/diagrams.ans.json` से `diagramId` रिजॉल्व करेगा।
4. तीनों को जोड़कर स्टूडेंट के `HandwrittenSheet` को रेडी ब्लॉक्स भेज देगा — **बिना किसी legacy fallback के!**
