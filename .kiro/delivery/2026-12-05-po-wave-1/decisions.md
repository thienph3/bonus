# Decisions: PO wave 1

## 2026-12-05 — Scope and owner decisions
**Context**: PO proposal listed #1-#5 ("Now") and #6 (merge look-alikes, changes numbers).
**Decision**: do #1-#6. #6 only after the user confirms in the UI. #1 rates come from a new optional `bonus_rates` sheet (owner: "add more sheet
for %"), with wildcard rows so one `*,*` row reproduces the Flutter app's global % per tier.
**Rationale**: closes the biggest gap with the Flutter app (% → final amounts) and turns the overview into a data-fix tool, without server changes.

## 2026-12-05 — Comma decimal in bonus_rates text cells
**Context**: Review cycle 1: `parseFloat` silently turned "1,5" into 1 and "2abc" into 2.
**Decision**: Text rates are parsed strictly. One comma and no dot is read as a decimal comma ("1,5" → 1.5); anything else that is not a full
finite number is an invalid row (warning, ignored).
**Rationale**: Vietnamese users type decimal commas; silent partial parses give wrong money amounts.
