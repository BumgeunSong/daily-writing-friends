// PR 본문의 증적 표를 판정한다. 순수 함수. 결정적.
// 타당성은 판정하지 않는다. 형식, 사유 유무, 검증 SHA만 본다.
// 본문은 두 형식을 받는다. 옛 형식은 `## 검증`, 새 형식은 `## 증적`이다. 열린 PR이 옛 형식으로 남아 있어서 둘 다 읽는다.
import { classifyPr, KINDS, NATIVE_OS_KIND } from './classify.mjs';
import { clean, fencedLineFlags, shaMatchesHead, splitRow, stripDetails } from './markdown.mjs';
import { judgeReview, splitReview } from './review.mjs';
import { judgeTestEvidence } from './test-evidence.mjs';
import { judgeCommitTrailers } from './commit-trailers.mjs';

export const REVIEW_KIND = '독립 리뷰';
export const RESULTS = ['통과', '실패', '해당 없음', '생략'];
const NEEDS_REASON = new Set(['해당 없음', '생략']);
const NEEDS_SHA = new Set(['통과', '실패']);

export const FINDING = {
  NO_SECTION: '`## 증적` 섹션 없음 (옛 형식은 `## 검증`)',
  NO_TABLE: '증적 표 없음',
  HIDDEN_FAILURE: '접힌 `<details>` 블록으로 걷은 본문 안에 `실패`나 잘못된 결과의 행이 있음 (접히지 않은 표로 옮기거나 블록 경계를 확인)',
  UNREAD_ROW: '검증 영역 안에 읽지 못한 표 행이 있음 (알려진 헤더가 없거나 변경 종류 칸이 빔)',
  NO_UNPROVEN: '`증명하지 못한 것` 항목 없음',
  NO_WHY: '`## 왜 했는지` 섹션이 없거나 비어 있음',
  TOO_LONG: '본문이 30줄을 넘음 (`details` 블록과 빈 줄은 뺀 줄 수)',
  NO_CASE: '새 형식 표의 `케이스` 칸이 비어 있음',
  NO_CONVENTION: '컨벤션 요약 줄 없음',
  BAD_RESULT: '결과 값이 `통과` `실패` `해당 없음` `생략` 중 하나가 아님',
  NO_REASON: '`해당 없음`과 `생략`에는 사유 한 줄이 필요함',
  NO_EVIDENCE: '증적이 비어 있음',
  BAD_SHA: '검증 SHA가 없거나 형식이 틀림',
  STALE_SHA: '검증 뒤 코드 바뀜',
  FAILED: '검증 결과가 실패',
  MISSING_KIND: '필수 변경 종류 행 없음',
  NATIVE_NO_SKIP: '`네이티브 OS`는 `생략`할 수 없음. 오탐이면 `해당 없음`과 사유로 쓴다',
  NATIVE_NO_ANDROID: '`네이티브 OS` 증적에 Android 에뮬레이터 Chrome 결과가 없음',
  NATIVE_NO_IOS: '`네이티브 OS` 증적에 iOS 시뮬레이터 Safari 결과가 없음',
  NATIVE_NO_MEDIA: '`네이티브 OS` 증적에 스크린샷이나 영상이 없음',
  NO_DEVICE_LINE: '`실기기 수동 확인 필요:` 줄 없음',
  NO_DISCRETION_REASON: '`재량 판단:` 뒤에 이유 한 줄이 필요함',
};

