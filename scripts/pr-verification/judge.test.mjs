import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyFile, classifyPr } from './classify.mjs';
import { judge, FINDING } from './judge.mjs';
import { stripDetails } from './markdown.mjs';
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

// 네이티브 OS 요건
const NATIVE_FILES = ['apps/web/src/post/hooks/useUpload.ts'];
const NATIVE_ADDED = { 'apps/web/src/post/hooks/useUpload.ts': ["input.type = 'file';"] };
const DEVICE_LINE = '실기기 수동 확인 필요: iCloud 원본, HEIC';
const MOBILE_EVIDENCE = 'Android Chrome ![a](https://x/a.png), iOS Safari ![i](https://x/i.png)';
const nativeBody = (rows, deviceLine = DEVICE_LINE) => `${table(...rows)}\n${deviceLine}\n`;
const nativeJudge = (rows, deviceLine) => judge({ body: nativeBody(rows, deviceLine), headSha: HEAD, files: NATIVE_FILES, changedLines: NATIVE_ADDED });
const nativeRow = (result, sha, evidence) => row('네이티브 OS', result, sha, evidence);
const logicRow = row('로직', '통과', 'abcdef1', 'vitest 3 passed');
const messages = (r) => r.findings.map((f) => f.message);

test('네이티브 OS: OS API를 쓰는 diff는 필수 종류에 `네이티브 OS`가 들어간다', () => {
  const r = classifyPr({ files: NATIVE_FILES, changedLines: NATIVE_ADDED });
  assert.deepEqual(r.required, ['로직', '네이티브 OS']);
  assert.equal(r.nativeOsUsage[0].id, 'file-picker');
});

test('네이티브 OS: 일반 UI diff는 모바일 증적을 요구하지 않는다', () => {
  const r = classifyPr({ files: UI_FILES, changedLines: { [UI_FILES[0]]: ['<button className="px-4">저장</button>'] } });
  assert.deepEqual(r.required, ['UI']);
  const judged = judge({ body: table(row('UI', '통과', 'abcdef1', 'x')), headSha: HEAD, files: UI_FILES, changedLines: { [UI_FILES[0]]: ['<button>저장</button>'] } });
  assert.equal(judged.status, 'pass');
});

test('네이티브 OS: diff가 없으면 판정하지 않는다(경로만으로는 알 수 없음)', () => {
  assert.deepEqual(classifyPr({ files: NATIVE_FILES }).required, ['로직']);
});

test('네이티브 OS: 면제 PR은 걸리지 않는다', () => {
  const r = classifyPr({ files: ['docs/a.md'], changedLines: { 'docs/a.md': ['navigator.share'] } });
  assert.deepEqual(r.nativeOsUsage, []);
});

test('네이티브 OS 미충족: 행이 없으면 필수 종류 행 없음', () => {
  const r = nativeJudge([logicRow]);
  assert.equal(r.status, 'fail');
  assert.deepEqual(r.findings.filter((f) => f.message === FINDING.MISSING_KIND).map((f) => f.kind), ['네이티브 OS']);
});

test('네이티브 OS 미충족: 브라우저 증적만 있고 Android만 있으면 iOS 없음', () => {
  const r = nativeJudge([logicRow, nativeRow('통과', 'abcdef1', 'Android Chrome ![a](https://x/a.png)')]);
  assert.deepEqual(messages(r), [FINDING.NATIVE_NO_IOS]);
});

test('네이티브 OS 미충족: 플랫폼은 있고 스크린샷이나 영상이 없으면 미디어 없음', () => {
  const r = nativeJudge([logicRow, nativeRow('통과', 'abcdef1', 'Android 통과, iOS 통과')]);
  assert.deepEqual(messages(r), [FINDING.NATIVE_NO_MEDIA]);
});

test('네이티브 OS 미충족: 실기기 줄이 없으면 위반', () => {
  const r = nativeJudge([logicRow, nativeRow('통과', 'abcdef1', MOBILE_EVIDENCE)], '');
  assert.deepEqual(messages(r), [FINDING.NO_DEVICE_LINE]);
});

test('네이티브 OS 미충족: 실기기 줄에 내용이 비어 있으면 위반', () => {
  const r = nativeJudge([logicRow, nativeRow('통과', 'abcdef1', MOBILE_EVIDENCE)], '실기기 수동 확인 필요:');
  assert.deepEqual(messages(r), [FINDING.NO_DEVICE_LINE]);
});

test('네이티브 OS 미충족: 생략은 안 된다', () => {
  const r = nativeJudge([logicRow, nativeRow('생략', '', '시간이 없음')]);
  assert.deepEqual(messages(r), [FINDING.NATIVE_NO_SKIP]);
});

test('네이티브 OS 미충족: 검증 SHA가 head와 다르면 검증 뒤 코드 바뀜', () => {
  const r = nativeJudge([logicRow, nativeRow('통과', '1234567', MOBILE_EVIDENCE)]);
  assert.deepEqual(messages(r), [FINDING.STALE_SHA]);
});

