---
name: mobile-qa
description: 변경이 네이티브 OS 기능(시스템 사진 선택기, 권한 창, 공유 시트, 알림 권한)을 쓰거나 모바일 Safari와 Chrome의 실제 동작을 확인해야 할 때 쓴다. iOS 시뮬레이터와 Android 에뮬레이터에서 agent-device로 실제 웹앱 흐름을 재생하는 방법이다. 런타임 준비와 doctor, 로컬 Supabase 로그인, 빌드와 Sentry 끄기, .ad 작성 규칙, 사진 시드와 권한, 호스트 부하 한계, 실패 진단 순서, 증적 남기기를 다룬다. 일반 UI 검증에는 쓰지 않는다.
---

# 모바일 QA 런타임

시뮬레이터와 에뮬레이터에서 실제 웹앱 흐름을 자동으로 재생하고 증적을 남기는 방법이다. 현재 시나리오는 글쓰기 화면의 이미지 버튼으로 시스템 사진 선택기에서 3장을 고르고 글을 저장하는 것 하나다. 이 문서가 정본이다. 값과 절차는 여기에만 적고 다른 문서는 이 문서를 가리킨다.

일반 UI 변경은 [browser-verification.md](../../../docs/verifier/browser-verification.md)의 브라우저 검증으로 충분하다. 이 문서는 그것을 대체하지 않는다. 모바일 증적이 필수인 조건과 본문 양식은 [PR 검증 법](../../../docs/pr-verification-law.md)의 네이티브 OS 절이다.

## 규칙: 실제 웹앱 흐름만 쓴다

테스트 전용 라우트(`/test/editor`)와 로그인 우회 페이지(`__e2e-login.html`)는 쓰지 않는다. 에디터만 띄우는 라우트는 화면 진입, 저장, 권한, 라우팅을 건너뛰어 실제 사용자 흐름에서만 나는 문제를 놓친다. 프로덕션 빌드에는 이 둘이 빠지므로 빌드 방식과도 맞는다.

시나리오는 이 순서를 밟는다.

1. `/login` 폼에 시드 계정으로 로그인한다.
2. 게시판 화면에서 글쓰기 버튼(`Open Writing Options`)을 누르고 `Create Normal Post`로 들어간다.
3. 글쓰기 화면 에디터 툴바에서 이미지를 고른다.
4. 제목을 쓰고 `글 저장`을 누른다.
5. 서버 쪽에서 센다. Storage 객체와 저장된 글이다.

예외가 필요하면 이 문서에 이유를 적고 PR 본문 `증명하지 못한 것`에도 쓴다. 지금 예외는 없다.

## 도구와 지원 범위

도구는 `agent-device`다. 접근성 트리에서 요소를 잡고 탭하고 스크린샷을 찍는다. Maestro와 Appium은 필요하지 않았다.

| | Android 에뮬레이터 Chrome | iOS 시뮬레이터 Safari |
|---|---|---|
| 시스템 선택기가 스냅샷에 보이는가 | 보인다 | 보인다 (PHPicker, 사진이 `image` 노드) |
| 여러 장 선택 | 접근성 선택자 | 좌표 탭 (라벨이 모두 같다) |
| 사진 시드 | `adb push` + 미디어 스캔 | `simctl addmedia` |
| 권한 부여 | `adb shell pm grant` | `simctl privacy grant photos` |
| 영상 | `adb screenrecord` | `simctl io recordVideo` |

## 1. 런타임 준비

`scripts/qa-mobile/doctor.sh`가 아래를 읽기 전용으로 점검한다. 설치와 설정은 하지 않고 빠진 것만 알려 준다. 실행 전에 먼저 돌린다.

- Xcode 16 이상. agent-device의 iOS 러너는 Xcode 16 이상 형식이라 15.0에서는 빌드가 실패했다. 확인한 값은 Xcode 27.3과 iOS 27.3 런타임이다.
- iOS 시뮬레이터는 기본 제공 `iPhone 18 Pro`(402x874)를 쓴다. 새 기기를 만들지 않는다. 러너 첫 빌드가 오래 걸리므로 `replay`에 `--timeout 600000`을 준다(`run.sh`가 한다). iOS 17.0 시뮬레이터는 같은 환경에서 로그인 페이지 열기가 실패했고 원인을 조사하지 못했다.
- Android SDK의 `platform-tools`와 `emulator`, system image `android-34;google_apis;arm64-v8a`, AVD `dwf-qa-android`(Pixel 6 해상도 1080x2400, 램 3GB). Chrome은 113이다.
- agent-device 0.22.15와 `@agent-device/replay` 0.22.15 플러그인(`.ad` 재생에 필요하다). 다른 버전은 확인하지 못했다. `npm i -g agent-device@0.22.15`와 `agent-device plugins add @agent-device/replay`로 맞춘다.
- `agent-device doctor --platform ios|android`로 기기와 러너 상태를 본다. 러너 캐시를 미리 데운다.

