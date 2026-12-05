# Tasks: PO fixes, data overview, customer debug view

Plan: `.kiro/delivery/2026-12-05-overview-debug/plan.md`

Stop rule for every task: if Verify fails twice for the same reason, mark `[!]` with the error and stop; do not keep editing.
Common constraints: no change to calculated numbers (`tests/parity.test.ts` unchanged and green), `.kiro/steering.md` rules (source ≤ 150 LOC,
tests ≤ 200, ≤ 4 params, no row content in logs, no `as any`), no new dependencies, Node 22.23.1, do not commit.

## Group 1: Research
- [x] Verify APIs | `docs/tech.md`
  - **Context**: no new dependency; MUI components used (Table, Autocomplete, Tabs, Pagination, Dialog) are in @mui/material 9.6.0 already
    installed; `beforeunload` is a standard browser event. Nothing new to record in `docs/tech.md`.
  - **Accept/Verify**: `grep -n '"@mui/material": "9.6.0"' package.json` (orchestrator, done).

## Group 2: Core modules and PO fixes (parallel, disjoint files)
- [x] Data profile and customer trace (pure core) | `src/core/profile.ts`, `src/core/trace.ts`, `src/core/pipeline.ts` (add `sortedIdx`), tests
  - **Context**: plan "Data overview" and "Per-customer debug view".
  - **Files**: create `src/core/profile.ts`, `src/core/trace.ts` (split into more files if > 150 LOC), `src/core/profile.test.ts`, `src/core/trace.test.ts`;
    edit `src/core/pipeline.ts` only to add `sortedIdx: number | null` to `PipelineRow`.
  - **Accept**: every test listed under `profile.test.ts` and `trace.test.ts` in the plan's Test strategy passes, including the two real-file
    checks on `data/input.xlsx` (level coverage = validation's no-level rows; trace reproduces every row's bonus_1/2/3 and the customer's
    matching details in order for every customer).
  - **Verify**: `npx vitest run src/core tests/parity.test.ts && npx tsc --noEmit`.
  - **Constraints**: do not change any existing value or order in the pipeline; do not edit `src/ui`, `src/worker`, `worker/`.
- [x] PO "Now" fixes | `src/ui/{SummaryCards,PreviewView,InitialView,ColumnGuideDialog,SaveRunDialog,StorageBanner,Dashboard}.tsx`, `README.md`, `docs/RUN_GUIDE.md`, UI tests
  - **Context**: plan Decision §1.
  - **Accept**: every bullet of plan §1 implemented; tests for the new labels, no "Đối soát ✓", TK 131 notice, unsaved-result confirm (other
    file, Ctrl/Cmd+O, logout) and `beforeunload` only when unsaved, SaveRunDialog inline errors and default period from data, customer name in
    the top table; `RUN_GUIDE.md` and README wording as in the plan.
  - **Verify**: `npx vitest run src/ui && npx tsc --noEmit`.
  - **Constraints**: do not edit `src/core`, `src/worker`, `src/ui/hooks/useWorker.ts` (Group 3 changes it), `worker/`.

## Group 3: Worker protocol and new UI
- [x] Two-step worker protocol, overview screen, debug panel | `src/worker/*`, `src/ui/**`
  - **Context**: plan "Design" (messages) and the UI parts of §2 and §3.
  - **Files**: `src/worker/messages.ts`, `src/worker/pipeline.worker.ts`, `src/ui/hooks/useWorker.ts`, `src/ui/Dashboard.tsx`, `src/ui/DashboardContent.tsx`,
    `src/ui/types.ts`, new `src/ui/overview/*`, new `src/ui/debug/*`, tests.
  - **Accept**: parse → overview state → "Tính toán" → preview; calculate without parse → error `no_data`; overview shows every block of plan §2
    with caps and look-alike hints; debug panel per plan §3 (search by code or name, per-group sort table, paginated FIFO steps with stack
    before/after, matches and tier reasons, invalid/opening rows listed, legend), "Lưu lại kỳ để xem chi tiết" for rows without `sortedIdx`;
    `tests/main-thread.test.ts` still passes (the trace module is allowed on the main thread, the pipeline and Excel modules are not).
  - **Verify**: `npx vitest run && npx tsc --noEmit && npm run build`.
  - **Constraints**: no change to `worker/` (Cloudflare) or `src/api`; keep export and save behaviour.

