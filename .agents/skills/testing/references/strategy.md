# Test Strategy

Before writing a test, **define the risk you are blocking** and **classify the code in the deep×wide quadrant**. That classification decides unit / integration / "don't test" / "refactor first".

## Core question

> After reading this test, can you trust the (often AI-written) implementation more?

Coverage is not the goal. Trust is.

## 1. Start from risk, not code

- If this code is wrong, what bug reaches the user or operations?
- Is the bug important enough to block before merge?
- If this test fails, will a reviewer immediately understand the risk?

**The risk must be stateable in one sentence.**

```text
WHITE/AURORA 카드 사용자가 편의점 픽업 발급 단계로 진입해,
실제 매장에 없는 카드 예약/결제로 이어진다.
```

If the risk won't fit in one sentence — or it does but the basis is a domain policy outside the code (guessing) — build the answer-sheet first via [spec.md](spec.md). With an answer-sheet, each rule IS the risk sentence.

## 2. The code quadrant

Two axes:

- **Decision depth (deep)**: policy conditions, price/fee/stock calculation, feature-flag interpretation, error-code mapping, funnel-step decisions, domain rules.
- **Collaborator count (wide)**: API, query/mutation hooks, overlays, navigation, logging, feature flags, parent callbacks, child components.

> **No deep + wide.** If it's both, split before testing.

| Quadrant | Code type | Prescription |
|---|---|---|
| 1 — deep, narrow | domain rules, pure calculation, algorithms | **Unit test** ([unit.md](unit.md)) |
| 2 — shallow, narrow | thin wrappers, redirects, static rendering | **Don't test** (or verify indirectly from above) |
| 3 — shallow, wide | containers, controllers, wiring | **Integration test** ([integration.md](integration.md)) |
| 4 — deep, wide | over-complicated code | **Refactor first** (decompose into 1 + 3) |

## 3. Quadrant 1 — Unit

- Pure functions that make a policy decision input → output.
- Examples: policy models, `computeX` calculators, formatters, mappers, reducers, selectors.
- Verify: dense edge cases via input combinations.
- Avoid: container mount, API mock, rendering.

## 4. Quadrant 2 — Don't test

- Almost no branches/props/return.
- Example: a component that only `useEffect`s once and navigates.
- Verify: indirectly from an integration test above ("from this state, where does it transition") — nothing more.
- Avoid: hook-mock call counts, navigate mocks, snapshots.

### Hooks are rarely the SUT

`renderHook` is allowed only when all four hold: the hook has no fetch of its own, every policy input is a parameter, the output is a return value or an outside effect, and the caller only wires it. If any fails, make the unit that calls the hook the SUT. Testing the hook tests wiring, and splitting or merging the hook breaks the test without any behavior change. A new `renderHook` test file must be added to the audit list with all four conditions true.

## 5. Quadrant 3 — Integration

- Code wiring query/model/container/component/callback together.
- Verify: user action → observable UI result + boundary effects (callback/navigation/overlay).
- Avoid: full app mount, internal-state assertions, re-verifying model logic.

## 6. Quadrant 4 — Refactor first

Separate decision from wiring before testing:

```text
complex decision  → pure function / domain model   (quadrant 1, unit)
external wiring    → thin container / controller     (quadrant 3, integration)
presentation       → presentation component          (quadrant 2)
```

Do not add a giant integration test or mock-heavy test to a deep+wide file. See the [refactoring](../../refactoring/SKILL.md) skill for the functional-core / imperative-shell extraction.

## 7. Pre-write classification questions

1. Does this code make an important decision?
2. If that decision is wrong, does a bug reach the user/operations?
3. Are there many external collaborators?
4. Is it deep, wide, or both?
5. Is unit faster and more accurate here?
6. Do I need integration to verify connections between pieces?
7. Is there effectively no decision, so I don't test it?
8. Is it deep + wide, so I refactor first?

## 8. Division of labor

| Level | Responsibility |
|---|---|
| Unit | policy truth, calculation correctness, domain decisions, edge cases |
| Integration | whether the policy connects to user action; query→model→container→UI→callback wiring |
| E2E | only what a fake cannot show: real browser engine, real Supabase/RLS, cross-page journeys ([e2e.md](e2e.md)) |

E2E is the thinnest layer: 1–2 happy paths per feature plus irreversible failures. If integration can reproduce it, it goes down.

Integration does not try to catch every quadrant-1 policy mutation — unit owns quadrant 1, wiring owns quadrant 3.

> Deep decisions → pure functions verified by unit. Many collaborators → integration. Both → refactor. No decision → the deliberate choice not to test.

## 9. 실행 순서와 mock 경계

- 하위 계층에서 잡은 버그를 상위 계층에서 다시 잡지 않는다. 계층끼리 커버리지가 겹치면 상위 테스트가 느려지기만 한다.
- 빠른 계층부터 돌리고 처음 실패한 계층에서 멈춘다. 상위 계층의 실패는 하위 실패의 파생일 수 있다.
- E2E는 내부 API를 mock하지 않고 실제 dev server에 통과시킨다. mock은 OAuth, 푸시, 메일, 결제 같은 외부 서비스에만 쓴다. 내부 API를 mock하면 계약이 어긋나도 초록이 된다.
- 실패를 일부러 만들어야 하는 시나리오만 특정 endpoint를 에러 응답으로 mock한다.
- 스테이징이나 프로덕션 DB를 대상으로 테스트하지 않는다.