Android SDK에 `cmdline-tools`가 없으면 `sdkmanager`와 `avdmanager`를 못 쓴다. system image zip을 `dl.google.com`에서 받아 체크섬을 맞춘 뒤 `~/Library/Android/sdk/system-images/`에 풀고 `~/.android/avd/dwf-qa-android.avd/config.ini`를 직접 만든다. `cmdline-tools`를 설치하면 이 절차는 필요 없다.

에뮬레이터는 `-gpu swiftshader_indirect -feature -Vulkan`으로 띄운다(`run.sh`가 한다). 에뮬레이터 33.1.24와 API 34 이미지 조합에서 Chrome GPU 프로세스가 `libvulkan_enc.so`에서 SIGABRT로 죽는다. 이미지가 요구하는 에뮬레이터는 34.2.16 이상이라 올리면 이 옵션이 필요 없을 수 있다.

## 2. 로컬 Supabase와 시드 계정

운영 DB와 운영 서비스는 쓰지 않는다. 로컬 Supabase만 쓴다. 기동은 [local-supabase.md](../../../docs/verifier/local-supabase.md)를 따른다.

- 로그인은 시드 계정 `e2e@example.com`(비밀번호 `test1234`)이다. 시드는 `scripts/seed-e2e-users.ts`와 `scripts/seed-e2e-domain.ts`가 하고, 이 계정이 게시판 `e2e-test-board`에 쓰기 권한을 갖는다. 방법은 [E2E_SETUP.md](../../../docs/E2E_SETUP.md)에 있다.
- 계정이 없으면 시나리오가 로그인 단계에서 시간 초과로 멈춘다. 쓰기 권한 행이 없으면 글쓰기 버튼이 안 보인다.
- 서버 쪽 단언은 로컬 DB 컨테이너 `supabase_db_DailyWritingFriends`에 `docker exec`로 묻는다. `post-images` 객체 수와 제목 `모바일 QA 실제 흐름`인 글의 이미지 수다.
- 재부팅이나 Docker 재시작 뒤에는 컨테이너 일부가 없을 수 있다. 이때 `supabase stop` 뒤 `supabase start`를 한다. `--no-backup`은 데이터를 지우므로 쓰지 않는다.

## 3. 앱 빌드와 Sentry 끄기

dev 서버는 쓰지 않는다. 모듈 수백 개를 따로 받아서 에뮬레이터 Chrome이 부하에 못 버텼다. 프로덕션 빌드를 `vite preview`로 서빙한다.

```sh
scripts/qa-mobile/build-web.sh
cd apps/web && npx vite preview --port 5174 --strictPort
```

`build-web.sh`는 두 가지를 보장한다.

- `.env`가 운영 Supabase를 가리키는 경우가 있어서 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`를 로컬 값으로 명령에 직접 넘긴다. 키는 `supabase status`에서 읽는다.
- `VITE_SENTRY_DISABLED=true`를 넘긴다. 프로덕션 빌드는 Sentry를 켜므로 이 값이 없으면 QA 실행이 운영 Sentry에 이벤트를 쌓는다.

`run.sh`는 서빙 중인 번들에 `http://127.0.0.1:54321`이 있고 `.supabase.co`가 없는지 확인하고, 아니면 멈춘다. 서버만 점검하려면 `scripts/qa-mobile/run.sh check`를 쓴다.

## 4. 시나리오(.ad) 작성 규칙

시나리오는 `scripts/qa-mobile/flows/<이름>.<플랫폼>.ad`에 둔다. 새 시나리오도 위 실제 흐름 규칙을 따른다.