const MEDIA_EVIDENCE = /!\[|<img\b|<video\b|user-attachments|\.(png|jpe?g|gif|webp|mp4|mov|webm)\b/i;
const DISCRETION_MARK = /^재량 판단\s*:/;
const DISCRETION_REASON = /^재량 판단\s*:\s*(\S.*)$/;
const UNPROVEN_HEADING = /^###\s+(?:\d+\.\s*)?증명하지 못한 것\s*$/m;
const UNPROVEN_LINE = /^\s*[-*]?\s*증명하지 못한 것\s*:/m;
const SHA_LINE = /^\s*[-*]?\s*검증 SHA\s*:\s*`?([0-9a-fA-F]{7,40})`?\s*$/m;
const VERIFICATION_HEADING = /^###\s+(?:\d+\.\s*)?검증\s*$/;
const MISPLACED_HEADER = /^[\s>]*\|?\s*`?변경 종류`?\s*\|/m;
const SUBSECTION_HEADING = /^###\s/;
export const MAX_BODY_LINES = 30;
const COLUMN_BY_HEADER = { '변경 종류': 'kind', '케이스': 'case', '검증 환경': 'env', '결과': 'result', '검증 SHA': 'sha', '증적': 'evidence' };
const SEPARATOR_CELL = /^:?-{2,}:?$/;
const DEVICE_LINE = /^\s*[-*]?\s*실기기 수동 확인 필요\s*:\s*\S/m;

/**
 * 재량 판단 행: 기준 목록은 안 걸렸지만 verifier가 OS 기능이 얽혔다고 보고 모바일 검증을 한 행.
 * 검증 환경 칸이 `재량 판단: <이유>`로 시작한다. 판정기는 표시만 하고 미충족으로 보지 않는다.
 * 목록에 걸린 PR에서는 이 표기가 요건을 풀어 주지 않는다.
 */
const isDiscretion = (row, listed) => row.kind === NATIVE_OS_KIND && !listed && DISCRETION_MARK.test(row.env);

/** 모바일 증적 요건. 양쪽 플랫폼 이름과 미디어 흔적만 본다. 시나리오의 타당성은 보지 않는다. */
function nativeOsEvidenceFindings(row) {
  const found = [];
  if (!/\bAndroid\b/i.test(row.evidence)) found.push(FINDING.NATIVE_NO_ANDROID);
  if (!/\biOS\b/i.test(row.evidence)) found.push(FINDING.NATIVE_NO_IOS);
  if (!MEDIA_EVIDENCE.test(row.evidence)) found.push(FINDING.NATIVE_NO_MEDIA);
  return found;
}

// 정규식 치환 대신 indexOf로 걷는다. 줄 맨 앞에서 연 닫히지 않은 주석은 끝까지 주석이다. 문장 중간에서 연 것은 GitHub가 글자로 보여 주므로 지우지 않는다.
const startsLine = (s, at) => !s.slice(s.lastIndexOf('\n', at - 1) + 1, at).trim();

function stripComments(s) {
  let out = '';
  let i = 0;
  while (i < s.length) {
    const open = s.indexOf('<!--', i);
    if (open === -1) return out + s.slice(i);
    out += s.slice(i, open);
    const close = s.indexOf('-->', open + 4);
    if (close === -1) return startsLine(s, open) ? out : out + s.slice(open);
    i = close + 3;
  }
  return out;
}

/** 증적 섹션 본문. 하위 `###`는 포함한다. 새 형식(`## 증적`)이 옛 형식(`## 검증`)보다 먼저다. 없으면 null. */
export function extractSection(body) {
  const lines = stripComments(body).split(/\r?\n/);
  const findStart = (title) => lines.findIndex((l) => new RegExp(`^##\\s+${title}\\s*$`).test(l));
  const newStart = findStart('증적');
  const start = newStart === -1 ? findStart('검증') : newStart;
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+(?!#)/.test(lines[i])) { end = i; break; }
  }
  return { text: lines.slice(start + 1, end).join('\n'), format: newStart === -1 ? 'old' : 'new' };
}

const UNESCAPED_PIPE = /(?<!\\)\|/;
const isSeparatorLine = (line) => !!line && UNESCAPED_PIPE.test(line) && SEPARATOR_CELL.test(splitRow(line)[0] ?? '');

/**
 * 표 행 파싱. 열 위치는 헤더 이름으로 정한다. 구분선은 건너뛴다.
 * 읽지 못한 표 행은 버리지 않고 `unread`에 담는다: 알려진 헤더가 없는 행, 변경 종류 칸이 빈 행, 모르는 헤더의 표.
 * 헤더는 구분선 바로 위 행이다. 헤더마다 열 위치를 새로 정한다.
 */
export function parseRows(section) {
  const rows = [];
  const unread = [];
  const unreadAt = [];
  let columns = null;
  let hasHeader = false;
  let inTable = false;
  const text = section.split('\n').map((l) => l.replace(/^\s*(>\s*)+/, ''));
  text.forEach((line, i) => {
    const isRow = line.trim().startsWith('|') || (UNESCAPED_PIPE.test(line) && (inTable || isSeparatorLine(text[i + 1])));
    inTable = isRow;
    if (!isRow) return;
    const cells = splitRow(line);
    if (SEPARATOR_CELL.test(cells[0] ?? '')) return;
    if (isSeparatorLine(text[i + 1])) {
      const named = cells.map((c) => COLUMN_BY_HEADER[clean(c)] ?? null);
      const known = clean(cells[0]) === '변경 종류' && new Set(named.filter(Boolean)).size === named.filter(Boolean).length;
      columns = known ? named : null;
      hasHeader ||= known;
      if (!known) { unread.push(line.trim()); unreadAt.push(i); }
      return;
    }
    if (!columns) { unread.push(line.trim()); unreadAt.push(i); return; }
    const cell = Object.fromEntries(columns.map((name, j) => [name, cells[j] ?? '']));
    if (!clean(cell.kind ?? '')) { unread.push(line.trim()); unreadAt.push(i); return; }
    rows.push({
      line: i,
      kind: normalizeKind(cell.kind),
      env: clean(cell.env ?? ''),
      result: clean(cell.result ?? ''),
      sha: clean(cell.sha ?? ''),
      evidence: (cell.evidence ?? '').trim(),
      case: clean(cell.case ?? ''),
    });
  });
  return { rows, hasHeader, unread, unreadAt };
}

const plain = (cell) => clean(cell).replace(/[*_~]/g, '');

/**
 * 한 행이 판정에 걸리는 이유들. 판정 루프와 걷기 가드가 같은 규칙을 쓴다.
 * 순수 함수다. `row.sha`는 페이지 검증 SHA로 채운 값이다.
 */
function rowProblems(row, { isNewFormat, listed, headSha }) {
  const found = [];
  if (isNewFormat && !row.case) found.push(FINDING.NO_CASE);
  if (!RESULTS.includes(row.result)) return [...found, FINDING.BAD_RESULT];
  if (row.result === '실패') found.push(FINDING.FAILED);
  if (NEEDS_REASON.has(row.result) && !row.evidence) found.push(FINDING.NO_REASON);
  if (row.result === '통과' && !row.evidence) found.push(FINDING.NO_EVIDENCE);
  if (isDiscretion(row, listed)) {
    if (!DISCRETION_REASON.exec(row.env)?.[1]) found.push(FINDING.NO_DISCRETION_REASON);
  } else if (row.kind === NATIVE_OS_KIND && listed) {
    if (row.result === '생략') found.push(FINDING.NATIVE_NO_SKIP);
    if (row.result === '통과' && row.evidence) found.push(...nativeOsEvidenceFindings(row));
  }
  if (NEEDS_SHA.has(row.result)) {
    if (!/^[0-9a-fA-F]{7,40}$/.test(row.sha)) found.push(FINDING.BAD_SHA);
    else if (!shaMatchesHead(row.sha, headSha)) found.push(FINDING.STALE_SHA);
  }
  return found;
}

/** 걷힌 곳에 숨은 행이 오래된 SHA만 문제일 때는 보이는 행과 구별되지 않으므로 의심에서 뺀다. */
const isSuspect = (row, context, pageSha) => rowProblems({ ...row, sha: row.sha || pageSha }, context).some((m) => m !== FINDING.STALE_SHA);

/** 판정에 걸릴 행과 `실패` 칸이 있는데 읽지 못한 행의 줄 번호. 걷기가 컨테이너 경계를 잘못 따라가 보이는 행까지 걷었는지 잡는 데 쓴다. */
function suspectLines({ rows, unread, unreadAt }, context, pageSha) {
  const bad = rows.filter((r) => isSuspect(r, context, pageSha)).map((r) => r.line);
  const failedUnread = unreadAt.filter((_, k) => splitRow(unread[k]).some((c) => plain(c) === '실패'));
  return [...bad, ...failedUnread];
}

/** 걷기 전 본문에서 판정에 걸릴 행 중 `<details>`로 일부라도 걷힌 줄에 있던 것이 있는가. 줄 번호로 짝지어 다른 행과 상쇄되지 않는다. */
function hidesSuspect(section, { pageSha, ...context }) {
  const original = section.split('\n');
  const removed = stripDetails(section, true).split('\n').map((l, i) => l !== original[i]);
  return suspectLines(parseRows(section), context, pageSha).some((line) => removed[line]);
}

function normalizeKind(raw) {
  const squash = (text) => text.replace(/[\s/・.·]/g, '');
  return KINDS.find((kind) => squash(kind) === squash(clean(raw))) ?? clean(raw);
}

/**
 * 새 형식의 검증 영역: `### 1. 검증` 아래부터 다음 소제목 전까지. 소제목 없는 평문 `## 증적`은 섹션 전체다.
 * 영역 안에서는 `<details>` 블록만 증적이 아니다. 나머지 표 행은 모두 판정 대상이다.
 */
function verificationRegion(section, strip = true) {
  const lines = (strip ? stripDetails(section) : section).split(/\r?\n/);
  const fenced = fencedLineFlags(lines);
  const headings = lines.map((line, index) => ({ line, index })).filter(({ line, index }) => !fenced[index] && SUBSECTION_HEADING.test(line));
  const start = headings.find(({ line }) => VERIFICATION_HEADING.test(line));
  if (!start) return { text: lines.join('\n'), outside: '' };
  const end = headings.find(({ line, index }) => index > start.index && !VERIFICATION_HEADING.test(line))?.index ?? lines.length;
  const outside = lines.filter((_, i) => (i <= start.index || i >= end)).join('\n');
  return { text: lines.slice(start.index + 1, end).join('\n'), outside };
}

/** `<details>` 블록과 빈 줄을 뺀 본문 줄 수. 접힌 판정표와 로그는 읽는 부담이 아니라서 센다고 하지 않는다. */
export function countBodyLines(body) {
  const withoutDetails = stripDetails(stripComments(body));
  return withoutDetails.split(/\r?\n/).filter((l) => l.trim()).length;
}

/** `## 왜 했는지` 섹션에 글자가 있는지. 주석 안내문만 남은 빈 템플릿은 비어 있다고 본다. */
function hasWhySection(body) {
  const lines = stripComments(body).split(/\r?\n/);
  const start = lines.findIndex((l) => /^##\s+왜 했는지\s*$/.test(l));
  if (start === -1) return false;
  const next = lines.findIndex((l, i) => i > start && /^##\s+(?!#)/.test(l));
  return lines.slice(start + 1, next === -1 ? undefined : next).some((l) => l.replace(/^\s*[-*]\s*/, '').trim());
}

/**
 * @param {{ body: string, headSha: string, files: string[], author?: string, changedLines?: Record<string, string[]>, addedLines?: Record<string, string[]>, commits?: { sha: string, message: string, addedLines: Record<string, string[]> }[] }} pr
 * @returns {{ status: 'pass'|'fail'|'exempt', findings: {kind: string|null, message: string}[], shadowFindings: {kind: string, message: string}[], shadowChecked: boolean, commitsChecked: boolean, required: string[], rows: object[], omissions: {kind: string, reason: string}[], discretions: {kind: string, reason: string}[], nativeOsUsage: {path: string, id: string, label: string}[], nativeOsChecked: boolean, independentReview: {done: boolean, findings: string[]}|null }}
 */
export function judge({ body, headSha, files, author = '', changedLines, addedLines, commits }) {
  const { required, exempt, nativeOsUsage, nativeOsChecked } = classifyPr({ files, author, changedLines });
  const listed = required.includes(NATIVE_OS_KIND);
  const findings = [];
  const add = (kind, message) => findings.push({ kind, message });
  const shadowOf = (rows) => {
    const { checked, findings: evidenceFindings } = judgeTestEvidence({ addedLines, rows });
    const { checked: commitsChecked, findings: commitFindings } = judgeCommitTrailers(commits);
    return { shadowChecked: checked, commitsChecked, shadowFindings: [...evidenceFindings, ...commitFindings] };
  };
  const empty = { required, rows: [], omissions: [], discretions: [], nativeOsUsage, nativeOsChecked, independentReview: null, ...shadowOf([]) };

  if (exempt) return { status: 'exempt', findings, ...empty, shadowChecked: false, commitsChecked: false, shadowFindings: [] };

  const extracted = extractSection(body ?? '');
  if (extracted === null) {
    if (required.length === 0) return { status: 'pass', findings, ...empty };
    add(null, FINDING.NO_SECTION);
    return { status: 'fail', findings, ...empty };
  }

  const { format } = extracted;
  const isNewFormat = format === 'new';
  const { rest: section, review } = splitReview(extracted.text);
  const region = isNewFormat ? verificationRegion(section) : { text: section, outside: '' };
  const rowContext = { isNewFormat, listed, headSha };
  const { rows, hasHeader, unread } = parseRows(region.text);
  const pageSha = SHA_LINE.exec(section)?.[1] ?? '';
  if (isNewFormat && hidesSuspect(section, { ...rowContext, pageSha })) add(null, FINDING.HIDDEN_FAILURE);
  if (!hasHeader) add(null, FINDING.NO_TABLE);
  const outside = parseRows(`${review ?? ''}\n${region.outside}`);
  const misplaced = outside.hasHeader || outside.rows.length > 0 || MISPLACED_HEADER.test(`${review ?? ''}\n${region.outside}`);
  if (misplaced) add(null, `${FINDING.UNREAD_ROW}: 검증 영역 밖(독립 리뷰 아래나 다른 소제목)에 검증 표가 있음`);
  if (unread.length) add(null, `${FINDING.UNREAD_ROW}: ${unread[0]}${unread.length > 1 ? ` 외 ${unread.length - 1}개` : ''}`);
  if (!UNPROVEN_HEADING.test(section) && !UNPROVEN_LINE.test(section)) add(null, FINDING.NO_UNPROVEN);
  if (isNewFormat && !hasWhySection(body)) add(null, FINDING.NO_WHY);
  if (isNewFormat && countBodyLines(body) > MAX_BODY_LINES) add(null, FINDING.TOO_LONG);
  if (!/컨벤션\s*\d+개\s*중/.test(section)) add(null, FINDING.NO_CONVENTION);

  const omissions = [];
  const discretions = [];
  for (const parsed of rows) {
    const row = { ...parsed, sha: parsed.sha || pageSha };
    rowProblems(row, rowContext).forEach((message) => add(row.kind, message));
    if (!RESULTS.includes(row.result)) continue;
    if (row.result === '생략' && row.evidence) omissions.push({ kind: row.kind, reason: row.evidence });
    if (isDiscretion(row, listed)) {
      const reason = DISCRETION_REASON.exec(row.env)?.[1];
      if (reason) discretions.push({ kind: row.kind, reason });
    }
  }
  const independentReview = isNewFormat ? judgeReview({ review, headSha }) : null;
  independentReview?.findings.forEach((message) => add(REVIEW_KIND, message));
  if (listed && !DEVICE_LINE.test(section)) add(NATIVE_OS_KIND, FINDING.NO_DEVICE_LINE);
  for (const kind of required) {
    if (!rows.some((r) => r.kind === kind)) add(kind, FINDING.MISSING_KIND);
  }

  const shadow = isNewFormat ? shadowOf(rows) : { shadowChecked: false, commitsChecked: false, shadowFindings: [] };
  return { status: findings.length ? 'fail' : 'pass', findings, ...shadow, required, rows, omissions, discretions, nativeOsUsage, nativeOsChecked, independentReview };
}
