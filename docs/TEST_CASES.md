# GyanPath V2 — Test Case Matrix & Execution Report (MCSP-232)

This document records the automated **Integration, System, and Static Type-Checking** test cases executed against the GyanPath V2 full-stack workspace (`@gyanpath/shared`, `@gyanpath/api`, `@gyanpath/web`).

---

## 1. Automated Test Execution Summary

| Check | Command | Scope | Result |
| :--- | :--- | :--- | :--- |
| **TypeScript Typecheck** | `npm.cmd run typecheck` | `@gyanpath/shared`, `@gyanpath/api`, `@gyanpath/web` | **PASS** (0 errors) |
| **Production Builds** | `npm.cmd run build:shared`, `build:api`, `build:web` | Shared types/UI, Express API, Vite React bundle | **PASS** (0 errors) |
| **API Test Suite** | `npm.cmd test` (`tsx --test --test-concurrency=1 tests/*.test.ts`) | 4 suites, 15 test cases (Supertest + SQLite) | **PASS** (15/15 passed, 0 failed) |

---

## 2. Detailed Test Cases (15 Automated Integration & System Tests)

### Suite 1: `phase1-core.test.ts` — Health, Auth & 4-Pillar Orchestrator
| TC ID | Test Case Description | Type | Expected Outcome | Status |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | `GET /api/health` returns service health & version | System | HTTP `200`, `status: "ok"`, `version: "2.0.0"` | **PASS** |
| TC-02 | User registration, login, `GET /api/auth/me`, and logout | Integration | HTTP `200`, JWT + cookie issued, `/me` returns profile, logout clears session | **PASS** |
| TC-03 | `StudyWorkspaceOrchestrator` loads student dashboard and multi-language subject workspace | Integration | HTTP `200`, aggregated program, subjects, and multi-lang variants | **PASS** |

### Suite 2: `phase2-modules.test.ts` — Catalog, Canonical Q-Bank, Sync, PDF & Progress
| TC ID | Test Case Description | Type | Expected Outcome | Status |
| :--- | :--- | :--- | :--- | :--- |
| TC-04 | Canonical Q-Bank groups repeated questions with `repeatCount` and `appearedIn` | Integration | HTTP `200`, no duplicate question rows, accurate `repeatCount` | **PASS** |
| TC-05 | Android offline sync manifest and delta bundle (`/api/sync/manifest`, `/api/sync/bundle`) | System | HTTP `200`, valid versioned manifest & offline JSON bundle | **PASS** |
| TC-06 | PDF Proxy security blocks disallowed external origins on `/api/pdf/stream` | Security / System | HTTP `400`/`403` error for non-allowlisted URLs | **PASS** |
| TC-07 | Saves student progress, analytics visit, and user feedback | Integration | HTTP `200`, persisted in SQLite (`Progress`, `AnalyticsVisit`, `Feedback`) | **PASS** |

### Suite 3: `phase3-admin.test.ts` — Split Admin & Editor RBAC, Academic CRUD, Settings & System Reports
| TC ID | Test Case Description | Type | Expected Outcome | Status |
| :--- | :--- | :--- | :--- | :--- |
| TC-08 | Enforces Role-Based Access Control (RBAC) across `USER`, `EDITOR`, and `ADMIN` | Security | `USER` denied (`403`) on editor/admin routes; `EDITOR` denied on admin system routes | **PASS** |
| TC-09 | `EDITOR` creates Program, Subject, and Canonical Question with repeat session tracking | Integration | HTTP `200`, `repeatCount: 2` persisted across `Question` & `QuestionAppearance` | **PASS** |
| TC-10 | `ADMIN` updates user role, saves feature flags, exports JSON backup, and views audit logs | Integration | HTTP `200`, role updated, flags saved, backup exported, audit logs recorded | **PASS** |
| TC-11 | `GET /api/admin/system/report` generates Academic Summary Report for `ADMIN` and denies `EDITOR` | Security / System | `EDITOR` receives `403`; `ADMIN` receives `200` with `overview`, `subjectCoverage`, `repeatedQuestions` | **PASS** |

### Suite 4: `phase4-qbank.test.ts` — Q-Bank Dataset, ConceptProgress & Editor Similarity
| TC ID | Test Case Description | Type | Expected Outcome | Status |
| :--- | :--- | :--- | :--- | :--- |
| TC-12 | Serves full `MCS-211` Q-Bank dataset from single-source JSON | Integration | HTTP `200`, complete blocks, units, concepts, and papers | **PASS** |
| TC-13 | Serves full exam-length structured answer sections for `Q1(b)` and `Q1(h)` | Integration | HTTP `200`, `sections.length >= 4` | **PASS** |
| TC-14 | Persists and restores student `ConceptProgress` in SQLite (`PUT`, `GET`, `POST /restore`) | Integration | HTTP `200`, `revised` & `bookmarked` flags saved and restored | **PASS** |
| TC-15 | Checks Q-Bank similarity engine and syncs `MCS-211` into SQLite | Integration | HTTP `200`, top similarity match `MCS211_RECURRENCE_TREE` | **PASS** |
