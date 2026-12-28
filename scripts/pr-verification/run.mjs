// CI 진입점. PR 본문은 환경변수로만 받는다(셸 보간 없음).
// 입력 env: PR_BODY, HEAD_SHA, PR_AUTHOR. 인자: 변경 파일 목록(줄바꿈 구분) 경로, PR diff 경로(선택), commit 목록 JSON 경로(선택).
// diff 파일이 없으면(받지 못함) `네이티브 OS` 종류는 판정하지 못하고 리포트에 그렇게 적는다. 빈 diff 파일은 변경 줄이 없다는 뜻이다.
// commit 목록 파일이 없거나 JSON이 아니면 trailer를 판정하지 못하고 리포트에 그렇게 적는다. 통과로 치지 않는다.
// 섀도 모드: 판정이 fail이어도 종료 코드는 0이다. ENFORCE=1이면 fail에 1.
import { existsSync, readFileSync, appendFileSync, writeFileSync } from 'node:fs';
import { judge } from './judge.mjs';
import { parseAddedLines, parseChangedLines } from './diff.mjs';
import { renderReport } from './report.mjs';

const files = readFileSync(process.argv[2], 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const diffPath = process.argv[3];
const diffText = diffPath && existsSync(diffPath) ? readFileSync(diffPath, 'utf8') : undefined;
const commitsPath = process.argv[4];
const isAddedLines = (v) => typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every((lines) => Array.isArray(lines) && lines.every((l) => typeof l === 'string'));
const isCommit = (c) => typeof c?.sha === 'string' && typeof c.message === 'string' && isAddedLines(c.addedLines);
const readCommits = () => {
  if (!commitsPath || !existsSync(commitsPath)) return undefined;
  try {
    const parsed = JSON.parse(readFileSync(commitsPath, 'utf8'));
    return Array.isArray(parsed) && parsed.every(isCommit) ? parsed : undefined;
  } catch {
    return undefined;
  }
};
const result = judge({
  body: process.env.PR_BODY ?? '',
  headSha: process.env.HEAD_SHA ?? '',
  files,
  author: process.env.PR_AUTHOR ?? '',
  changedLines: diffText === undefined ? undefined : parseChangedLines(diffText),
  addedLines: diffText === undefined ? undefined : parseAddedLines(diffText),
  commits: readCommits(),
});
const enforce = process.env.ENFORCE === '1';
const report = renderReport(result, { shadow: !enforce });
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
if (process.env.REPORT_PATH) writeFileSync(process.env.REPORT_PATH, report);
process.exit(enforce && result.status === 'fail' ? 1 : 0);