- 첫 줄 `context platform=android|ios`, 끝줄은 반드시 `close`다. 없으면 임시 daemon이 장치를 계속 점유해 다음 실행이 `DEVICE_IN_USE`로 막힌다.
- 선택자를 쓴다. ref(`@e1`)는 액션마다 만료된다. `label=`, `role=`, `text=`, `id=` 순으로 시도하고, 모호하면(`AMBIGUOUS_MATCH`) `role`을 더하거나 `editable=true`를 붙인다.
- 값은 `${VAR}`로 넣는다. `run.sh`가 `AD_VAR_WEB_PORT`, `AD_VAR_PHOTO_1..3`으로 넘긴다.
- 웹 내용은 늦게 뜬다. 페이지를 연 직후 스냅샷에는 제목만 있다. 누르기 전에 `wait '<선택자>' <ms>`를 둔다. 하이드레이션 전에 폼을 제출하면 일반 제출이 되어 `127.0.0.1`로 이동한 빈 화면이 된다. 입력 전에 충분히 기다린다(iOS 10초).
- 좌표는 마지막 수단이다. 선택자가 없을 때만 쓰고 기준 해상도를 이 문서에 적는다. 해상도가 다른 기기에서는 좌표를 고쳐야 한다. 현재 좌표는 아래와 같다.
  - Android(1080x2400): 툴바 밀기 `swipe 900 2320 200 2320`, 제목 `fill 540 540`, 비밀번호 저장 말풍선 닫기 `swipe 540 360 540 100`.
  - iOS(402x874): 툴바 밀기 `gesture pan 340 748 -300 0 600`(`swipe`는 안 먹는다), 사진 `press 66 207`, `201 207`, `336 207`, 제목 `press 125 166` 뒤 `fill 125 166`.
- `fill`은 먼저 입력창을 눌러 포커스를 준 뒤 한다. 좌표 `fill`은 그 점이 입력창 안이어야 한다.
- 완료 단언은 화면 문구 하나로 두지 않는다. 화면 문구는 애니메이션 때문에 일찍 맞을 수 있다(완료 화면의 `다른 글 보러 가기`는 로딩 화면 뒤에 이미 DOM에 있다). 서버 쪽 단언(Storage 객체 수와 저장된 글 수)이 최종 판정이다.
- 증적은 `screenshot ./<플랫폼>-<시나리오>-<단계>.png`로 `.ad` 안에서 찍는다. `replay`가 현재 디렉터리 기준으로 푼다.

### 플랫폼별 알아 둘 것

Android:

- Chrome은 사진 선택기 타일 라벨이 `<MediaStore _id> <날짜>`다. 파일 이름이 아니다. `_id`는 실행마다 다르므로 `run.sh`가 `content query`로 읽어 `AD_VAR_PHOTO_n`으로 넘긴다. 좌표 탭은 타일 배치가 바뀌어 2장만 골라진 적이 있다.
- 로그인 필드는 `id="email"`, `id="password"`로 잡는다. 접근성 이름(`label="이메일"`)은 안 먹는다. 비밀번호 `fill`이 검증 실패를 알려도 입력은 들어간다.
- 비밀번호 저장 말풍선이 글쓰기 화면 위에 뜬다. 시나리오가 위로 밀어 닫는다.

iOS:

- 이미지 버튼은 Safari 시트(사진 보관함, 사진 찍기, 파일 선택)를 띄운다. `role=cell label="Photo Library"`를 눌러야 PHPicker가 열린다(같은 라벨이 `collection`에도 있어 모호하다).
- 선택기에 기본 사진이 같이 있다. 시드 3장이 가장 최근이라 첫 줄 3칸에 온다. 라벨이 모두 `Photo, <날짜>`라 좌표 탭을 쓴다.
- 로그인 필드는 `role="textfield" label="이메일"`로 잡고, 비밀번호는 키보드 `Next`(`role=button label="Next"`) 뒤 `label="비밀번호" editable=true`로 채운다. 키보드 툴바가 비밀번호 칸을 덮어 직접 누르면 `covered by another visible element`로 막힌다.
- 로그인 버튼을 누르기 전에 화면 빈 곳(`press 200 120`)을 눌러 키보드를 내린다. 안 내리면 첫 탭이 키보드를 닫는 데 쓰인다.
- 선택기가 열릴 때 로딩 화면이 몇 초 보인다. `Collections`가 보일 때까지 기다린다.

## 5. 사진 시드와 권한

fixture는 `scripts/qa-mobile/fixtures/dwf-qa-{1,2,3}.png`다. PNG만 쓴다.

