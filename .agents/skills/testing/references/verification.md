# Mutation Verification

After you write or change an assertion (`expect`) or an `it`/`test` case, verify the test **actually blocks a bug**: deliberately break the source (mutation), check the test goes red, revert. This filters false green before commit.

The procedure lives in the `mutation-verification` skill ([SKILL.md](../../mutation-verification/SKILL.md)). Load it. It covers the five conditions of a good mutation, the observed surface per level, the prediction step, the decision tree, failure messages, `it.todo`, when to stop, and the `Mutation-Verified:` commit trailer.

The rule and its reasons: [test-quality.md](../../../../docs/verification_system/legislation/test-quality.md). For E2E specifics: [e2e.md §7](e2e.md#7-prove-it-blocks-a-bug).