test('네이티브 OS 충족: 양쪽 플랫폼 증적, 검증 SHA, 실기기 줄', () => {
  const r = nativeJudge([logicRow, nativeRow('통과', 'abcdef1', MOBILE_EVIDENCE)]);
  assert.equal(r.status, 'pass');
  assert.deepEqual(r.findings, []);
});

test('네이티브 OS 충족: 영상 링크도 미디어로 센다', () => {
  const r = nativeJudge([logicRow, nativeRow('통과', 'abcdef1', 'Android https://github.com/user-attachments/assets/1, iOS https://github.com/user-attachments/assets/2')]);
  assert.equal(r.status, 'pass');
});

test('네이티브 OS 충족: 오탐은 해당 없음과 사유, 실기기 줄은 없음으로 쓴다', () => {
  const r = nativeJudge([logicRow, nativeRow('해당 없음', '', '문자열 상수에 type file이 들어간 매치')], '실기기 수동 확인 필요: 없음');
  assert.equal(r.status, 'pass');
});

test('네이티브 OS: 표기 변형(네이티브OS)도 같은 종류로 읽는다', () => {
  const r = nativeJudge([logicRow, row('네이티브OS', '통과', 'abcdef1', MOBILE_EVIDENCE)]);
  assert.equal(r.status, 'pass');
});

test('네이티브 OS: 리포트에 근거 API를 보인다', () => {
  const md = renderReport(nativeJudge([logicRow]));
  assert.ok(md.includes('파일 선택기'));
  assert.ok(md.includes('네이티브 OS'));
});

test('네이티브 OS 미충족: Android가 없으면 Android 없음', () => {
  const r = nativeJudge([logicRow, nativeRow('통과', 'abcdef1', 'iOS Safari ![i](https://x/i.png)')]);
  assert.deepEqual(messages(r), [FINDING.NATIVE_NO_ANDROID]);
});

test('네이티브 OS: diff를 못 읽으면 판정 안 함을 리포트에 적는다', () => {
  const r = judge({ body: table(logicRow), headSha: HEAD, files: NATIVE_FILES });
  assert.equal(r.nativeOsChecked, false);
  assert.ok(renderReport(r).includes('네이티브 OS 판정 안 함'));
});

test('네이티브 OS: 빈 diff는 판정한 것이다', () => {
  const r = judge({ body: table(logicRow), headSha: HEAD, files: NATIVE_FILES, changedLines: {} });
  assert.equal(r.nativeOsChecked, true);
  assert.ok(!renderReport(r).includes('네이티브 OS 판정 안 함'));
});

// 재량 판단: 기준 목록 밖인데 verifier가 모바일 검증을 한 경우
const discretionRow = (reasonCell, result = '통과', evidence = 'Android ![a](u), iOS ![i](u)') =>
  `| 네이티브 OS | ${reasonCell} | ${result} | abcdef1 | ${evidence} |`;
const PLAIN_LOGIC = ['apps/web/src/post/api.ts'];
const discretionJudge = (rowText, files = PLAIN_LOGIC) => judge({ body: table(logicRow, rowText), headSha: HEAD, files, changedLines: { [files[0]]: ['fetchPost(id)'] } });

test('재량 판단: 목록 밖 PR의 재량 행은 미충족이 아니고 표시만 한다', () => {
  const r = discretionJudge(discretionRow('재량 판단: 서드파티 위젯이 내부에서 카메라를 연다'));
  assert.equal(r.status, 'pass');
  assert.deepEqual(r.discretions, [{ kind: '네이티브 OS', reason: '서드파티 위젯이 내부에서 카메라를 연다' }]);
  assert.ok(renderReport(r).includes('재량 판단'));
});

test('재량 판단: 증적이 모자라도 위반이 아니다(양쪽 플랫폼 요건은 목록 PR만)', () => {
  const r = discretionJudge(discretionRow('재량 판단: 이유', '통과', 'Android ![a](u)'));
  assert.equal(r.status, 'pass');
});

test('재량 판단: 이유가 비어 있으면 위반', () => {
  const r = discretionJudge(discretionRow('재량 판단:'));
  assert.deepEqual(messages(r), [FINDING.NO_DISCRETION_REASON]);
});

test('재량 판단: 목록에 걸린 PR에서는 표기가 요건을 풀어 주지 않는다', () => {
  const r = nativeJudge([logicRow, discretionRow('재량 판단: 이유', '통과', 'Android 통과')]);
  assert.ok(messages(r).includes(FINDING.NATIVE_NO_IOS));
  assert.deepEqual(r.discretions, []);
});

test('재량 판단: 표기 없는 네이티브 OS 행은 목록 밖 PR에서 요건을 검사하지 않는다', () => {
  const r = discretionJudge(discretionRow('로컬', '통과', 'x'));
  assert.equal(r.status, 'pass');
  assert.deepEqual(r.discretions, []);
});