- Android: `/sdcard/Pictures`에 `adb push`하고 `MEDIA_SCANNER_SCAN_FILE`을 보낸다. 이전 `dwf-qa-%` 행은 지운다. 권한은 `adb shell pm grant`로 준다(`READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_MEDIA_VISUAL_USER_SELECTED`, `POST_NOTIFICATIONS`). `agent-device settings permission grant`는 `ONE_TIME`이라 Chrome이 죽거나 에뮬레이터를 다시 켜면 시스템 권한 창이 다시 떠서 재생이 낯선 화면에서 실패한다. `pm grant`는 유지된다.
- Android Chrome 상태: 실행마다 `pm clear com.android.chrome`으로 로그아웃 상태에서 시작한다. 첫 실행 안내가 뜨지 않게 `/data/local/tmp/chrome-command-line`에 `_ --disable-fre --no-first-run --no-default-browser-check`를 쓰고 `chmod 755`한다. `POST_NOTIFICATIONS`를 안 주면 알림 권한 안내가 끼어든다.
- Android 연결: `adb reverse tcp:5174 tcp:5174`와 `tcp:54321 tcp:54321`. adb 서버나 에뮬레이터를 다시 켜면 사라진다. 없으면 로그인이 `로그인에 실패했습니다`로 끝난다. `run.sh`가 매번 다시 연다.
- iOS: `simctl addmedia`로 넣고 `simctl privacy <udid> grant photos com.apple.mobilesafari`로 권한을 준다. 시드는 실행마다 쌓이지만 최신 3장이 첫 줄에 와서 결과는 같다.
- iOS 로그인 상태 초기화: 시뮬레이터를 끈 상태에서 Safari `WebsiteData` 디렉터리를 지운다. 세션이 남으면 `/login`이 게시판으로 바로 넘어간다. `simctl erase`는 쓰지 않는다. 지우고 나면 Safari가 시작 페이지에 머물고 부팅 부하도 크다.
- iOS 암호 저장 시트: 로그인 뒤 뜨는 "암호 저장" 시트가 뒤 단계를 가린다. `run.sh`가 부팅 뒤 `defaults write com.apple.mobilesafari AutoFillPasswords -bool false`로 끈다.

## 6. 호스트 부하 한계

시뮬레이터와 에뮬레이터는 호스트 부하를 크게 올린다. 이 한계를 어기면 거짓 실패가 난다.

- 기기는 한 번에 하나만 띄운다. 에뮬레이터를 끄고 나서 시뮬레이터를 켠다.
- 부팅 전에 `uptime`으로 load average를 본다. 50 이하일 때만 부팅한다. 높으면 `sleep 60`을 반복해 기다린다.
- 실행이 끝나면 바로 끈다. `adb emu kill`, `xcrun simctl shutdown all`, `agent-device daemon stop`.
- `vitest` 전체나 `xcodebuild` 병렬 같은 무거운 작업을 함께 돌리지 않는다.
- iOS는 load가 100을 넘으면 러너가 스냅샷을 끝내지 못해 화면은 정상인데 `wait`가 시간 초과로 끝난다. 통과 기록은 load 40 이하에서 얻었다.
- Android 첫 실행은 에뮬레이터 콜드 부팅 직후라 Chrome이 안 열리거나 대기가 길어 실패하는 일이 잦다. 부팅 뒤 20초를 두고(`run.sh`가 한다) 첫 실패는 한 번 다시 돌려 본다. 다시 돌려도 같으면 진단 순서로 간다.

## 7. 실패 진단 순서

`REPLAY_DIVERGENCE`가 나면 이 순서로 본다. 위 단계가 해소되기 전에 아래를 의심하지 않는다.

1. 호스트 부하. `uptime`이 50을 넘는지, `agent-device` 러너가 `capture-failed`나 `runner session became terminal`을 냈는지 본다. 높으면 기다렸다 다시 돌린다. 코드를 고치지 않는다.
2. 환경 연결. Supabase가 응답하는지(`curl http://127.0.0.1:54321/auth/v1/health`), preview 서버가 떠 있는지, Android면 `adb reverse --list`에 두 포트가 있는지 본다. 로그인 실패 문구는 대개 이 단계 문제다.
3. 장치 점유. `DEVICE_IN_USE`나 `owned by session`이면 `agent-device daemon stop`과 `agent-device close --session <이름>`으로 세션을 정리한다.
4. 실패 화면. `.qa-mobile-out/<실행>/<플랫폼>-failure.png`를 연다. 시스템 창(권한, 암호 저장, 시작 페이지)이 가리고 있는지, 이미 로그인되어 있는지, `127.0.0.1` 빈 화면인지 본다.
5. 접근성 트리. 실패 메시지의 `Screen:` 목록과 `Suggestions:`를 읽는다. 선택자가 안 맞으면 제안된 형태로 바꾼다. 모호하면 `role`이나 `editable=true`를 더한다.
6. 단언. 서버 쪽 숫자가 틀렸는지 본다. 이 단계는 앞 단계보다 드물고, 틀리면 진짜 실패다. 업로드나 저장 단언이 틀린 실행은 앞단 실패와 구분해서 보고한다.

