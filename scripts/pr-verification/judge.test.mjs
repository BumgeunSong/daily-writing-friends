import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyFile, classifyPr } from './classify.mjs';
import { judge, FINDING } from './judge.mjs';
import { renderReport } from './report.mjs';

const HEAD = 'abcdef1234567890abcdef1234567890abcdef12';
const TAIL = `
### 증명하지 못한 것
- 없음

컨벤션 10개 중 통과 3, 대상 없음 7, 위반 0, 기준선 23→23
`;
const table = (...rows) => `## 검증\n| 변경 종류 | 검증 환경 | 결과 | 검증 SHA | 증적 |\n|---|---|---|---|---|\n${rows.join('\n')}\n${TAIL}`;
const row = (kind, result, sha, evidence) => `| ${kind} | 로컬 | ${result} | ${sha} | ${evidence} |`;
const UI_FILES = ['apps/web/src/post/Card.tsx'];

test('classifyFile: 경로별 종류', () => {
  assert.deepEqual(classifyFile('apps/web/src/post/Card.tsx'), ['UI']);
  assert.deepEqual(classifyFile('apps/web/src/index.css'), ['UI']);
  assert.deepEqual(classifyFile('apps/web/src/post/api.ts'), ['로직']);
  assert.deepEqual(classifyFile('supabase/migrations/1.sql'), ['DB']);
  assert.deepEqual(classifyFile('supabase/functions/foo/index.ts'), ['Edge']);
  assert.deepEqual(classifyFile('supabase/functions/newsletter-send/index.ts'), ['Edge', '메일·알림']);
  assert.deepEqual(classifyFile('supabase/functions/create-notification/index.ts'), ['Edge', '메일·알림']);
  assert.deepEqual(classifyFile('docs/a.ts'), []);
  assert.deepEqual(classifyFile('README.md'), []);
  assert.deepEqual(classifyFile('apps/web/src/post/Card.test.tsx'), []);
  assert.deepEqual(classifyFile('.github/workflows/x.yml'), []);
});

test('classifyPr: 여러 종류는 모두 요구, 순서 고정', () => {
  const r = classifyPr({ files: ['apps/web/src/a.ts', 'supabase/migrations/1.sql', 'apps/web/src/b.tsx'] });
  assert.deepEqual(r.required, ['UI', 'DB', '로직']);
  assert.equal(r.exempt, false);
});

test('classifyPr: 면제', () => {
  assert.equal(classifyPr({ files: ['docs/a.md', 'README.md'] }).exempt, true);
  assert.equal(classifyPr({ files: ['docs/a.md', 'apps/web/src/a.ts'] }).exempt, false);
  assert.equal(classifyPr({ files: ['apps/web/src/a.tsx'], author: 'dependabot[bot]' }).exempt, true);
});

test('judge: 정상 통과', () => {
  const r = judge({ body: table(row('UI', '통과', 'abcdef1', '![390](u) ![1280](u)')), headSha: HEAD, files: UI_FILES });
  assert.equal(r.status, 'pass');
  assert.deepEqual(r.findings, []);
});

test('judge: 면제 PR은 본문이 비어도 exempt', () => {
  const r = judge({ body: '', headSha: HEAD, files: ['docs/x.md'] });
  assert.equal(r.status, 'exempt');
});

test('judge: 필수 종류인데 섹션 없음', () => {
  const r = judge({ body: '그냥 설명', headSha: HEAD, files: UI_FILES });
  assert.equal(r.status, 'fail');
  assert.equal(r.findings[0].message, FINDING.NO_SECTION);
});

test('judge: 종류 없는 PR은 섹션 없어도 통과', () => {
  const r = judge({ body: '', headSha: HEAD, files: ['.github/workflows/x.yml'] });
  assert.equal(r.status, 'pass');
});

test('judge: SHA 불일치는 검증 뒤 코드 바뀜', () => {
  const r = judge({ body: table(row('UI', '통과', '1234567', 'x')), headSha: HEAD, files: UI_FILES });
  assert.equal(r.status, 'fail');
  assert.ok(r.findings.some((f) => f.message === FINDING.STALE_SHA));
});

test('judge: 전체 40자 SHA도 허용', () => {
  const r = judge({ body: table(row('UI', '통과', HEAD, 'x')), headSha: HEAD, files: UI_FILES });
  assert.equal(r.status, 'pass');
});

