// PR의 commit마다 `Mutation-Verified:` trailer를 섀도로 본다. 순수 함수.
// commit-msg hook을 `--no-verify`로 우회하거나 hook 없이 push한 commit이 CI에서 드러나게 한다.
// 존재, 형식, 일관성만 본다. 질은 verifier가 본다.
import { assertionsChanged, checkCommit } from '../mutation-trailer/trailer.mjs';

export const COMMIT_KIND = 'Mutation-Verified';

/**
 * @param {{ sha: string, message: string, addedLines: Record<string, string[]> }[] | undefined} commits
 * @returns {{ checked: boolean, findings: { kind: string, message: string }[] }}
 *   commits가 없으면 commit 목록을 받지 못한 것이라 판정하지 않는다. 빈 목록은 commit이 없다는 뜻이다.
 */
export function judgeCommitTrailers(commits) {
  if (commits === undefined) return { checked: false, findings: [] };
  const findings = commits.flatMap(({ sha, message, addedLines }) => {
    const result = checkCommit({ message, changed: assertionsChanged(addedLines) });
    return result.ok ? [] : [{ kind: COMMIT_KIND, message: `${sha.slice(0, 7)}: ${result.problem}` }];
  });
  return { checked: true, findings };
}
