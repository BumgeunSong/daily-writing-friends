#!/usr/bin/env node
// Sentry 이슈가 자동 수정 대상인지 LLM 없이 판정한다. PASS는 exit 0, FAIL은 exit 2.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const ORG = 'bumgeun-song';
const BASE_URL = 'https://us.sentry.io';
const here = dirname(fileURLToPath(import.meta.url));

export function loadCriteria(path = join(here, 'criteria.json')) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

const tagValue = (event, key) =>
  (event?.tags ?? []).find((t) => (Array.isArray(t) ? t[0] : t.key) === key)?.value ??
  (event?.tags ?? []).find((t) => Array.isArray(t) && t[0] === key)?.[1];

const entryData = (event, type) => (event?.entries ?? []).find((e) => e.type === type)?.data;

/** 오래된 프레임이 앞에 오는 Sentry 순서를 뒤집어 최상단부터 in-app 프레임만 뽑는다. */
export function topInAppFrames(event, limit = 5) {
  const values = entryData(event, 'exception')?.values ?? [];
  const frames = values.flatMap((v) => v.stacktrace?.frames ?? []);
  return frames
    .filter((f) => f.inApp ?? f.in_app)
    .reverse()
    .slice(0, limit)
    .map((f) => ({
      file: f.filename || f.absPath || f.abs_path || '?',
      line: f.lineNo ?? f.lineno ?? null,
      fn: f.function ?? null,
    }));
}

/** 요청 breadcrumb은 `METHOD url status`로, 그 외는 message 또는 data를 한 줄로 줄인다. */
function breadcrumbText(b, maxLen) {
  const d = b.data;
  const text =
    b.message ??
    (d?.url ? [d.method, d.url, d.status_code].filter((x) => x != null).join(' ') : d ? JSON.stringify(d) : null);
  return text && text.length > maxLen ? `${text.slice(0, maxLen)}…` : text;
}

export function breadcrumbsTail(event, n = 5, maxLen = 300) {
  const values = entryData(event, 'breadcrumbs')?.values ?? [];
  return values.slice(-n).map((b) => ({
    category: b.category ?? null,
    level: b.level ?? null,
    message: breadcrumbText(b, maxLen),
  }));
}

function eventUrl(event) {
  return entryData(event, 'request')?.url ?? event?.request?.url ?? tagValue(event, 'url') ?? '';
}

const anyMatch = (patterns, haystack) =>
  patterns.find((p) => new RegExp(p, 'i').test(haystack)) ?? null;

/** 순수 판정 함수. fetch 없이 fixture로 테스트한다. */
export function decide(issue, event, criteria, now = new Date()) {
  const c = criteria.check;
  const results = {};

  const ageDays = (now - new Date(issue.lastSeen)) / 86_400_000;
  results.recent = { pass: ageDays <= c.maxAgeDays, value: `${ageDays.toFixed(1)}d ago`, limit: `<= ${c.maxAgeDays}d` };

  results.status = { pass: issue.status === c.requiredStatus, value: issue.status, limit: c.requiredStatus };

  const userCount = Number(issue.userCount ?? 0);
  const transaction = tagValue(event, 'transaction') ?? event?.transaction ?? '';
  const url = eventUrl(event);
  const flowText = `${issue.culprit ?? ''} ${transaction} ${url}`;
  const coreHit = anyMatch(c.coreFlowPatterns, flowText);
  results.impact = {
    pass: userCount >= c.minUserCount || coreHit !== null,
    value: { userCount, coreFlowMatch: coreHit },
    limit: `userCount >= ${c.minUserCount} or core flow`,
  };

  const environment = tagValue(event, 'environment') ?? event?.environment ?? null;
  results.environment = { pass: environment === c.requiredEnvironment, value: environment, limit: c.requiredEnvironment };

  const frames = topInAppFrames(event, c.topFramesToShow);
  const top = frames[0]?.file ?? '';
  results.appFrame = {
    pass: Boolean(top) && new RegExp(c.appFramePattern).test(top) && !new RegExp(c.thirdPartyFramePattern, 'i').test(top),
    value: top || null,
    limit: 'top in-app frame under apps/web/src',
  };

  const testText = `${issue.culprit ?? ''} ${transaction} ${url}`;
  const testHit = anyMatch(c.testTrafficPatterns, testText);
  results.notTestTraffic = { pass: testHit === null, value: testHit, limit: 'no test traffic pattern' };

  const verdict = Object.values(results).every((r) => r.pass) ? 'PASS' : 'FAIL';
  return {
    verdict,
    criteria: results,
    evidence: {
      shortId: issue.shortId,
      title: issue.title,
      culprit: issue.culprit,
      count: issue.count,
      userCount: issue.userCount,
      firstSeen: issue.firstSeen,
      lastSeen: issue.lastSeen,
      permalink: issue.permalink,
      url,
      topInAppFrames: frames,
      breadcrumbsTail: breadcrumbsTail(event, c.breadcrumbsTail, c.breadcrumbMaxLength),
    },
  };
}

export function readToken(env = process.env, envFile = resolve(here, '../../.env')) {
  if (env.SENTRY_AUTH_TOKEN) return env.SENTRY_AUTH_TOKEN;
  if (!existsSync(envFile)) return null;
  const line = readFileSync(envFile, 'utf8')
    .split('\n')
    .find((l) => l.startsWith('SENTRY_AUTH_TOKEN='));
  const value = line?.slice('SENTRY_AUTH_TOKEN='.length).trim().replace(/^['"]|['"]$/g, '');
  return value && !value.startsWith('your_') ? value : null;
}

async function sentryGet(path, token) {
  const res = await fetch(`${BASE_URL}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Sentry API ${res.status} for ${path}`);
  return res.json();
}

export async function fetchIssueAndEvent(shortId, token) {
  const issue = await sentryGet(`/api/0/organizations/${ORG}/issues/${encodeURIComponent(shortId)}/`, token);
  const event = await sentryGet(`/api/0/organizations/${ORG}/issues/${issue.id}/events/latest/`, token);
  return { issue, event };
}

async function main() {
  const shortId = process.argv[2];
  if (!shortId) {
    console.error('usage: node scripts/sentry-autofix/check-issue.mjs <SHORT-ID>  (e.g. DAILY-WRITING-FRIENDS-S0)');
    process.exit(1);
  }
  const token = readToken();
  if (!token) {
    console.error('SENTRY_AUTH_TOKEN 이 없다. 환경변수 또는 repo 루트 .env 에 설정한다 (event:read 스코프, 로컬 전용).');
    process.exit(1);
  }
  const { issue, event } = await fetchIssueAndEvent(shortId, token);
  const result = decide(issue, event, loadCriteria());
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.verdict === 'PASS' ? 0 : 2);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(String(e.message ?? e).replace(/Bearer\s+\S+/g, 'Bearer ***'));
    process.exit(1);
  });
}
