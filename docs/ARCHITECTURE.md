# GyanPath V2 — System Architecture, Diagrams & SRP/DRY Rules

> यह डॉक्यूमेंट V2 का **असली ब्लूप्रिंट** है। कोडिंग के हर फेज़ में कोई भी फाइल लिखने से पहले इस डॉक्यूमेंट के **Diagrams** और **SRP/DRY नियमों** का पालन करना अनिवार्य है।

---

## 1. Strict SRP (Single Responsibility Principle) नियम

| लेयर | एक फाइल / क्लास की ज़िम्मेदारी (Allowed) | सख्त मना है (Forbidden — v1 की गलतियाँ) |
| :--- | :--- | :--- |
| **Backend Controller** | केवल HTTP Request लेना, Zod से validate करना, Service/Orchestrator को कॉल करना और JSON भेजना। | Controller में DB queries, `fs`/`zlib`/`execFile`, या default config objects लिखना। |
| **Backend Service / Core** | एक ही डोमेन का बिज़नेस लॉजिक (जैसे `AuthService`, `ResourceLoader`)। | एक ही फाइल में 2+ डोमेन मिलाना (जैसे `admin.controller.ts` में Users + Backup + PDFs + Settings)। |
| **Backend Repository** | केवल Drizzle ORM से DB read/write करना। | Repository में HTTP status codes या business rules लिखना। |
| **`app.ts`** | केवल Express app बनाना, global middlewares लगाना और module routers माउंट करना (~80 lines max)। | `app.ts` में inline route handlers, HTML regex, या QR generation लिखना। |
| **Frontend Page** | केवल Layout और Feature Components को जोड़ना। | Page फाइल में raw `fetch()`, complex data transformation, या 500+ lines का JSX। |
| **Frontend Component** | केवल एक UI हिस्सा रेंडर करना (props लेना, events देना)। | Component के अंदर direct API calls या global CSS overrides (`!important`)। |
| **CSS (`@layer` + `tokens.css`)** | `@layer reset, tokens, base, components, layouts;` क्रम में Modern Native CSS, `&` nesting, Fluid (`clamp`/`auto-fit`) लेआउट, और पूरे ऐप में **केवल एक `768px` breakpoint**। | `!important` का उपयोग, अलग-अलग फाइलों में बिखरे `@media` breakpoints, या एक ग्लोबल `admin.css` में सभी पेजों की CSS डालना। |

---

## 2. Strict DRY (Don't Repeat Yourself) नियम

1. **Single API Client (`packages/shared/src/api/client.ts`):** पूरे Frontend (Student, Editor, Admin) में कोई भी `fetch()` सीधे कॉल नहीं करेगा — हर रिक्वेस्ट इसी एक client से जाएगी (auto token refresh + error handling)।
2. **Single Validation & Types (`packages/shared/src/schemas/`):** Zod schemas एक बार `packages/shared` में लिखे जाएंगे — Backend उन्हीं से request validate करेगा और Frontend उन्हीं से form types व validation चलाएगा।
3. **Single Multi-Language Model (`MultiLangResource`):** `englishPath` / `hindiPath` को हर जगह अलग-अलग `if/else` में लिखने के बजाय एक ही `variants: Record<LangCode, ResourceVariant>` स्ट्रक्चर चलेगा।
4. **Canonical Question Bank (No Duplicate Questions):** हर साल रिपीट होने वाले प्रश्नों को अलग-अलग कॉपी नहीं किया जाएगा। एक प्रश्न एक ही बार स्टोर होगा और `QuestionAppearance` (Session/Year) से जुड़ेगा।
5. **Single Theme & UI Primitives (`packages/shared/src/ui/`):** `Button`, `Modal`, `Toast`, `DataTable`, `ThemeSwitcher`, `formatDate` एक ही जगह बनेंगे और तीनों Surfaces (Student, Editor, Admin) में रीयूज़ होंगे।

---

## 3. UML Class Diagram (Actual Codebase — 4-Pillar + Orchestrator + Question Bank)

```mermaid
classDiagram
    class StudyWorkspaceOrchestrator {
        <<apps/api/src/core/workspace-orchestrator.ts>>
        +getDashboardView(userId) DashboardViewModel
        +getSubjectWorkspace(subjectId, userId) SubjectViewModel
    }

    class ResourceLoader {
        <<apps/api/src/core/resource-loader.ts>>
        +loadStudyMaterialsBySubject(subjectId, onlyPublished) MultiLangResourceWrapper[]
        +loadPapersBySubject(subjectId, onlyPublished) PaperViewModel[]
    }

    class MultiLangResourceWrapper {
        +String id
        +String title
        +String groupName
        +Partial~Record~ variants
        +getVariant(preferredLang) ResourceVariant
        +listLanguages() LanguageCode[]
    }

    class QuestionBankEngine {
        <<apps/api/src/modules/questions/questions.service.ts>>
        +getSubjectQuestions(filters, userId, role) CanonicalQuestion[]
        +getQuestionById(questionId) CanonicalQuestion
    }

    class UserContextManager {
        <<apps/api/src/core/user-context.manager.ts>>
        +getContext(userId) UserContext
        +getProgressMap(userId) Map
    }

    class AdminControlPlane {
        <<apps/api/src/core/admin-control-plane.ts>>
        +getFeatureFlags() FeatureFlags
        +canViewDrafts(role) boolean
    }

    class AdminSystemService {
        <<apps/api/src/modules/admin/system/system.service.ts>>
        +getOverview() OverviewCounts
        +getPageTraffic() TrafficSummary
        +listAuditLogs(limit) AuditLog[]
        +exportJsonBackup(actorId) JsonBackup
        +getAcademicSummaryReport(actorId) AcademicReport
    }

    StudyWorkspaceOrchestrator --> ResourceLoader : loads materials & papers
    StudyWorkspaceOrchestrator --> UserContextManager : resolves user context
    StudyWorkspaceOrchestrator --> AdminControlPlane : checks draft visibility & flags
    QuestionBankEngine --> UserContextManager : attaches question progress
    QuestionBankEngine --> AdminControlPlane : checks draft visibility
    ResourceLoader --> MultiLangResourceWrapper : returns
```