const REVIEW_TAIL = `### 2. 독립 리뷰
| 렌즈 | 발견 | 처리 |
|---|---|---|
| 동작 불변 | 없음 | - |
| 타입 | 없음 | - |
| 에러 핸들링 법과 테스트 영역 법 | 없음 | - |
| 테스트 품질 | 없음 | - |
| 단순성 | 없음 | - |

검토 SHA: abcdef1

### 3. 증명하지 못한 것
- 없음
`;
const newFormatBody = (why, verification, extra = '') => `## 왜 했는지
${why}

## 증적
${verification}

검증 SHA: abcdef1
컨벤션 2개 중 통과 2, 대상 없음 0, 위반 0, 기준선 23→23

${extra}
${REVIEW_TAIL}`;
const VERIFICATION_TABLE = `| 변경 종류 | 케이스 | 검증 환경 | 결과 | 증적 |
|---|---|---|---|---|
| UI | 카드 | 로컬 | 통과 | ![390](u) |`;

test('새 형식: details 안 열 3개 컨벤션 판정표를 검증 표 행으로 읽지 않는다', () => {
  const body = newFormatBody('- 판정기가 접힌 판정표를 검증 표로 읽었다.', `### 1. 검증
${VERIFICATION_TABLE}`, `<details>
<summary>컨벤션 규칙별 판정표</summary>

| 규칙 | 판정 | 근거 |
|---|---|---|
| 구조 | 통과 | 경로가 맞다 |
| 이름 | 통과 | 이름이 맞다 |

</details>`);
  const r = judge({ body, headSha: HEAD, files: UI_FILES });
  assert.deepEqual(r.findings, []);
  assert.deepEqual(r.rows.map((row) => row.kind), ['UI']);
});

test('새 형식: 접힌 표는 빼고 영역 안 같은 헤더의 표는 모두 읽는다', () => {
  const body = newFormatBody(
    '- 판정기가 details 표는 읽고 두 번째 표는 버렸다.',
    `### 1. 검증

<details>
<summary>로그</summary>

| 변경 종류 | 케이스 | 검증 환경 | 결과 | 증적 |
|---|---|---|---|---|
| DB | 접힌 표 | 로컬 | 통과 | x |

</details>

${VERIFICATION_TABLE}`,
    `| 변경 종류 | 케이스 | 검증 환경 | 결과 | 증적 |
|---|---|---|---|---|
| 로직 | 표 뒤 표 | 로컬 | 통과 | x |`,
  );
  const r = judge({ body, headSha: HEAD, files: UI_FILES });
  assert.deepEqual(r.findings, []);
  assert.deepEqual(r.rows.map((row) => row.kind), ['UI', '로직']);
});

test('새 형식: 검증 표 뒤 빈 줄 다음의 실패 행도 읽는다', () => {
  const body = newFormatBody(
    '- 표 뒤 빈 줄에 실패 행이 숨었다.',
    `### 1. 검증
${VERIFICATION_TABLE}

| UI | 빈 줄 뒤 | 로컬 | 실패 | x |`,
  );
  const r = judge({ body, headSha: HEAD, files: UI_FILES });
  assert.equal(r.status, 'fail');
  assert.ok(messages(r).includes(FINDING.FAILED));
});

test('새 형식: 증적 칸 안 details를 걷어 내지 않는다', () => {
  const body = newFormatBody(
    '- 증적 칸에 접힌 details를 쓴 PR이 통과해야 한다.',
    `### 1. 검증
| 변경 종류 | 케이스 | 검증 환경 | 결과 | 증적 |
|---|---|---|---|---|
| UI | 카드 | 로컬 | 통과 | <details><summary>x</summary>l</details> |`,
  );
  const r = judge({ body, headSha: HEAD, files: UI_FILES });
  assert.equal(r.status, 'pass');
  assert.deepEqual(r.findings, []);
});

test('새 형식: 소제목 없는 평문 ## 증적 표도 읽는다', () => {
  const body = newFormatBody(
    '- 평문 \`## 증적\` 바로 아래 표를 쓰는 PR이 있다.',
    VERIFICATION_TABLE,
  );
  const r = judge({ body, headSha: HEAD, files: UI_FILES });
  assert.equal(r.status, 'pass');
  assert.deepEqual(r.findings, []);
  assert.deepEqual(r.rows.map((row) => row.kind), ['UI']);
});

const unread = (r) => messages(r).some((m) => m.startsWith(FINDING.UNREAD_ROW));
const verdict = (verification, extra) => judge({ body: newFormatBody('- 영역 안 표 행은 버려지지 않는다.', verification, extra), headSha: HEAD, files: UI_FILES });
const HEADER = `| 변경 종류 | 케이스 | 검증 환경 | 결과 | 증적 |
|---|---|---|---|---|`;
const FAIL_ROW = '| UI | 숨은 행 | 로컬 | 실패 | x |';

test('새 형식: 검증 영역 안 다른 헤더의 표는 읽지 못한 행으로 올린다', () => {
  const r = verdict(`### 1. 검증
${VERIFICATION_TABLE}

| 규칙 | 판정 | 근거 |
|---|---|---|
| 구조 | 통과 | 경로가 맞다 |`);
  assert.equal(r.status, 'fail');
  assert.ok(unread(r));
});

test('새 형식: 검증 표 뒤 같은 헤더의 둘째 표 행도 읽는다', () => {
  const r = verdict(`### 1. 검증
${VERIFICATION_TABLE}

${HEADER}
${FAIL_ROW}`);
  assert.equal(r.status, 'fail');
  assert.ok(messages(r).includes(FINDING.FAILED));
  assert.deepEqual(r.rows.map((row) => row.case), ['카드', '숨은 행']);
});