실패 보고에는 어느 단계에서 갈렸는지 쓴다. 예: `부하(2단계 이전)로 재실행 통과`, `4단계 암호 저장 시트가 가림`. 연속 통과 횟수를 셀 때 실패 실행을 빼지 않는다. 실행 횟수와 통과 횟수를 둘 다 적는다.

## 8. 증적

- 출력은 `.qa-mobile-out/<실행 이름>/`에 둔다. 기본값은 시각이다. `QA_OUT`으로 바꾼다. 이 폴더는 git에 올리지 않는다.
- 파일 이름은 `<플랫폼>-<시나리오>[-단계].<확장자>`다. 예: `android-multi-image-done.png`, `android-post-saved.png`, `android-multi-image.mp4`.
- `run.sh`가 영상과 실패 스크린샷(`<플랫폼>-failure.png`)을 남기고 서버 쪽 단언을 센다. 단언 두 줄이 증적이다.
- PR 본문에는 `gh pr create/edit --attach './파일.png'`로 넣는다. 본문 파일에 `![alt](./파일.png)`를 쓰고 같은 경로를 `--attach`로 넘긴다. 영상은 `#alt`를 붙일 수 없다. `gh pr edit`는 git 저장소 안에서 실행해야 한다.
- 검증 SHA는 PR head와 같아야 한다. 리베이스 뒤에는 다시 돌린다. 못 돌렸으면 사유를 `증명하지 못한 것`에 쓴다.
- 증적 칸에는 플랫폼 두 개(`Android`, `iOS`)와 스크린샷이나 영상이 있어야 한다. `실기기 수동 확인 필요:` 줄은 아래 한계 중 해당하는 것을 적는다.

## 한계

시뮬레이터와 에뮬레이터는 아래를 못 잡는다. 실기기는 owner가 수동으로 본다.

- iCloud 사진과 사진 최적화로 기기에서 내려받아야 하는 원본. 실기기에서만 지연과 실패가 난다.
- HEIC 변환. 시뮬레이터 Safari는 실기기와 변환 경로가 다르다. 이 시나리오는 PNG만 쓴다.
- 카메라 촬영 선택지. 시뮬레이터에는 카메라가 없다.
- 메모리 부족. 큰 사진 여러 장을 동시에 처리할 때 실기기 Safari가 탭을 죽이는 경우.
- 실제 모바일 Safari와 Chrome 버전 차이. 이 에뮬레이터의 Chrome은 113이다.
- 접근성 트리가 웹 이미지 요소를 안 준다. 본문 이미지 3장은 토스트와 Storage 객체 수, 저장된 글의 이미지 수로 간접 단언한다. 이미지 노드는 스크린샷으로만 확인된다.

`agent-device devices`에는 owner의 실제 iPhone이 섞여 나온다. 명령에는 항상 시뮬레이터 `--udid`나 에뮬레이터 `--serial`을 지정한다. `run.sh`는 `emulator-*`가 아닌 `QA_SERIAL`을 거부한다(`pm clear`가 Chrome 데이터를 지운다). `QA_SIM_NAME`이 같은 시뮬레이터가 둘이면 첫 번째를 고르고, 그 시뮬레이터를 끄고 Safari 데이터를 지운다. 작업 중인 기기를 가리키지 않게 한다.

## 보완안

- iOS 좌표 탭이 흔들리면 시드 사진을 별도 앨범에 두고 앨범 화면에서 고른다.
- Maestro는 `.ad`를 YAML로 내보내는 `replay export`가 있어 옮기기 쉽다. 지금은 필요 없다.
- Appium(XCUITest 드라이버 + WebDriverAgent)은 설치와 설정이 가장 무겁다. 위 둘이 안 될 때 쓴다.
