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
- [ ] Rates, merges, issue list, quality score | `src/core/*`, `src/excel/*`, `src/worker/*`, tests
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
- [ ] Run list page and customer table (UI, independent of the core task) | `src/ui/runs/*`, `src/ui/customers/*`, `src/ui/RunSelector.tsx`
  - **Context**: plan #3 and #4 (final-amount column wired in Group 3).
  - **Accept**: run list page per plan #3 (sort, search, Mở / Xuất / Xóa, Xóa toàn bộ with confirm, created from the existing `RunInfo`);
    customer table per plan #4 (search, branch and seasonal filters, sortable columns, 50 per page, row click opens the debug view for that customer
    — expose a `onOpenCustomer(code)` prop; DebugPanel gets an optional `initialCustomer`); tests for each.
  - **Verify**: `npx vitest run src/ui && npx tsc --noEmit`.
  - **Constraints**: new components only plus the minimal wiring in `Dashboard.tsx` / `PreviewView.tsx` / `debug/DebugPanel.tsx`; do not edit
    `src/core`, `src/excel`, `src/worker`, `src/ui/overview/*`.

## Group 3: UI for rates, merges, issues export, overview score
- [ ] Wire the new core features into the UI | `src/ui/**`
  - **Context**: plan #1 (display), #2 (button), #5 (Xem thêm + score), #6 (confirm dialog, banner).
  - **Accept**: merge confirmation dialog (pick canonical, cancel = no change, confirm → overview recomputed), banner in preview, rates in summary
    cards / customer table / debug, issues export button and download, overview "Xem thêm" (10 first) and score, column guide and template mention
    `bonus_rates`; tests for each; full suite green.
  - **Verify**: `npx vitest run && npx tsc --noEmit && npm run build`.
  - **Constraints**: no change to `worker/` or `src/api`.

## Group 4: Browser E2E
- [ ] Extend scripts/e2e for rates, merge, run list | `scripts/e2e/*`
  - **Accept**: E2E builds a copy of `data/input.xlsx` with a `bonus_rates` sheet (`*,*` row with 1/0.5/0.2 %), uploads it, confirms one merge,
    checks the final totals equal an independent computation, exports, checks the export columns, opens the run list page; passes against
    `wrangler dev`.
  - **Verify**: `node scripts/e2e/run.mjs` (orchestrator runs it with a local server).

## Group 5: Review gate
- [ ] Code review | `.kiro/delivery/2026-12-05-po-wave-1/review.md`
  - **Verify**: `bash ~/.kiro/tools/check-review-verdict.sh .kiro/delivery/2026-12-05-po-wave-1/review.md`
  - **Constraints**: three cycles max; never wrap in `/goal`.

## Group 6: Security review gate
- [ ] Security review | `.kiro/delivery/2026-12-05-po-wave-1/security-review.md`
  - **Verify**: `bash ~/.kiro/tools/check-review-verdict.sh .kiro/delivery/2026-12-05-po-wave-1/security-review.md`
  - **Constraints**: after Group 5 PASS; three cycles max.

## Group 7: Documentation
- [ ] Update documentation | `README.md`, `docs/`
  - **Accept**: README, RUN_GUIDE (bonus_rates sheet format with an example, merge flow, issues export, run list, customer table),
    LOGIC_CALCULATE (rates precedence and rounding, merges), TESTING; no unbuilt feature documented.
  - **Verify**: `grep -rn 'TODO\|FIXME' README.md docs/ || true`.