test('새 형식: 설명 줄 뒤 표 행도 읽는다', () => {
  const r = verdict(`### 1. 검증
${VERIFICATION_TABLE}
아래는 추가 확인이다.
${FAIL_ROW}`);
  assert.equal(r.status, 'fail');
  assert.ok(messages(r).includes(FINDING.FAILED));
});

test('새 형식: 빈 줄 여러 개와 표 사이 문장 뒤 실패 행도 읽는다', () => {
  const r = verdict(`### 1. 검증
${VERIFICATION_TABLE}



표 사이 설명.

${FAIL_ROW}`);
  assert.ok(messages(r).includes(FINDING.FAILED));
});

test('새 형식: 둘째 표가 다른 열 순서의 새 헤더를 쓰면 그 열 위치로 읽는다', () => {
  const r = verdict(`### 1. 검증
${VERIFICATION_TABLE}

| 변경 종류 | 결과 | 케이스 | 검증 환경 | 증적 |
|---|---|---|---|---|
| UI | 실패 | 열 순서 | 로컬 | x |`);
  assert.ok(messages(r).includes(FINDING.FAILED));
  assert.equal(r.rows[1].case, '열 순서');
});

test('새 형식: 다른 헤더 표 뒤 행은 앞 표의 열로 읽지 않고 읽지 못한 행으로 올린다', () => {
  const r = verdict(`### 1. 검증
${VERIFICATION_TABLE}

| 규칙 | 판정 | 근거 |
|---|---|---|
| UI | 실패 | x |`);
  assert.ok(unread(r));
  assert.deepEqual(r.rows.map((row) => row.case), ['카드']);
});

test('새 형식: 헤더 없이 놓인 표 행은 읽지 못한 행으로 올린다', () => {
  const r = verdict(`### 1. 검증
${FAIL_ROW}
${VERIFICATION_TABLE}`);
  assert.ok(unread(r));
});

test('새 형식: 변경 종류 칸이 빈 행은 버리지 않는다', () => {
  const r = verdict(`### 1. 검증
${VERIFICATION_TABLE}
|  | 빈 종류 | 로컬 | 실패 | x |`);
  assert.ok(unread(r));
});

test('새 형식: 앞 파이프 없는 표 행도 버리지 않는다', () => {
  const r = verdict(`### 1. 검증
${VERIFICATION_TABLE}
UI | 파이프 없음 | 로컬 | 실패 | x`);
  assert.ok(messages(r).includes(FINDING.FAILED));
});

test('새 형식: details 안 표만 제외하고 밖의 행은 읽는다', () => {
  const r = verdict(`### 1. 검증
${VERIFICATION_TABLE}

<details>
<summary>접힘</summary>

${HEADER}
| DB | 접힌 행 | 로컬 | 실패 | x |

</details>

${HEADER}
${FAIL_ROW}`);
  assert.deepEqual(r.rows.map((row) => row.case), ['카드', '숨은 행']);
  assert.ok(messages(r).includes(FINDING.FAILED));
  assert.ok(!unread(r));
});

test('새 형식: details 안 표는 열 구조가 달라도 읽지 못한 행으로 올리지 않는다', () => {
  const r = verdict(`### 1. 검증
${VERIFICATION_TABLE}

<details>
<summary>판정표</summary>

| 규칙 | 판정 | 근거 |
|---|---|---|
| 구조 | 통과 | x |

</details>`);
  assert.equal(r.status, 'pass');
});

test('새 형식: 검증 영역 밖(다음 소제목 뒤)의 표는 영역이 아니다', () => {
  const r = verdict(`### 1. 검증
${VERIFICATION_TABLE}

### 부록
| 규칙 | 판정 | 근거 |
|---|---|---|
| 구조 | 통과 | x |`);
  assert.equal(r.status, 'pass');
});

test('새 형식: 평문 ## 증적에서도 둘째 표와 설명 줄 뒤 행을 읽는다', () => {
  const second = verdict(`${VERIFICATION_TABLE}

${HEADER}
${FAIL_ROW}`);
  assert.ok(messages(second).includes(FINDING.FAILED));
  const prose = verdict(`${VERIFICATION_TABLE}
설명.
${FAIL_ROW}`);
  assert.ok(messages(prose).includes(FINDING.FAILED));
});

test('옛 형식: 표 뒤 둘째 표와 다른 헤더 표 행도 버리지 않는다', () => {
  const second = judge({ body: table(row('UI', '통과', 'abcdef1', '![390](u)'), '', '| 변경 종류 | 검증 환경 | 결과 | 검증 SHA | 증적 |', '|---|---|---|---|---|', row('UI', '실패', 'abcdef1', 'x')), headSha: HEAD, files: UI_FILES });
  assert.ok(messages(second).includes(FINDING.FAILED));
  const other = judge({ body: table(row('UI', '통과', 'abcdef1', '![390](u)'), '', '| 규칙 | 판정 |', '|---|---|', '| 구조 | 통과 |'), headSha: HEAD, files: UI_FILES });
  assert.ok(unread(other));
});