---

## 4. Database ER Diagram (Actual SQLite Schema — 24 Tables)

```mermaid
erDiagram
    PROGRAM ||--o{ SEMESTER : contains
    PROGRAM ||--o{ SUBJECT : offers
    PROGRAM ||--o{ USER : "selectedProgramId"
    USER ||--o{ SESSION : has
    USER ||--o{ PROGRESS : tracks
    USER ||--o{ CONCEPT_PROGRESS : tracks
    USER ||--o{ LECTURE_RATING : rates
    USER ||--o{ AUDIT_LOG : creates
    USER ||--o{ ANALYTICS_VISIT : logs
    USER ||--o{ FEEDBACK : submits

    SUBJECT ||--o{ STUDY_MATERIAL : has
    STUDY_MATERIAL ||--o{ MATERIAL_VARIANT : "has_lang (en, hi...)"
    SUBJECT ||--o{ PAPER : has
    PAPER ||--o{ PAPER_VARIANT : "has_lang (en, hi...)"
    SUBJECT ||--o{ LECTURE : has
    LECTURE ||--o{ LECTURE_RATING : receives
    SUBJECT ||--o{ CONCEPT_PROGRESS : "subjectCode FK"

    SUBJECT ||--o{ QUESTION : contains
    QUESTION ||--o{ QUESTION_APPEARANCE : "appeared_in (no duplicates)"
    QUESTION ||--o{ ANSWER : "has_lang_mode"
    QUESTION ||--o{ QUESTION_TAG : tagged_with
    TAG ||--o{ QUESTION_TAG : categorizes
    QUESTION ||--o{ PROGRESS : tracked_in
```

---

## 5. Data Flow Diagrams (DFD)

### DFD Level 1 — Web & API Request Flow (Actual Implementation)

```mermaid
flowchart LR
    Student["Student (Web / Android)"]
    Editor["Editor (Web Only)"]
    Admin["Admin (Web Only)"]

    subgraph Frontend["apps/web (3 Surfaces + Shared Packages)"]
        S_UI["Student Surface + HandwrittenSheet + Rough.js + Chart.js"]
        E_UI["Editor Surface"]
        A_UI["Admin Surface"]
    end

    subgraph Backend["apps/api (Express 5 + Drizzle ORM)"]
        AuthMW["Auth & RBAC Middleware"]
        Orch["StudyWorkspaceOrchestrator"]
        Loader["ResourceLoader"]
        QEngine["QuestionBankEngine & QBank JSON"]
        PdfProxy["PDF Stream Proxy (/api/pdf/stream)"]
        AdminMod["Admin & System Services"]
    end

    subgraph Data["Data & External Storage"]
        DB[("SQLite via @libsql/client")]
        GitHub["GitHub Repo (PDFs)"]
        QJson[("apps/api/content/qbank JSON")]
    end

    Student --> S_UI
    Editor --> E_UI
    Admin --> A_UI

    S_UI -->|"Typed ApiClient (JSON)"| AuthMW
    E_UI -->|"Typed ApiClient (JSON)"| AuthMW
    A_UI -->|"Typed ApiClient (JSON)"| AuthMW

    AuthMW --> Orch
    AuthMW --> QEngine
    AuthMW --> PdfProxy
    AuthMW --> AdminMod

    Orch --> Loader
    Orch <-->|"User Context & Catalog"| DB
    Loader <-->|"Materials & Papers"| DB
    QEngine <-->|"Canonical Q&A"| DB
    QEngine <-->|"Syllabus Q-Bank"| QJson
    PdfProxy <-->|"Allowlisted Stream"| GitHub
    AdminMod <-->|"Users, Flags, Analytics, Reports"| DB
```

### DFD Level 1B — Android & Web Offline Cache Flow (Actual Implementation)

```mermaid
flowchart TD
    App["Web / Android App (apps/mobile/www)"]
    LocalStore[("LocalStorage (gyanpath_v2_offline_bundle + Q-Bank + Progress)")]
    PdfCache[("Browser Cache API (gp-pdf-cache-v1)")]
    API["Backend API (/api/sync/manifest, /api/sync/bundle, /api/pdf/stream)"]
    GitHub["GitHub Repository (PDF Files)"]

    App -->|"1. Version Check"| API
    API -->|"2. Sync Offline Bundle (Programs, Subjects, Lectures, Q-Bank)"| LocalStore
    App <-->|"3. Post-Sync Offline Read & Progress"| LocalStore
    App -->|"4. First Online PDF Open"| API
    API -->|"5. Stream PDF Bytes"| GitHub
    API -->|"6. Cache PDF for Offline Read"| PdfCache
    App <-->|"7. Offline PDF Fallback"| PdfCache
```