test('judge: 생략은 사유 필수', () => {
  const noReason = judge({ body: table(row('UI', '생략', '', '')), headSha: HEAD, files: UI_FILES });
  assert.ok(noReason.findings.some((f) => f.message === FINDING.NO_REASON));
  const ok = judge({ body: table(row('UI', '생략', '', '색 토큰만 바뀜')), headSha: HEAD, files: UI_FILES });
  assert.equal(ok.status, 'pass');
  assert.deepEqual(ok.omissions, [{ kind: 'UI', reason: '색 토큰만 바뀜' }]);
});

test('judge: 해당 없음은 사유만 있으면 SHA 없이 통과', () => {
  const r = judge({ body: table(row('로직', '해당 없음', '', '타입만 변경')), headSha: HEAD, files: ['apps/web/src/a.ts'] });
  assert.equal(r.status, 'pass');
});

test('judge: 실패 결과는 위반', () => {
  const r = judge({ body: table(row('UI', '실패', 'abcdef1', 'x')), headSha: HEAD, files: UI_FILES });
  assert.ok(r.findings.some((f) => f.message === FINDING.FAILED));
});

test('judge: 알 수 없는 결과값', () => {
  const r = judge({ body: table(row('UI', '완료', 'abcdef1', 'x')), headSha: HEAD, files: UI_FILES });
  assert.ok(r.findings.some((f) => f.message === FINDING.BAD_RESULT));
});

test('judge: 통과인데 증적 없음', () => {
  const r = judge({ body: table(row('UI', '통과', 'abcdef1', '')), headSha: HEAD, files: UI_FILES });
  assert.ok(r.findings.some((f) => f.message === FINDING.NO_EVIDENCE));
});

test('judge: 걸린 종류 행이 없으면 위반', () => {
  const r = judge({ body: table(row('UI', '통과', 'abcdef1', 'x')), headSha: HEAD, files: [...UI_FILES, 'supabase/migrations/1.sql'] });
  assert.deepEqual(r.findings.filter((f) => f.message === FINDING.MISSING_KIND).map((f) => f.kind), ['DB']);
});

test('judge: 증명하지 못한 것 섹션과 컨벤션 줄 필수', () => {
  const body = '## 검증\n| 변경 종류 | 검증 환경 | 결과 | 검증 SHA | 증적 |\n|---|---|---|---|---|\n' + row('UI', '통과', 'abcdef1', 'x');
  const r = judge({ body, headSha: HEAD, files: UI_FILES });
  const msgs = r.findings.map((f) => f.message);
  assert.ok(msgs.includes(FINDING.NO_UNPROVEN));
  assert.ok(msgs.includes(FINDING.NO_CONVENTION));
});

test('judge: HTML 주석 속 예시 표는 무시', () => {
  const body = `<!--\n${table(row('UI', '통과', 'abcdef1', 'x'))}\n-->`;
  const r = judge({ body, headSha: HEAD, files: UI_FILES });
  assert.equal(r.findings[0].message, FINDING.NO_SECTION);
});

test('judge: 닫히지 않은 주석은 끝까지 무시', () => {
  const r = judge({ body: `<!--\n${table(row('UI', '통과', 'abcdef1', 'x'))}`, headSha: HEAD, files: UI_FILES });
  assert.equal(r.findings[0].message, FINDING.NO_SECTION);
});

test('judge: 메일·알림 표기 변형을 받아들인다', () => {
  const r = judge({ body: table(row('Edge', '통과', 'abcdef1', 'x'), row('메일/알림', '통과', 'abcdef1', 'x')), headSha: HEAD, files: ['supabase/functions/newsletter-send/a.ts'] });
  assert.equal(r.status, 'pass');
});

test('judge: 같은 입력은 같은 결과(결정성)', () => {
  const input = { body: table(row('UI', '통과', '1234567', 'x')), headSha: HEAD, files: UI_FILES };
  assert.deepEqual(judge(input), judge(input));
});

test('renderReport: 섀도 문구와 마커', () => {
  const r = judge({ body: '', headSha: HEAD, files: UI_FILES });
  const md = renderReport(r);
  assert.ok(md.includes('섀도 모드'));
  assert.ok(md.includes('pr-verification-judge'));
});