test('새 형식: 검증 소제목 아래 표가 없으면 뒤 소제목의 표를 읽지 않는다', () => {
  const body = `## 왜 했는지
- 검증 표가 빠졌다.

## 증적
### 1. 검증
### 부록
| 변경 종류 | 케이스 | 검증 환경 | 결과 | 증적 |
|---|---|---|---|---|
| UI | 뒤 소제목 표 | 로컬 | 통과 | ![390](u) |

검증 SHA: abcdef1
컨벤션 2개 중 통과 2, 대상 없음 0, 위반 0, 기준선 23→23

### 2. 독립 리뷰
| 렌즈 | 발견 | 처리 |
|---|---|---|
| 동작 불변 | 없음 | - |
| 타입 | 없음 | - |
| 에러 핸들링 법과 테스트 영역 법 | 없음 | - |
| 테스트 품질 | 없음 | - |
| 단순성 | 없음 | - |

검토 SHA: abcdef1

### 3. 증명하지 못한 것
- 없음
`;
  const r = judge({ body, headSha: HEAD, files: UI_FILES });
  assert.ok(messages(r).includes(FINDING.NO_TABLE));
  assert.deepEqual(r.rows, []);
});

test('새 형식: 번호 없는 검증 소제목도 읽는다', () => {
  const body = newFormatBody('- 번호를 빼고 쓴 소제목이다.', `### 검증\n${VERIFICATION_TABLE}`);
  const r = judge({ body, headSha: HEAD, files: UI_FILES });
  assert.equal(r.status, 'pass');
  assert.deepEqual(r.rows.map((row) => row.kind), ['UI']);
});

test('새 형식: 소제목 번호가 어긋나거나 다른 소제목이 앞에 있어도 첫 표를 읽는다', () => {
  const typo = judge({ body: newFormatBody('- 번호 오타.', `### 1) 검증\n${VERIFICATION_TABLE}`), headSha: HEAD, files: UI_FILES });
  assert.equal(typo.status, 'pass');
  assert.deepEqual(typo.rows.map((row) => row.kind), ['UI']);
  const plain = judge({ body: newFormatBody('- 다른 소제목.', `### 참고\n${VERIFICATION_TABLE}`), headSha: HEAD, files: UI_FILES });
  assert.equal(plain.status, 'pass');
  assert.deepEqual(plain.rows.map((row) => row.kind), ['UI']);
});

test('새 형식: 표 행이 본문 끝이어도 판정기가 던지지 않는다', () => {
  const body = `## 증적
### 1. 검증
| 변경 종류 | 케이스 | 검증 환경 | 결과 | 증적 |
|---|---|---|---|---|
| UI | 카드 | 로컬 | 통과 | ![390](u) |`;
  const r = judge({ body, headSha: HEAD, files: UI_FILES });
  assert.equal(r.status, 'fail');
  assert.ok(messages(r).includes(FINDING.NO_UNPROVEN));
});

test('stripDetails: 0번 칸 블록만 걷고 표 셀·문장 속·코드 펜스 안 details는 남긴다', () => {
  assert.equal(stripDetails('a\n<details>\nx\n</details>\nb'), 'a\n\nb');
  assert.equal(stripDetails('- <details>\n- x\n</details>\nok'), '- <details>\n- x\n</details>\nok');
  assert.equal(stripDetails('| UI | c | e | 통과 | <details><summary>x</summary>l</details> |'), '| UI | c | e | 통과 | <details><summary>x</summary>l</details> |');
  assert.equal(stripDetails('| UI | c | e | 통과 | <details>\nlog\n</details> |\nok'), '| UI | c | e | 통과 | <details>\nlog\n</details> |\nok');
  assert.equal(stripDetails('설명 `<details>` 언급\n| a |\n</details>'), '설명 `<details>` 언급\n| a |\n</details>');
  assert.equal(stripDetails('<details>x</details>\nok'), '\nok');
  assert.equal(stripDetails('<details>\nunclosed'), '<details>\nunclosed');
  assert.equal(stripDetails('<details>\na\n</details>\nok\n<details>\nb\n</details>'), '\nok\n');
  assert.equal(stripDetails('| UI | c | e | 통과 | <details><summary>x</summary>l</details> |\n<details>\nlog\n</details>\nok'), '| UI | c | e | 통과 | <details><summary>x</summary>l</details> |\n\nok');
});

const FENCE = '```';
const bodyOf = (verification) => verdict(`### 1. 검증\n${verification}`);
const failed = (r) => messages(r).includes(FINDING.FAILED);

test('버려져 pass 나는 경로: 본문 속 details 언급이 뒤 표를 삼키지 않는다', () => {
  const r = bodyOf(`${VERIFICATION_TABLE}
판정표는 \`<details>\` 안에 둔다.

${HEADER}
${FAIL_ROW}

<details>
<summary>로그</summary>
x
</details>`);
  assert.ok(failed(r));
});

test('버려져 pass 나는 경로: 표 셀에서 연 여러 줄 details가 뒤 행을 삼키지 않는다', () => {
  const r = bodyOf(`${HEADER}
| UI | 카드 | 로컬 | 통과 | ![390](u) <details><summary>로그</summary>
${FAIL_ROW}
</details>`);
  assert.ok(failed(r) || unread(r));
});

