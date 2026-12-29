---
name: testing
description: Use when writing, adding, or modifying tests (*.test.ts, *.test.tsx, *.integration.test.tsx), adding coverage, implementing business logic, or doing TDD — unit tests for pure functions AND integration tests for components/hooks (React Query cache, MSW-mocked Supabase, React Router data-router loaders). Routes to strategy, naming, unit, integration, e2e, spec, and mutation-verification references. Also covers Playwright E2E (root tests/) for cross-page journeys, real-browser and real-Supabase behavior.
---

# Writing Tests

The single source of truth for test rules is `references/`. This skill routes there. Read the docs in order and write to their rules.

The goal is not coverage. **The goal is trust: after reading this test, can you trust the implementation more?**

## Read order

1. **[references/strategy.md](references/strategy.md)** — Define the risk you are blocking in one sentence, then place the code in the deep×wide quadrant to pick the level: unit / integration / don't-test / refactor-first.
2. **[references/spec.md](references/spec.md)** — For high-stakes features (payment, issuance, PII, feature-flag gates, or code with fix-commit history), confirm a domain answer-sheet (정답지) first. Ask the user once; skip for obvious pure-logic utils.
3. **Level doc** — Write with the rules of the level strategy picked:
   - **[references/unit.md](references/unit.md)** — pure functions, output-based, boundary+exception.
   - **[references/integration.md](references/integration.md)** — components/hooks/loaders, MSW + React Query + data-router, user-observable results.
   - **[references/e2e.md](references/e2e.md)** — Playwright, only for what jsdom + MSW cannot reproduce (real browser engine, real Supabase, cross-page journeys). Push down to integration first.
4. **[references/verification.md](references/verification.md)** — If you added or changed an assertion, run the `mutation-verification` skill to filter false-green and record the result in the commit trailer. Skip for pure refactors (but record the skip).

Test names follow **[references/naming.md](references/naming.md)** at every level.

## File conventions

Tests are colocated with source (next to the file, or in a sibling `__tests__/`). Three Vitest projects, routed by filename:

| Kind | Extension | Vitest project | Setup | MSW |
|---|---|---|---|---|
| Unit (logic) | `*.test.ts` | `unit-node` (node env) | `setupTest.ts` | off |
| Unit (DOM) | `*.test.tsx` | `unit` (jsdom) | `setupTest.ts` | off |
| Integration | `*.integration.test.tsx` | `integration` | `setupTest.ts` + `setupTest.integration.ts` | on (`onUnhandledRequest: 'error'`) |

**Missing the `.integration` suffix routes the file to the unit project with no MSW → silent false green.** This is the #1 filename mistake. A `.test.ts` that needs the DOM declares `// @vitest-environment jsdom` on its first line; without it the file fails at once in the node project.

- Config: `apps/web/vite.config.ts` (`test.projects`). Run: `pnpm --filter web test` / `test:run` / `test:coverage`.
- E2E (Playwright): new specs go only in the root `tests/` folder (`*.spec.ts`, local Supabase, root `playwright.config.ts`). Rules: [references/e2e.md](references/e2e.md). Which specs CI runs and how to confirm collection are in e2e.md §0.

## Contract fixtures (server response ↔ web parser)

When the web parses a response from our own Edge Function, keep one JSON fixture that both sides read: the Deno handler test asserts the real response equals it, and the web test feeds it through MSW and asserts the parsed result and the screen right after the action. Changing either side then breaks the other. Example: `contracts/newsletter-subscription.json`. A request that "succeeded" is not evidence; assert what the user sees afterwards.

## Stack facts (assume these; verify if surprised)

- React Query **v4**, React Router **v6** data-router (`createBrowserRouter`, loaders, lazy).
- Backend calls go to **Supabase REST** (`/rest/v1/*`, `/auth/v1/*`); tests mock the **network with MSW**, never the Supabase SDK.
- Render helper: `renderWithProviders` (`src/test/utils/renderWithProviders.tsx`). Auth: `signInAs` (`src/test/utils/signInAs.ts`) or `vi.mock('@/shared/hooks/useAuth')` — see integration.md.
- Mutation verification is LLM-driven and manual (the `mutation-verification` skill); a commit-msg hook only checks that the `Mutation-Verified:` trailer exists, is well-formed, and agrees with the change.
