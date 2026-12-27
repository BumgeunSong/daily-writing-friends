// 모니터링봇이 부르는 판정 도구. 판정은 순수 함수, gh 호출은 얇은 CLI 껍데기에만 둔다.
// 설계: docs/qa-system.md
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { classifyPr } from './classify.mjs';
import { parseChangedLines } from './diff.mjs';

export const FEEDBACK_MARKER = '<!-- qa-feedback -->';
export const MAX_FIX_ATTEMPTS = 3;

/** QA가 필요한 PR인가. 면제 PR과 종류에 안 걸리는 PR은 건너뛴다. */
export function needsQa({ files, author, changedLines }) {
  const { required, exempt } = classifyPr({ files, author, changedLines });
  return !exempt && required.length > 0;
}

/** debounce 끝에 깬 타이머가 최신 push를 대표하는가. 아니면 새 push의 타이머가 대신한다. */
export function isSettled({ recordedSha, currentSha }) {
  return recordedSha.length >= 7 && currentSha.startsWith(recordedSha);
}

/** verifier가 남긴 실패 feedback 코멘트 수. 수정 루프 횟수의 단일 출처다. */
export function countFeedback(commentBodies) {
  return commentBodies.filter((b) => b.includes(FEEDBACK_MARKER)).length;
}

export function shouldEscalate(commentBodies) {
  return countFeedback(commentBodies) >= MAX_FIX_ATTEMPTS;
}

function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8' });
}

function prFacts(pr) {
  const view = JSON.parse(gh(['pr', 'view', pr, '--json', 'headRefOid,author,files,comments']));
  return {
    headSha: view.headRefOid,
    author: view.author.login === 'dependabot' ? 'dependabot[bot]' : view.author.login,
    files: view.files.map((f) => f.path),
    comments: view.comments.map((c) => c.body),
  };
}

/** GitHub은 너무 큰 PR의 diff를 주지 않는다. 그때는 `undefined`를 돌려 경로만으로 판정하게 한다. */
function prChangedLines(pr) {
  try {
    return parseChangedLines(gh(['pr', 'diff', pr]));
  } catch (error) {
    console.error(`PR ${pr}의 diff를 받지 못해 네이티브 OS 판정을 건너뜀: ${error.message}`);
    return undefined;
  }
}

const COMMANDS = {
  // 새 push 이벤트마다 부른다. 출력의 sha를 타이머 프롬프트에 적어 둔다.
  // nativeOsChecked가 false이면 diff를 못 읽어 네이티브 OS 변경을 놓쳤을 수 있다.
  decide: (pr) => {
    const f = prFacts(pr);
    const changedLines = prChangedLines(pr);
    return { needsQa: needsQa({ ...f, changedLines }), sha: f.headSha, nativeOsChecked: changedLines !== undefined };
  },
  // 타이머가 깼을 때 부른다. settled가 true일 때만 QA봇에 넘긴다.
  settled: (pr, recordedSha) => {
    const f = prFacts(pr);
    return { settled: isSettled({ recordedSha, currentSha: f.headSha }), sha: f.headSha };
  },
  // verifier가 실패 feedback을 올리기 전과 후에 부른다.
  attempts: (pr) => {
    const { comments } = prFacts(pr);
    return { feedbackCount: countFeedback(comments), escalate: shouldEscalate(comments) };
  },
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [cmd, ...args] = process.argv.slice(2);
  const run = COMMANDS[cmd];
  if (!run) {
    console.error(`사용법: qa-gate.mjs <${Object.keys(COMMANDS).join('|')}> <PR 번호> [SHA]`);
    process.exit(2);
  }
  console.log(JSON.stringify(run(...args)));
}