test('버려져 pass 나는 경로: 코드 펜스 안 ### 줄이 영역을 끊지 않는다', () => {
  const r = bodyOf(`${VERIFICATION_TABLE}
${FENCE}
### 로그
${FENCE}

${HEADER}
${FAIL_ROW}`);
  assert.ok(failed(r));
});

test('버려져 pass 나는 경로: 검증 소제목이 또 나와도 영역이 이어진다', () => {
  const r = bodyOf(`${VERIFICATION_TABLE}
### 1. 검증
${HEADER}
${FAIL_ROW}`);
  assert.ok(failed(r));
});

test('버려져 pass 나는 경로: 인용 블록 안 표 행도 읽는다', () => {
  const r = bodyOf(`${VERIFICATION_TABLE}

> ${HEADER.split('\n')[0]}
> ${HEADER.split('\n')[1]}
> ${FAIL_ROW}`);
  assert.ok(failed(r));
});

test('버려져 pass 나는 경로: 같은 이름 열이 둘이면 읽지 못한 행으로 올린다', () => {
  const r = bodyOf(`| 변경 종류 | 케이스 | 검증 환경 | 결과 | 증적 | 결과 |
|---|---|---|---|---|---|
| UI | 카드 | 로컬 | 실패 | ![390](u) | 통과 |`);
  assert.ok(unread(r));
});

test('버려져 pass 나는 경로: 소제목 없는 증적에서 독립 리뷰 아래 검증 표를 올린다', () => {
  const r = judge({
    body: `## 왜 했는지
- x

## 증적
${VERIFICATION_TABLE}

### 2. 독립 리뷰
| 렌즈 | 발견 | 처리 |
|---|---|---|
| 동작 불변 | 없음 | - |
| 타입 | 없음 | - |
| 에러 핸들링 법과 테스트 영역 법 | 없음 | - |
| 테스트 품질 | 없음 | - |
| 단순성 | 없음 | - |

${HEADER}
${FAIL_ROW}

검토 SHA: abcdef1

### 3. 증명하지 못한 것
- 없음

검증 SHA: abcdef1
컨벤션 2개 중 통과 2, 대상 없음 0, 위반 0, 기준선 23→23
`, headSha: HEAD, files: UI_FILES });
  assert.equal(r.status, 'fail');
  assert.ok(unread(r));
});

test('버려져 pass 나는 경로: 닫히지 않은 주석이 뒤 표를 지우지 않는다', () => {
  const r = bodyOf(`${VERIFICATION_TABLE}
메모 <!-- 여기는 글자

${HEADER}
${FAIL_ROW}`);
  assert.ok(failed(r));
});

test('옛 형식: details를 걷지 않으므로 앞의 판정표는 읽지 못한 행으로 올린다(조용히 pass 아님)', () => {
  const r = judge({ body: table('<details>', '', '| 규칙 | 판정 |', '|---|---|', '| 구조 | 통과 |', '</details>', '', '| 변경 종류 | 검증 환경 | 결과 | 검증 SHA | 증적 |', '|---|---|---|---|---|', row('UI', '통과', 'abcdef1', '![390](u)')), headSha: HEAD, files: UI_FILES });
  assert.equal(r.status, 'fail');
  assert.ok(unread(r));
});

test('버려져 pass 나는 경로: 코드 펜스 안 details가 실제 행을 삼키지 않는다', () => {
  const r = bodyOf(`${HEADER}
| UI | 카드 | 로컬 | 통과 | ![390](u) |

${FENCE}
<details>
${FENCE}

${FAIL_ROW}

<details>
<summary>로그</summary>
l
</details>`);
  assert.ok(failed(r));
});

test('버려져 pass 나는 경로: 펜스는 같은 문자와 충분한 길이로만 닫힌다', () => {
  const nested = bodyOf(`${VERIFICATION_TABLE}
\`\`\`\`md
${FENCE}
### 2. 예시
\`\`\`\`

${HEADER}
${FAIL_ROW}`);
  assert.ok(failed(nested));
  const mixed = bodyOf(`${VERIFICATION_TABLE}
${FENCE}
~~~
### 2. 예시
~~~
${FENCE}

${HEADER}
${FAIL_ROW}`);
  assert.ok(failed(mixed));
});

test('버려져 pass 나는 경로: 들여쓰기 4칸 details는 코드라 걷지 않는다', () => {
  const r = bodyOf(`${VERIFICATION_TABLE}
    <details>

${FAIL_ROW}

<details>
<summary>로그</summary>
l
</details>`);
  assert.ok(failed(r));
});

test('버려져 pass 나는 경로: 검증 영역 밖의 검증 표는 조용히 버리지 않고 올린다', () => {
  const before = judge({ body: newFormatBody('- 앞 표.', `${HEADER}\n${FAIL_ROW}\n\n### 1. 검증\n${VERIFICATION_TABLE}`), headSha: HEAD, files: UI_FILES });
  assert.ok(unread(before));
  const after = bodyOf(`${VERIFICATION_TABLE}

### 1-1. 추가 확인
${HEADER}
${FAIL_ROW}`);
  assert.ok(unread(after));
});

