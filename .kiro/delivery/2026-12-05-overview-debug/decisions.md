# Decisions: PO fixes, data overview, customer debug view

## 2026-12-05 — Scope from the PO review
**Context**: PO review of web v1 (2026-12-04): "Now" items are UI/doc fixes; logic bugs B1-B4 and % input need owner decisions.
**Decision**: this plan does the "Now" items that change no number (labels, remove the always-true reconciliation tick, TK 131 notice, unsaved
warning, SaveRunDialog errors, docs), plus the owner's two requests (data overview before calculating, per-customer debug after). B1-B4 logic,
% input and the other backlog items are out of scope.
**Rationale**: owner asked to "fix that" and add the two features; changing results needs the policy team's confirmation first.

## 2026-12-05 — Plan complete
Code review PASS at cycle 3, security review PASS at cycle 3 (W1-W3 bounded trace and lists). 397 tests pass; parity files unchanged. Open suggestions are
logged in review.md and security-review.md. Logic bugs B1-B4 and the % input remain owner decisions.
