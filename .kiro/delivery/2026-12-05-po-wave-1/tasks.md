# Tasks: PO wave 1

Plan: `.kiro/delivery/2026-12-05-po-wave-1/plan.md`

Stop rule for every task: if Verify fails twice for the same reason, mark `[!]` with the error and stop; do not keep editing.
Common constraints: `.kiro/steering.md` (source ≤ 150 LOC, tests ≤ 200, ≤ 4 params, no `as any`, no row content in logs), no new dependencies,
`tests/parity.test.ts` unchanged and green, no change to `worker/` (Cloudflare) or `src/api/types.ts`, Node 22.23.1, do not commit.

## Group 1: Research
- [x] Verify APIs | `docs/tech.md`
  - **Context**: no new dependency. Flutter formula verified (`git show flutter-final:debt_matching/lib/data/services/export_builder.dart`
    `_writeSummary`: per customer `round(b_N * pct_N / 100)`, columns `final_bonus_1..3`, `final_total`). write-excel-file number cells already
    verified in docs/tech.md.
  - **Accept/Verify**: orchestrator, done.

## Group 2: Core, Excel and worker (one agent; shared files)
- [x] Rates, merges, issue list, quality score | `src/core/*`, `src/excel/*`, `src/worker/*`, tests
  - **Context**: plan #1 (parse + compute), #2 (issues export builder), #5 (score in the profile), #6 (merge application).
  - **Files**: new `src/core/rates.ts`, `src/core/merge.ts`, `src/core/issues.ts`; edit `src/excel/read.ts` (optional `bonus_rates` sheet),
    `src/excel/write.ts` (+ split modules for final columns, Merges sheet, issues workbook), `src/core/types.ts` (ImportData.rates, warnings),
    `src/core/profile.ts` (rates found, pairs without rate, quality score), `src/core/pipeline.ts` (final amounts in result, rate key per row),
    `src/worker/messages.ts` + `pipeline.worker.ts` (`calculate {merges}`, `remerge`→`parsed`, `export_issues`); `public/template.xlsx` gets the sheet.
  - **Accept**: every Test strategy bullet of the plan for rates, export, issues export and merges passes, including the real-file checks; without a
    `bonus_rates` sheet and without merges the result and the export are identical to today (existing tests unchanged).
  - **Verify**: `npx vitest run src/core src/excel src/worker tests && npx tsc --noEmit` (UI type errors from changed contracts are allowed only if
    listed in the report with file:line).
  - **Constraints**: do not edit `src/ui`; report every changed exported type and message.
- [x] Run list page and customer table (UI, independent of the core task) | `src/ui/runs/*`, `src/ui/customers/*`, `src/ui/RunSelector.tsx`
  - **Context**: plan #3 and #4 (final-amount column wired in Group 3).
  - **Accept**: run list page per plan #3 (sort, search, Mở / Xuất / Xóa, Xóa toàn bộ with confirm, created from the existing `RunInfo`);
    customer table per plan #4 (search, branch and seasonal filters, sortable columns, 50 per page, row click opens the debug view for that customer
    — expose a `onOpenCustomer(code)` prop; DebugPanel gets an optional `initialCustomer`); tests for each.
  - **Verify**: `npx vitest run src/ui && npx tsc --noEmit`.
  - **Constraints**: new components only plus the minimal wiring in `Dashboard.tsx` / `PreviewView.tsx` / `debug/DebugPanel.tsx`; do not edit
    `src/core`, `src/excel`, `src/worker`, `src/ui/overview/*`.

## Group 3: UI for rates, merges, issues export, overview score
- [x] Wire the new core features into the UI | `src/ui/**`
  - **Context**: plan #1 (display), #2 (button), #5 (Xem thêm + score), #6 (confirm dialog, banner).
  - **Accept**: merge confirmation dialog (pick canonical, cancel = no change, confirm → overview recomputed), banner in preview, rates in summary
    cards / customer table / debug, issues export button and download, overview "Xem thêm" (10 first) and score, column guide and template mention
    `bonus_rates`; tests for each; full suite green.
  - **Verify**: `npx vitest run && npx tsc --noEmit && npm run build`.
  - **Constraints**: no change to `worker/` or `src/api`.

## Fix Group 3a: rates reach export and saved runs; overview rate tables
- [x] Carry rates through result, meta and export; list rates and uncovered pairs in the overview | `src/core/pipeline.ts`, `src/core/profile.ts`, `src/ui/**`
  - **Context**: Group 3 left rates out of the export: they exist only in the worker's parsed data, so the main export has no
    `final_bonus_*`/`rate_*` columns and a reopened run loses them. The overview shows only counts, while plan #1 asks for the rates table and
    the (code, method) pairs without a rate.
  - **Accept**: `PipelineResult` gains optional `rates?: BonusRate[]` (set only when rates exist); it is stored in the run's `meta` and restored by
    `reconstructResult`, so final amounts and rates survive reopening; `startExport` passes them so the export has Summary `final_bonus_1..3`,
    `final_total`, `rate_key` and Result `rate_1..3`; `DataProfile` gains optional `rates` (the table) and `pairsWithoutRate`
    (`{seasonalCode, salesMethod, rows}[]`, capped like other profile lists), shown in the overview; tests cover reopen-then-export with rates and
    the overview lists; without rates nothing changes (parity green).
  - **Verify**: `npx vitest run && npx tsc --noEmit && npm run build`.
  - **Constraints**: no change to `worker/` (Cloudflare), `src/api/types.ts` RunSummary, or `tests/parity.test.ts`; meta stays under its chunk cap.

