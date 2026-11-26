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

## 3. UML Class Diagram (4-Pillar + Orchestrator + Question Bank)

```mermaid
classDiagram
    class ResourceLoader {
        <<Unified Storage Engine>>
        -StorageAdapter localAdapter
        -GitHubPdfAdapter githubAdapter
        +loadStudyMaterial(subjectId, lang) MultiLangResource
        +loadPaperPdfStream(paperId) PdfStream
        +loadQuestionBundle(subjectId) QuestionBundle
    }

    class MultiLangResource {
        +String id
        +String title
        +Map~String, ResourceVariant~ variants
        +getVariant(preferredLang) ResourceVariant
        +listLanguages() String[]
    }

    class QuestionBankEngine {
        <<Redesigned Q-Bank>>
        +getCanonicalQuestions(subjectId, filters) CanonicalQuestion[]
        +getByTag(tagSlug) CanonicalQuestion[]
        +getRepeatedQuestions(minCount) CanonicalQuestion[]
        +buildSyncManifest(lastVersion) SyncManifest
    }

    class UserContextManager {
        <<User & Learning State>>
        +String userId
        +UserRole role
        +String selectedProgramId
        +String preferredLang
        +getProgressMap(subjectId) Map
        +updateProgress(questionId, state) void
    }

    class AdminControlPlane {
        <<Policies & Feature Flags>>
        +isProgramVisible(programId) bool
        +isSubjectPublished(subjectId) bool
        +getFeatureFlags() FeatureFlags
        +getEnabledLanguages() String[]
    }

    class StudyWorkspaceOrchestrator {
        <<Middle Connecting System>>
        -ResourceLoader resources
        -QuestionBankEngine qbank
        -UserContextManager users
        -AdminControlPlane admin
        +getStudentDashboard(userId) DashboardViewModel
        +getSubjectWorkspace(userId, subjectId) SubjectViewModel
        +getQuestionBankView(userId, subjectId, filters) QBankViewModel
    }

    StudyWorkspaceOrchestrator --> ResourceLoader : loads materials & PDFs
    StudyWorkspaceOrchestrator --> QuestionBankEngine : loads canonical Q&A
    StudyWorkspaceOrchestrator --> UserContextManager : links user state & progress
    StudyWorkspaceOrchestrator --> AdminControlPlane : enforces visibility & flags
    ResourceLoader --> MultiLangResource : returns
```

---

## 4. Database ER Diagram (V2 — Canonical Question Bank सहित)

```mermaid
erDiagram
    PROGRAM ||--o{ SEMESTER : contains
    PROGRAM ||--o{ SUBJECT : offers
    USER ||--o{ SESSION : has
    USER ||--o{ PROGRESS : tracks
    USER ||--o{ AUDIT_LOG : creates

    SUBJECT ||--o{ STUDY_MATERIAL : has
    STUDY_MATERIAL ||--o{ MATERIAL_VARIANT : "has_lang (en, hi...)"
    SUBJECT ||--o{ PAPER : has
    SUBJECT ||--o{ LECTURE : has

    SUBJECT ||--o{ QUESTION : contains
    QUESTION ||--o{ QUESTION_APPEARANCE : "appeared_in (no duplicates)"
    QUESTION ||--o{ ANSWER : "has_lang_mode"
    QUESTION ||--o{ QUESTION_TAG : tagged_with
    TAG ||--o{ QUESTION_TAG : categorizes
    QUESTION ||--o{ PROGRESS : tracked_in
```

---

## 5. Data Flow Diagrams (DFD)

### DFD Level 1 — Web & API Request Flow (Orchestrator के साथ)

```mermaid
flowchart LR
    Student["Student (Web / Android)"]
    Editor["Editor (Web Only)"]
    Admin["Admin (Web Only)"]

    subgraph Frontend["apps/web (3 Surfaces + Shared Core)"]
        S_UI["Student Surface (Minified)"]
        E_UI["Editor Surface (Minified)"]
        A_UI["Admin Surface (Minified)"]
    end

    subgraph Backend["apps/api (4-Pillar + Orchestrator)"]
        AuthMW["Auth & RBAC Middleware"]
        Orch["StudyWorkspaceOrchestrator"]
        Loader["ResourceLoader"]
        QEngine["QuestionBankEngine"]
        AdminMod["Admin Domain Services"]
    end

    subgraph Data["Data & External Storage"]
        DB[("SQLite / Drizzle DB")]
        GitHub["GitHub Repo (PDFs & Content)"]
        LocalFS[("Local Cache / Uploads")]
    end

    Student --> S_UI
    Editor --> E_UI
    Admin --> A_UI

    S_UI -->|"Typed ApiClient (JSON)"| AuthMW
    E_UI -->|"Typed ApiClient (JSON)"| AuthMW
    A_UI -->|"Typed ApiClient (JSON)"| AuthMW

    AuthMW --> Orch
    AuthMW --> AdminMod

    Orch --> Loader
    Orch --> QEngine
    Orch <-->|"User Context & Progress"| DB
    QEngine <-->|"Canonical Questions & Tags"| DB
    Loader <-->|"Metadata"| DB
    Loader <-->|"Stream PDFs"| GitHub
    Loader <-->|"Preview Cache"| LocalFS
    AdminMod <-->|"Users, Policies, Backup"| DB
```

### DFD Level 1B — Android Hybrid Offline Sync & GitHub PDF Flow

```mermaid
flowchart TD
    App["Android App (apps/mobile/www - Minified Student UI)"]
    LocalStore[("On-Device Storage (Catalog + Q-Bank Cache)")]
    API["Backend API (/api/sync/manifest & /api/pdf-proxy)"]
    GitHub["GitHub Repository (PDF Files)"]

    App -->|"1. First Launch / Version Check"| API
    API -->|"2. Delta JSON (Changed Subjects & Q-Bank only)"| LocalStore
    App <-->|"3. Instant Offline Read (Subjects, Q&A, Tags)"| LocalStore
    App -->|"4. User Opens PDF"| API
    API -->|"5. Fetch / Stream PDF"| GitHub
    API -->|"6. Stream PDF Bytes"| App
```
