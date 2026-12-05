# Security Review: Template data sheet

## Cycle 1 — 2026-12-06
Reviewing: public/template.xlsx, data/template.xlsx, tests/template.test.ts, docs/RUN_GUIDE.md. Reviewer: security-reviewer (read-only;
recorded by the orchestrator). Static asset, public, served from `./dist` with the `/*` headers in `public/_headers` (nosniff, CSP, HSTS).

### Critical
- None.

### Warning
- None.

### Suggestion
- [public/template.xlsx] Confirm no macros, external links, hidden sheets or formulas in the zip. — orchestrator checked: no vba/externalLinks/
  embeddings/activeX parts, `<definedNames />` empty, no hidden sheet, 0 `<f>` elements.
- [docProps/core.xml] creator is "openpyxl" (no personal name). Acceptable.
- [Data rows] Sample data is synthetic (KH01, "Công ty mẫu A"); DONGXUAN2023/A03 are generic codes from the original template.
- [tests/template.test.ts] Optional: assert no formula/macro/link parts in the template.

### Verdict: PASS