test('버려져 pass 나는 경로: 목록 안에서 열린 펜스가 뒤 표를 코드로 만들지 않는다', () => {
  const r = bodyOf(`${VERIFICATION_TABLE}

### 1-1. 메모
- 메모
  ${FENCE}

${HEADER}
${FAIL_ROW}`);
  assert.ok(unread(r));
});

test('버려져 pass 나는 경로: 인용 안 펜스 속 details가 실제 행을 삼키지 않는다', () => {
  const r = bodyOf(`> ${FENCE}
> <details>
> ${FENCE}

${HEADER}
${FAIL_ROW}

<details><summary>l</summary>x</details>`);
  assert.ok(failed(r));
});

test('버려져 pass 나는 경로: 영역 밖 인용 표와 파이프 없는 표도 올린다', () => {
  const quoted = bodyOf(`${VERIFICATION_TABLE}

### 1-1. 추가
> ${HEADER.split('\n')[0]}
> ${HEADER.split('\n')[1]}
> ${FAIL_ROW}`);
  assert.ok(unread(quoted));
  const bare = bodyOf(`${VERIFICATION_TABLE}

### 1-1. 추가
변경 종류 | 케이스 | 검증 환경 | 결과 | 증적
---|---|---|---|---
UI | 숨은 행 | 로컬 | 실패 | x`);
  assert.ok(unread(bare));
});

test('stripDetails: 줄 수가 많아도 오래 걸리지 않는다', () => {
  const start = Date.now();
  stripDetails('줄\n'.repeat(60000));
  assert.ok(Date.now() - start < 3000);
});

const DETAILS_AFTER = '<details><summary>l</summary>x</details>';
const guarded = (mid) => bodyOf(`${VERIFICATION_TABLE}

${mid}

${HEADER}
${FAIL_ROW}

${DETAILS_AFTER}`);

test('버려져 pass 나는 경로: 목록 표시가 붙은 펜스 속 details가 행을 삼키지 않는다', () => {
  assert.ok(failed(guarded(`- ${FENCE}\n  <details>\n  ${FENCE}`)));
  assert.ok(failed(guarded(`1. ${FENCE}\n  <details>\n  ${FENCE}`)));
});

test('버려져 pass 나는 경로: 인용이나 목록이 끝나며 닫히는 펜스와 details에 상태가 어긋나지 않는다', () => {
  assert.ok(failed(guarded(`> ${FENCE}\n\n${FENCE}\n<details>\n${FENCE}`)));
  assert.ok(failed(guarded('> <details>')));
  assert.ok(failed(guarded('- <details>')));
});

test('버려져 pass 나는 경로: 독립 리뷰 아래 파이프 없는 구분선 표도 올린다', () => {
  const r = judge({
    body: newFormatBody('- 리뷰 아래 표.', `### 1. 검증\n${VERIFICATION_TABLE}`).replace('### 3. 증명하지 못한 것', `| 변경 종류 | 케이스 | 검증 환경 | 결과 | 증적 |
---|---|---|---|---
${FAIL_ROW}

### 3. 증명하지 못한 것`),
    headSha: HEAD, files: UI_FILES });
  assert.ok(unread(r));
});

test('새 형식: 영역 밖 펜스 안 예시 표도 검증 표로 보고 올린다(읽지 못한 것을 버리느니 더 올리는 쪽)', () => {
  const r = bodyOf(`${VERIFICATION_TABLE}

### 1-1. 템플릿 예시
${FENCE}md
${HEADER}
| UI | 예시 | 로컬 | 통과 | x |
${FENCE}`);
  assert.ok(unread(r));
});

const hiddenCase = (before) => bodyOf(`${VERIFICATION_TABLE}

${before}

${HEADER}
${FAIL_ROW}

</details>`);

test('버려져 pass 나는 경로: 펜스 상태가 어긋나 걷힌 실패 행은 위반으로 올린다', () => {
  const listCloser = hiddenCase(`- ${FENCE}\n  x\n  ${FENCE}\n${FENCE}\n<details>\n${FENCE}`);
  assert.ok(messages(listCloser).includes(FINDING.HIDDEN_FAILURE));
  const htmlBlock = hiddenCase(`<div>\n${FENCE}\n</div>\n\n${FENCE}\n<details>\n${FENCE}`);
  assert.ok(messages(htmlBlock).includes(FINDING.HIDDEN_FAILURE));
  const noBlank = hiddenCase(`<details>\n${FENCE}\n</details>\n\n${FENCE}\n<details>\n${FENCE}`);
  assert.ok(messages(noBlank).includes(FINDING.HIDDEN_FAILURE));
});

test('버려져 pass 나는 경로: HTML 조상 태그가 닫는 details 뒤 실패 행도 위반으로 올린다', () => {
  const r = hiddenCase('<div>\n\n<details>\n\n</div>');
  assert.ok(messages(r).includes(FINDING.HIDDEN_FAILURE));
});

test('버려져 pass 나는 경로: details가 아닌 태그는 걷지 않는다', () => {
  const r = hiddenCase('<details-x>');
  assert.ok(failed(r));
});