## Group 4: Browser E2E
- [x] Extend scripts/e2e for rates, merge, run list | `scripts/e2e/*`
  - **Accept**: E2E builds a copy of `data/input.xlsx` with a `bonus_rates` sheet (`*,*` row with 1/0.5/0.2 %), uploads it, confirms one merge,
    checks the final totals equal an independent computation, exports, checks the export columns, opens the run list page; passes against
    `wrangler dev`.
  - **Verify**: `node scripts/e2e/run.mjs` (orchestrator runs it with a local server).

## Fix Group 1: Address review cycle 1
- [x] Fix every Warning in `review.md` Cycle 1, plus the cheap Suggestions | see `review.md`
  - **Context**: review cycle 1 FAIL (7 warnings). Decision on comma decimals is in `decisions.md`.
  - **Accept**: each Warning resolved with a test that fails before the fix; Suggestions done: one shared "row without rate" filter for issues
    and overview, merge dialog passes the full group, rate key separator cannot collide (display stays `code,method`), no null final fields
    without rates, export reuses `computeCustomerFinals`, debug column shows percentages and is hidden without rates, quality-score helper,
    label "Mã vụ việc", delete unused `src/ui/RunSelector.tsx`, try/catch in `remerge`. Others may be skipped with a reason in the report.
  - **Verify**: `npx vitest run && npx tsc --noEmit && npm run build`.
  - **Constraints**: no change to `worker/`, `src/api/types.ts`, `tests/parity.test.ts`; steering limits; stop rule.

## Fix Group 2: Address review cycle 2
- [x] Test W2 and do the cycle 2 suggestions | see `review.md` Cycle 2
  - **Accept**: W2 resolved with a unit test that fails if `export_issues` ignores confirmed merges; `mkRateKey` collision fixed (internal key
    cannot collide; display and saved runs still readable — old saved rateKey values "code,method" must still render); Flutter-equality test
    asserts non-empty summary and some non-zero final; `computeQualityScore` helper; formatting slip fixed.
  - **Verify**: `npx vitest run && npx tsc --noEmit && npm run build`.
  - **Constraints**: no change to `worker/`, `src/api/types.ts`, `tests/parity.test.ts`; steering limits; stop rule.

## Group 5: Review gate
- [x] Code review | `.kiro/delivery/2026-12-05-po-wave-1/review.md`
  - **Verify**: `bash ~/.kiro/tools/check-review-verdict.sh .kiro/delivery/2026-12-05-po-wave-1/review.md`
  - **Constraints**: three cycles max; never wrap in `/goal`.

## Group 6: Security review gate
- [x] Security review | `.kiro/delivery/2026-12-05-po-wave-1/security-review.md`
  - **Verify**: `bash ~/.kiro/tools/check-review-verdict.sh .kiro/delivery/2026-12-05-po-wave-1/security-review.md`
  - **Constraints**: after Group 5 PASS; three cycles max.

## Fix Group 3: Address security review cycle 1
- [x] Fix both security Warnings and the listed Suggestions | see `security-review.md` Cycle 1
  - **Accept**: bonus_rates cap lowered to 500 rows (warning when exceeded, extra rows ignored) and rate lookup O(1) per row via a
    pre-normalised Map preserving precedence and results (all existing rates/parity tests green); `ratesWarnings` capped (first 20 + "…còn N")
    with clipped values, rates table capped with "Xem thêm"; `parseRates(unknown)`/`parseMerges(unknown)` validate meta from D1 with import
    bounds (arrays, strings ≤1000 chars, finite 0..100, allowed fields, count caps) and drop invalid entries; an error boundary around the
    dashboard content shows a Vietnamese message; Suggestions: strict decimal rate pattern (blank invalid, comma per decisions.md), only
    "sheet not found" means no rates, merges and rate_key length capped, filter dropdown values capped, E2E output dir private (mktemp or 0700),
    note beside the escape logic about write-excel-file String cells. Each Warning has a test that fails before the fix.
  - **Verify**: `npx vitest run && npx tsc --noEmit && npm run build`.
  - **Constraints**: no change to `worker/`, `src/api/types.ts`, `tests/parity.test.ts`; steering limits; stop rule.

## Group 7: Documentation
- [x] Update documentation | `README.md`, `docs/`
  - **Accept**: README, RUN_GUIDE (bonus_rates sheet format with an example, merge flow, issues export, run list, customer table),
    LOGIC_CALCULATE (rates precedence and rounding, merges), TESTING; no unbuilt feature documented.
  - **Verify**: `grep -rn 'TODO\|FIXME' README.md docs/ || true`.
