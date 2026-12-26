// 기준선 비교 로직. 순수 함수만 둔다.
// 기준선 형식: { "<ruleId>": { "<apps/web 기준 파일 경로>": 건수 } }

/**
 * ESLint JSON 결과를 { ruleId: { file: count } }로 모은다. 키는 정렬해 같은 입력이 같은 출력을 낸다.
 * ruleIds가 null이면 모든 메시지를 센다. 규칙 없는 메시지(파싱 오류)는 PARSE_ERROR_KEY로 모은다.
 */
export const PARSE_ERROR_KEY = '(parse-error)';

export function countViolations(eslintResults, ruleIds, cwd) {
  const counts = {};
  for (const result of eslintResults) {
    const file = result.filePath.startsWith(`${cwd}/`) ? result.filePath.slice(cwd.length + 1) : result.filePath;
    for (const message of result.messages) {
      const rule = message.ruleId ?? PARSE_ERROR_KEY;
      if (ruleIds && !ruleIds.includes(rule)) continue;
      counts[rule] ??= {};
      counts[rule][file] = (counts[rule][file] ?? 0) + 1;
    }
  }
  return sortCounts(counts);
}

export function sortCounts(counts) {
  return Object.fromEntries(
    Object.keys(counts)
      .sort()
      .map((rule) => [
        rule,
        Object.fromEntries(Object.keys(counts[rule]).sort().map((f) => [f, counts[rule][f]])),
      ]),
  );
}

/** 현재 건수를 기준선과 비교한다. 늘었거나 새로 생긴 위반은 increases, 줄었으면 decreases. */
export function compareToBaseline(baseline, current) {
  const increases = [];
  const decreases = [];
  const rules = new Set([...Object.keys(baseline), ...Object.keys(current)]);
  for (const rule of rules) {
    const allowed = baseline[rule] ?? {};
    const actual = current[rule] ?? {};
    for (const file of new Set([...Object.keys(allowed), ...Object.keys(actual)])) {
      const before = allowed[file] ?? 0;
      const after = actual[file] ?? 0;
      if (after > before) increases.push({ rule, file, before, after });
      if (after < before) decreases.push({ rule, file, before, after });
    }
  }
  return { increases, decreases };
}

export function totalOf(counts) {
  return Object.values(counts).reduce(
    (sum, files) => sum + Object.values(files).reduce((s, n) => s + n, 0),
    0,
  );
}
