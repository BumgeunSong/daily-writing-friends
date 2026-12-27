// 네이티브 OS 기능을 쓰는 웹 API 목록. 단일 출처다. 판정은 diff의 변경 줄(추가 줄과 같은 hunk의 맥락 줄)에 이 패턴이 있는지만 본다.
// 법 조문: docs/pr-verification-law.md
//
// 목록에 넣는 기준: 브라우저가 OS의 선택기, 권한 창, 센서, 시스템 서비스에 위임하는 API.
// 브라우저 안에서 끝나는 DOM 동작은 넣지 않는다. 모바일 에뮬레이터 없이 데스크톱 브라우저만 보면
// OS 쪽 동작이 비어 있기 때문이다.
//
// 일부러 뺀 것: `clipboardData`(붙여넣기 이벤트라 흔하고 대부분 텍스트), `<a download>`,
// `inputMode`·`autoComplete`·`type="tel"` 같은 키보드 힌트(UI 변경마다 걸려 오탐이 크다).

/** @typedef {{ id: string, label: string, pattern: RegExp }} NativeOsApi */

/** @type {NativeOsApi[]} */
export const NATIVE_OS_APIS = [
  { id: 'file-picker', label: '파일 선택기', pattern: /\btype\s*[=:]\s*\{?\s*['"]file['"]|\[type=['"]?file\b|['"]type['"]\s*,\s*['"]file['"]|\bshow(OpenFile|SaveFile|Directory)Picker\b|\bwebkitdirectory\b/ },
  { id: 'capture', label: '카메라 촬영 속성(capture)', pattern: /\bcapture\s*[=:]\s*\{?\s*['"]/ },
  { id: 'media-devices', label: '카메라·마이크·화면 녹화', pattern: /\b(getUserMedia|getDisplayMedia|enumerateDevices|MediaRecorder)\b/ },
  { id: 'clipboard', label: '클립보드', pattern: /\bnavigator\.clipboard\b|\bClipboardItem\b|\bexecCommand\(\s*['"](copy|cut|paste)['"]/ },
  { id: 'share', label: '시스템 공유 시트', pattern: /\bnavigator\.(share|canShare)\b/ },
  { id: 'notification-push', label: '알림·푸시', pattern: /\bnew\s+Notification\(|\bNotification\.(requestPermission|permission)\b|\bPushManager\b|\.pushManager\b|\bsetAppBadge\b|\bfirebase\/messaging\b|\bgetMessaging\b/ },
  { id: 'service-worker', label: '서비스 워커', pattern: /\bnavigator\.serviceWorker\b|\bserviceWorker\.register\b/ },
  { id: 'device-sensors', label: '위치·센서·진동·기기 연결', pattern: /\bnavigator\.(geolocation|vibrate|getBattery|bluetooth|usb|hid|serial|contacts|wakeLock)\b|\bDevice(Motion|Orientation)Event\b|\b(Accelerometer|Gyroscope)\b/ },
  { id: 'payment-auth', label: '결제·인증 API', pattern: /\bPaymentRequest\b|\bnavigator\.credentials\b|\bPublicKeyCredential\b/ },
  { id: 'permissions', label: '권한 조회', pattern: /\bnavigator\.permissions\b/ },
  { id: 'system-ui', label: '전체 화면·화면 방향·음성·인쇄', pattern: /\.(requestFullscreen|webkitRequestFullscreen)\(|\bscreen\.orientation\.lock\b|\b(webkitSpeechRecognition|SpeechRecognition)\b|\bspeechSynthesis\b|\bwindow\.print\(/ },
];

/** 판정 대상 경로. 웹 앱 소스와 정적 자산(서비스 워커)의 스크립트만 본다. 테스트 파일은 뺀다. */
const SCANNED_PATH = /^apps\/web\/(src|public)\/.+\.[cm]?[jt]sx?$/;
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)__tests__\//;

/** 주석은 API 이름을 설명으로 언급할 뿐이라 센다면 오탐이다. 줄 끝 `// ...`는 앞에 공백이 있을 때만 주석으로 본다(URL의 `//`를 피한다). */
const isCommentLine = (line) => /^\s*(\/\/|\/\*|\*|\{\s*\/\*)/.test(line);
const withoutTrailingComment = (line) => line.replace(/\s\/\/.*$/, '');

/**
 * 변경 줄에서 네이티브 OS API 사용을 찾는다.
 * @param {Record<string, string[]>} changedLines 파일 경로 → 변경 줄
 * @returns {{ path: string, id: string, label: string }[]} 파일마다 API 하나당 한 건
 */
export function findNativeOsUsage(changedLines) {
  const hits = [];
  for (const [path, lines] of Object.entries(changedLines)) {
    if (!SCANNED_PATH.test(path) || TEST_FILE.test(path)) continue;
    const code = lines.filter((l) => !isCommentLine(l)).map(withoutTrailingComment);
    for (const api of NATIVE_OS_APIS) {
      if (code.some((l) => api.pattern.test(l))) hits.push({ path, id: api.id, label: api.label });
    }
  }
  return hits;
}