## Fix Group 1: Address review cycle 1
- [x] Core: trace/profile tests and `more` semantics | `src/core/{profile,trace,pipeline}.ts`, `src/core/*.test.ts`
  - **Context**: review.md Cycle 1 Critical 2 and the core Warnings, plus core Suggestions (cap coverage lists, drop `noLevelSourceRows` from the profile or cap it, shorten long lines, render-or-remove `sortKey` decision is UI's: keep the field).
  - **Accept**: every core item of review cycle 1 done and tested; `tests/parity.test.ts` unchanged and green.
  - **Verify**: `npx vitest run src/core tests && npx tsc --noEmit`.
  - **Constraints**: no result changes; files ≤ 150 LOC (tests ≤ 200); stop rule.
- [x] UI and docs: pagination reset, guards, copy, docs | `src/ui/**`, `src/worker/*` tests, `README.md`, `docs/RUN_GUIDE.md`
  - **Context**: review.md Cycle 1 Critical 1, the UI/doc Warnings and the UI Suggestions.
  - **Accept**: every UI/doc item of review cycle 1 (Critical, Warnings and Suggestions) done and tested, using `FieldStats.more` as the number of omitted values (the core task changes it; coordinate by reading `src/core/profile.ts`).
  - **Verify**: `npx vitest run && npx tsc --noEmit && npm run build`.
  - **Constraints**: do not edit `src/core`; files ≤ 150 LOC (tests ≤ 200); stop rule.

## Group 4: Review gate
- [x] Code review | `.kiro/delivery/2026-12-05-overview-debug/review.md`
  - **Accept**: verdict PASS, zero critical, zero warnings.
  - **Verify**: `bash ~/.kiro/tools/check-review-verdict.sh .kiro/delivery/2026-12-05-overview-debug/review.md`
  - **Constraints**: three cycles max; never wrap in `/goal`.

## Group 5: Security review gate
- [x] Security review | `.kiro/delivery/2026-12-05-overview-debug/security-review.md`
  - **Accept**: verdict PASS, zero critical, zero warnings.
  - **Verify**: `bash ~/.kiro/tools/check-review-verdict.sh .kiro/delivery/2026-12-05-overview-debug/security-review.md`
  - **Constraints**: only after Group 4 PASS; three cycles max; never wrap in `/goal`.

## Fix Group 2: Address security review cycle 1
- [x] Bound trace snapshots and overview lists | `src/core/{trace,profile}.ts`, `src/ui/debug/*`, `src/ui/overview/*`, tests
  - **Context**: security-review.md cycle 1 W1, W2 and the key suggestion.
  - **Accept**: trace snapshots keep at most 50 stack items plus `moreItems` count and `totalAmount` (exact totals unchanged), matches per step capped
    with a count of the rest if above 50, UI renders at most those caps and shows "+K khoản khác"; a test with ≥ 5,000 same-customer rows asserts snapshot
    and rendered list sizes stay bounded and the replayed bonuses still equal the pipeline; look-alike groups capped at 50 (+ more) and spellings at 10
    per group (+ more), `levelConfigSummary.seasonalCodes` capped at 50 (+ more), long display strings truncated in overview tables (CSS ellipsis or
    80 chars with full text in `title`), a test with > 1,000 look-alike pairs; OverviewLevels React keys use the same `\0` separator or the index.
  - **Verify**: `npx vitest run && npx tsc --noEmit && npm run build`.
  - **Constraints**: no result changes (parity green); real-file trace test still exact; files ≤ 150 LOC (tests ≤ 200); stop rule.

## Group 6: Documentation update
- [x] Update documentation | `README.md`, `docs/`
  - **Accept**: README, `docs/RUN_GUIDE.md`, `docs/LOGIC_CALCULATE.md`, `docs/TESTING.md` describe the overview step and the debug view.
  - **Verify**: `grep -rn 'TODO\|FIXME' README.md docs/ || true` shows nothing plan-related.
  - **Constraints**: do not document features not built.