test('새 형식: 접힌 블록 안 통과 행은 위반이 아니다', () => {
  const r = bodyOf(`${VERIFICATION_TABLE}

<details>
<summary>접힘</summary>

${HEADER}
| DB | 접힌 행 | 로컬 | 통과 | x |

</details>`);
  assert.equal(r.status, 'pass');
});

const hiddenAfter = (row) => bodyOf(`${VERIFICATION_TABLE}

- ${FENCE}
  x
  ${FENCE}
${FENCE}
<details>
${FENCE}

${HEADER}
${row}

</details>`);

test('버려져 pass 나는 경로: 걷힌 곳의 잘못된 결과·증적 없는 통과·읽지 못한 실패 행도 올린다', () => {
  for (const row of ['| UI | 숨은 | 로컬 | **실패** | x |', '| UI | 숨은 | 로컬 | 통과 |  |', '| 종류 | 숨은 | 로컬 | 실패 | x |', '|  | 숨은 | 로컬 | 실패 | x |', '|  | 숨은 | 로컬 | **실패** | x |']) {
    assert.ok(messages(hiddenAfter(row)).includes(FINDING.HIDDEN_FAILURE), row);
  }
});

test('버려져 pass 나는 경로: 접힌 블록 안 소제목이 영역 끝을 옮겨도 걷힌 실패 행을 올린다', () => {
  const r = bodyOf(`${VERIFICATION_TABLE}

<details>
### 로그
</details>

- ${FENCE}
  x
  ${FENCE}
${FENCE}
<details>
${FENCE}

${HEADER}
${FAIL_ROW}

</details>`);
  assert.ok(messages(r).includes(FINDING.HIDDEN_FAILURE));
});

test('새 형식: 접힌 판정표는 걷혀도 위반이 아니다', () => {
  const r = bodyOf(`${VERIFICATION_TABLE}

<details>
<summary>판정표</summary>

| 규칙 | 판정 | 근거 |
|---|---|---|
| 구조 | 통과 | x |

</details>`);
  assert.equal(r.status, 'pass');
});

test('버려져 pass 나는 경로: 다른 곳의 이상한 행이 걷힌 실패 행과 상쇄되지 않는다', () => {
  const r = bodyOf(`${VERIFICATION_TABLE}

- ${FENCE}
  x
  ${FENCE}
${FENCE}
<details>
${FENCE}

${HEADER}
${FAIL_ROW}

| 컨벤션 | 판정 |
|---|---|
| 구조 | 준수 |

</details>

### 4. 메모
| a | b | c | 보류 | e |`);
  assert.ok(messages(r).includes(FINDING.HIDDEN_FAILURE));
});

test('버려져 pass 나는 경로: 닫는 details 뒤에 글자가 붙은 줄의 실패 행도 올린다', () => {
  const tail = `${HEADER}\n| UI | 숨은 | 로컬 | 실패 | x |</details>x`;
  const withDiv = bodyOf(`${VERIFICATION_TABLE}\n\n<div>\n\n<details>\n\n</div>\n\n${tail}`);
  assert.ok(messages(withDiv).includes(FINDING.HIDDEN_FAILURE));
  const plainBlock = bodyOf(`${VERIFICATION_TABLE}\n\n<details>\n\n${tail}`);
  assert.ok(messages(plainBlock).includes(FINDING.HIDDEN_FAILURE));
});

const hiddenOnly = (row, page = true) => judge({
  body: newFormatBody('- 걷힌 곳의 행.', `### 1. 검증\n${VERIFICATION_TABLE}\n\n<div>\n\n<details>\n\n</div>\n\n${HEADER}\n${row}\n\n</details>`).replace(page ? '' : '검증 SHA: abcdef1\n', ''),
  headSha: HEAD, files: UI_FILES });

test('버려져 pass 나는 경로: 걷힌 곳의 사유 없는 생략·케이스 없는 행·SHA 없는 통과도 올린다', () => {
  for (const row of ['| 로직 | 숨은 | 로컬 | 생략 |  |', '| 로직 |  | 로컬 | 통과 | x |']) {
    assert.ok(messages(hiddenOnly(row)).includes(FINDING.HIDDEN_FAILURE), row);
  }
  assert.ok(messages(hiddenOnly('| 로직 | 숨은 | 로컬 | 통과 | x |', false)).includes(FINDING.HIDDEN_FAILURE));
});

test('재량 판단 행의 결과 값이 틀리면 재량 판단으로 기록하지 않는다', () => {
  const r = judge({ body: table('| 네이티브 OS | 로컬 | 미완 | abcdef1 | x |'.replace('로컬', '재량 판단: 이유')), headSha: HEAD, files: UI_FILES });
  assert.deepEqual(r.discretions, []);
});

test('버려져 pass 나는 경로: 공백이 낀 닫는 태그도 details를 닫는다', () => {
  const r = bodyOf(`${VERIFICATION_TABLE}\n\n<details>\nlog\n</details >\n\n${HEADER}\n| 로직 | 숨은 | 로컬 | 생략 |  |\n\n<details>x</details>`);
  assert.ok(messages(r).includes(FINDING.NO_REASON));
});
