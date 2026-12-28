import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { classifyResults, selectMutants } from './select-mutants.mjs';

/**
 * Stryker 보고기 플러그인. 변이 계획이 나오면 새로 쓴 `it`이 실행하는 변이만 남기고, 결과를 분류해 파일로 쓴다.
 * 입력과 출력 경로는 환경변수로 받는다.
 */
const { blocks, cap } = JSON.parse(readFileSync(process.env.MUTATION_SELECTION_FILE, 'utf8'));

const reporter = {
  tests: [],
  selection: null,
  results: [],
  onDryRunCompleted({ result }) {
    this.tests = result.tests.map((test) => ({ id: test.id, name: test.name, fileName: resolve(test.fileName ?? ''), line: test.startPosition?.line ?? 0 }));
  },
  onMutationTestingPlanReady({ mutantPlans }) {
    const mutants = mutantPlans.map(({ mutant }) => ({ ...mutant, coveredBy: mutant.coveredBy ?? [] }));
    this.selection = selectMutants({ tests: this.tests, mutants, blocks, cap });
    const keep = new Set(this.selection.selected.map((mutant) => mutant.id));
    mutantPlans.splice(0, mutantPlans.length, ...mutantPlans.filter(({ mutant }) => keep.has(mutant.id)));
    if (keep.size === 0) this.finish();
  },
  onMutantTested(result) {
    this.results.push({ id: result.id, status: result.status, fileName: result.fileName, mutatorName: result.mutatorName, replacement: result.replacement, location: result.location });
  },
  wrapUp() {
    this.finish();
  },
  finish() {
    if (this.selection === null) return;
    const { changedIts, selected, coveredTotal } = this.selection;
    const summary = classifyResults({ changedIts, selectedIds: selected.map((mutant) => mutant.id), results: this.results });
    writeFileSync(process.env.MUTATION_RESULT_FILE, JSON.stringify({ ...summary, mutantsTested: selected.length, coveredTotal }));
  },
};

export const strykerPlugins = [{ kind: 'Reporter', name: 'mutation-plan', factory: () => reporter }];
