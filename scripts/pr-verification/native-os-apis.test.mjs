import test from 'node:test';
import assert from 'node:assert/strict';
import { findNativeOsUsage, NATIVE_OS_APIS } from './native-os-apis.mjs';
import { parseChangedLines } from './diff.mjs';

const SRC = 'apps/web/src/post/hooks/useUpload.ts';
const idsOf = (line, path = SRC) => findNativeOsUsage({ [path]: [line] }).map((h) => h.id);

test('API 목록: id가 겹치지 않는다', () => {
  const ids = NATIVE_OS_APIS.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('걸리는 코드: 대표 사용 형태마다 해당 id', () => {
  const cases = [
    ["input.type = 'file';", 'file-picker'],
    ['<input type="file" multiple />', 'file-picker'],
    ["input.setAttribute('type', 'file');", 'file-picker'],
    ['await window.showOpenFilePicker()', 'file-picker'],
    ['<input capture="environment" />', 'capture'],
    ['navigator.mediaDevices.getUserMedia({ video: true })', 'media-devices'],
    ['await navigator.clipboard.writeText(url)', 'clipboard'],
    ["document.execCommand('copy')", 'clipboard'],
    ['navigator.share({ url })', 'share'],
    ['await Notification.requestPermission()', 'notification-push'],
    ['navigator.serviceWorker.register(url)', 'service-worker'],
    ['navigator.geolocation.getCurrentPosition(cb)', 'device-sensors'],
    ['new PaymentRequest(methods, details)', 'payment-auth'],
    ['await navigator.permissions.query({ name })', 'permissions'],
    ['el.requestFullscreen()', 'system-ui'],
  ];
  for (const [line, id] of cases) assert.deepEqual(idsOf(line), [id], line);
});

test('안 걸리는 코드: 일반 UI와 이름만 비슷한 코드', () => {
  const plain = [
    '<button type="submit">저장</button>',
    'Sentry.captureException(error);',
    'const capture = createCapture();',
    'const fileName = file.name;',
    'navigator.userAgent.includes("iPhone")',
    'const type = file.type;',
    'type: file.type,',
    'const x = file; // type = file 같은 설명',
    'className="flex items-center"',
  ];
  for (const line of plain) assert.deepEqual(idsOf(line), [], line);
});

test('주석 줄은 세지 않는다', () => {
  assert.deepEqual(idsOf('// navigator.clipboard 대신 execCommand를 쓴다'), []);
  assert.deepEqual(idsOf(' * getUserMedia를 부른다'), []);
});

test('테스트 파일과 웹 앱 밖 경로는 보지 않는다', () => {
  assert.deepEqual(idsOf("input.type = 'file'", 'apps/web/src/post/hooks/useUpload.test.ts'), []);
  assert.deepEqual(idsOf("input.type = 'file'", 'apps/admin/src/a.tsx'), []);
  assert.deepEqual(idsOf("input.type = 'file'", 'scripts/a.mjs'), []);
});

test('서비스 워커 같은 public 스크립트는 본다', () => {
  assert.deepEqual(idsOf('self.registration.pushManager.subscribe()', 'apps/web/public/sw.js'), ['notification-push']);
});

test('같은 파일에서 같은 API가 여러 줄이어도 한 건', () => {
  const hits = findNativeOsUsage({ [SRC]: ['navigator.share(a)', 'navigator.share(b)'] });
  assert.equal(hits.length, 1);
});

test('parseChangedLines: 추가 줄과 맥락 줄을 파일별로 뽑고 삭제 줄은 뺀다', () => {
  const diff = [
    'diff --git a/apps/web/src/a.ts b/apps/web/src/a.ts',
    '--- a/apps/web/src/a.ts',
    '+++ b/apps/web/src/a.ts',
    '@@ -1,2 +1,3 @@',
    ' keep',
    '-removed',
    '+added one',
    '+added two',
    'diff --git a/gone.ts b/gone.ts',
    '--- a/gone.ts',
    '+++ /dev/null',
    '-deleted',
  ].join('\n');
  assert.deepEqual(parseChangedLines(diff), { 'apps/web/src/a.ts': ['keep', 'added one', 'added two'] });
});

test('parseChangedLines: `++ x`를 추가한 줄을 파일 헤더로 오인하지 않는다', () => {
  const diff = [
    'diff --git a/apps/web/src/a.ts b/apps/web/src/a.ts',
    '--- a/apps/web/src/a.ts',
    '+++ b/apps/web/src/a.ts',
    '@@ -1,1 +1,2 @@',
    ' navigator.share(url);',
    '+++ x',
  ].join('\n');
  assert.deepEqual(parseChangedLines(diff), { 'apps/web/src/a.ts': ['navigator.share(url);', '++ x'] });
});

test('parseChangedLines: 따옴표로 감싼 한글 경로를 푼다', () => {
  const diff = [
    'diff --git "a/apps/web/src/\\355\\225\\234.ts" "b/apps/web/src/\\355\\225\\234.ts"',
    '--- "a/apps/web/src/\\355\\225\\234.ts"',
    '+++ "b/apps/web/src/\\355\\225\\234.ts"',
    '@@ -0,0 +1 @@',
    '+navigator.share(url);',
  ].join('\n');
  assert.deepEqual(Object.keys(parseChangedLines(diff)), ['apps/web/src/한.ts']);
});

test('parseChangedLines: 이름만 바뀐 파일과 바이너리는 줄이 없다', () => {
  const diff = [
    'diff --git a/a.png b/a.png',
    'Binary files a/a.png and b/a.png differ',
    'diff --git a/old.ts b/new.ts',
    'similarity index 100%',
    'rename from old.ts',
    'rename to new.ts',
  ].join('\n');
  assert.deepEqual(parseChangedLines(diff), {});
});
