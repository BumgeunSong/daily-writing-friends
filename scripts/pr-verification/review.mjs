// 독립 리뷰 표를 판정한다. 순수 함수. 했다/안 했다만 가른다. 리뷰 내용의 질은 보지 않는다.
// 필수 렌즈의 이유: docs/verification_system/legislation/review-lenses.md
import { clean, shaMatchesHead, splitRow } from './markdown.mjs';

export const REQUIRED_LENSES = ['동작 불변', '타입', '에러 핸들링 법과 테스트 영역 법', '테스트 품질', '단순성'];
const NOT_APPLICABLE = '해당 없음';

export const REVIEW_FINDING = {
  NO_TABLE: '독립 리뷰 표 없음',
  MISSING_LENS: '필수 렌즈 행 없음',
  NO_FINDING: '`발견` 칸이 비어 있음. 발견이 없으면 `없음`, 렌즈가 해당 없으면 `해당 없음`',
  NO_NA_REASON: '`해당 없음`에는 `처리` 칸에 사유 한 줄이 필요함',
  BAD_SHA: '`검토 SHA`가 없거나 형식이 틀림',
  STALE_SHA: '검토 뒤 코드 바뀜',
};

const REVIEW_HEADING = /^###\s+(?:\d+\.\s*)?독립 리뷰\s*$/;
const ANY_HEADING = /^#{2,3}\s/;
const REVIEW_SHA_LINE = /^\s*[-*]?\s*검토 SHA\s*:\s*`?([0-9a-fA-F]{7,40})`?\s*$/m;
const squash = (text) => clean(text).replace(/\s/g, '');
const belongsToReview = (line) => line.trim().startsWith('|') || REVIEW_SHA_LINE.test(line);

/** 증적 섹션을 독립 리뷰 표와 `검토 SHA` 줄, 나머지로 가른다. 소제목이 없으면 review는 null. */
export function splitReview(section) {
  const lines = section.split('\n');
  const start = lines.findIndex((l) => REVIEW_HEADING.test(l));
  if (start === -1) return { rest: section, review: null };
  const next = lines.findIndex((l, i) => i > start && ANY_HEADING.test(l));
  const end = next === -1 ? lines.length : next;
  const body = lines.slice(start + 1, end);
  return {
    rest: [...lines.slice(0, start), ...body.filter((l) => !belongsToReview(l)), ...lines.slice(end)].join('\n'),
    review: body.filter(belongsToReview).join('\n'),
  };
}

function parseReviewRows(review) {
  const rows = [];
  let inTable = false;
  for (const line of review.split('\n')) {
    if (!line.trim().startsWith('|')) continue;
    const cells = splitRow(line);
    if (/^:?-{2,}:?$/.test(cells[0] ?? '')) continue;
    if (!inTable) {
      inTable = squash(cells[0] ?? '') === '렌즈';
      continue;
    }
    rows.push({ lens: squash(cells[0] ?? ''), finding: clean(cells[1] ?? ''), action: (cells[2] ?? '').trim() });
  }
  return { rows, hasHeader: inTable };
}

/** @returns {{ done: boolean, findings: string[] }} 안 했다면 findings에 이유가 있다. */
export function judgeReview({ review, headSha }) {
  if (review === null) return { done: false, findings: [REVIEW_FINDING.NO_TABLE] };
  const { rows, hasHeader } = parseReviewRows(review);
  if (!hasHeader) return { done: false, findings: [REVIEW_FINDING.NO_TABLE] };

  const findings = [];
  for (const lens of REQUIRED_LENSES) {
    const row = rows.find((r) => r.lens === squash(lens));
    if (!row) findings.push(`${REVIEW_FINDING.MISSING_LENS}: ${lens}`);
    else if (!row.finding) findings.push(`${REVIEW_FINDING.NO_FINDING}: ${lens}`);
    else if (row.finding === NOT_APPLICABLE && !row.action) findings.push(`${REVIEW_FINDING.NO_NA_REASON}: ${lens}`);
  }

  const sha = REVIEW_SHA_LINE.exec(review)?.[1];
  if (!sha) findings.push(REVIEW_FINDING.BAD_SHA);
  else if (!shaMatchesHead(sha, headSha)) findings.push(REVIEW_FINDING.STALE_SHA);

  return { done: findings.length === 0, findings };
}
