# 모바일 QA 런타임

네이티브 OS 기능이 얽힌 변경을 시뮬레이터와 에뮬레이터에서 자동으로 재현하는 방법이다. 범위는 글쓰기 화면의 이미지 버튼으로 시스템 사진 선택기에서 여러 장을 고르고 글을 저장하는 시나리오 하나다. 일반 UI 검증은 [browser-verification.md](./browser-verification.md)의 브라우저 검증으로 충분하다. 이 문서는 브라우저 검증을 대체하거나 확장하지 않는다.

도구는 `agent-device`다. 접근성 트리에서 요소를 잡고, 탭하고, 스크린샷을 찍는다.

## 규칙: 실제 웹앱 흐름만 쓴다

모바일 검증은 실제 웹앱 화면을 따라간다. `/test/editor` 같은 테스트 전용 라우트와 `__e2e-login.html` 같은 로그인 우회 페이지는 쓰지 않는다. 에디터만 띄우는 라우트는 화면 진입, 저장, 권한, 라우팅을 건너뛰어서 실제 사용자 흐름에서만 나는 문제를 놓친다.

시나리오는 이 순서를 그대로 밟는다.

1. `/login` 폼에 시드 계정으로 로그인한다.
2. 게시판 화면에서 글쓰기 버튼(`Open Writing Options`)을 누르고 `Create Normal Post`로 글쓰기 화면에 들어간다.
3. 글쓰기 화면의 에디터 툴바에서 이미지를 고른다.
4. 제목을 쓰고 `글 저장`을 누른다.
5. 서버 쪽에서 확인한다. 로컬 Storage 객체와 저장된 글을 센다.

예외가 필요하면 이 문서에 이유를 적고 PR 본문 `증명하지 못한 것`에도 쓴다. 지금 예외는 없다.

실제 흐름을 쓰면 dev 서버 대신 프로덕션 빌드를 쓴다. dev 서버는 모듈 수백 개를 따로 받아서 에뮬레이터 Chrome이 부하에 못 버텼다. 프로덕션 빌드에는 dev 전용 라우트가 빠지므로 이 규칙과도 맞는다.

## 결론

| | Android 에뮬레이터 Chrome | iOS 시뮬레이터 Safari |
|---|---|---|
| 시스템 선택기가 스냅샷에 보이는가 | 보인다 | 보인다 (PHPicker, 사진이 `image` 노드) |
| 여러 장 선택 | 된다 (접근성 선택자) | 된다 (ref 탭, 노드에 `[selected]`). 재생 스크립트는 좌표 탭 |
| 사진 시드 | 된다 (`adb push` + 미디어 스캔) | 된다 (`simctl addmedia`) |
| 권한 부여 | 된다 (`adb shell pm grant`) | 된다 (`simctl privacy grant photos`) |
| 업로드와 저장 단언 | 된다 (토스트 문구 + 로컬 Storage 객체 3개 + 저장된 글 1건) | 된다 (같은 방식) |
| 스크린샷, 영상 | 된다 (`adb screenrecord`) | 된다 (`simctl io recordVideo`) |
| 재생 스크립트 | `flows/editor-multi-image.android.ad`, 29단계. 연속 3회 통과 | `flows/editor-multi-image.ios.ad`, 38단계. iOS 27.3에서 연속 3회 통과 |

iOS는 처음에 막혔다. agent-device의 iOS 러너는 Xcode 16 이상 형식이라 Xcode 15.0에서 빌드가 실패했다. Xcode 27.3과 iOS 27.3 런타임으로 올린 뒤 러너가 빌드되고 재생이 통과한다. 러너 첫 빌드는 오래 걸린다. `run.sh ios`는 `replay`에 `--timeout 600000`을 줘서 그 안에 끝나게 한다.

iOS 시나리오에서 알아 둘 것이다.

- 이미지 버튼을 누르면 Safari가 시트(사진 보관함, 사진 찍기, 파일 선택)를 띄운다. 사진 보관함을 눌러야 PHPicker가 열린다. 시트 항목은 `role=cell`로 잡는다(같은 라벨이 `collection`에도 있어 모호하다).
- 선택기에 기본 사진이 같이 있다. 시드한 3장이 가장 최근이라 첫 줄 3칸에 온다. 라벨이 모두 `Photo, <날짜>`라 같아서 재생은 좌표 탭(66,207), (201,207), (336,207)을 쓴다. 이 좌표는 iPhone 18 Pro(402x874) 기준이다.
- 툴바 이미지 버튼은 화면 밖이다. `swipe`는 안 먹고 `gesture pan 340 748 -300 0 600`이 먹는다.
- 웹 내용은 느리게 뜬다. `open` 뒤 5초를 두고 `Italic`을 90초까지 기다린다. 버튼을 누르기 전에도 2초를 둬야 시트가 안정적으로 뜬다.
- 로그인 필드는 접근성 이름이 달라서 `id=` 선택자가 안 먹는다. `role="textfield" label="이메일"`로 잡고, 비밀번호는 키보드 `Next`를 누른 뒤 `label="비밀번호" editable=true`로 채운다. 입력 전에 10초를 둔다. 하이드레이션 전에 눌러 폼이 일반 제출되면 `127.0.0.1`로 이동해 빈 화면이 된다.
- 로그인 뒤 "암호 저장" 시트가 뜨면 뒤 단계를 가린다. `run.sh`가 시뮬레이터의 Safari 자동 완성 설정을 꺼서 막는다.
- 이전 실행의 로그인 세션이 남으면 `/login`이 게시판으로 바로 넘어간다. `run.sh`가 시뮬레이터를 끈 상태에서 Safari 사이트 데이터를 지운다. `simctl erase`는 쓰지 않는다. 지우고 나면 Safari가 시작 페이지에 머물고 부팅 부하도 크다.
- 제목은 좌표로 채운다(`press 125 166` 뒤 `fill 125 166`). 402x874 기준이다. Android의 제목(`fill 540 540`)과 비밀번호 저장 말풍선을 닫는 `swipe 540 360 540 100`은 1080x2400 기준이다.
- 선택기가 열릴 때 로딩 화면이 몇 초 보인다. `Collections` 탭이 보일 때까지 기다린다.
- 부하가 크면 iOS가 실패한다. 호스트 load average가 100을 넘자 러너가 스냅샷을 끝내지 못해 `wait`가 시간 초과로 끝났다. 화면은 정상이었다. 통과 3회는 부하가 낮을 때였다. 실행 전에 `uptime`을 본다.
- iOS 17.0 시뮬레이터(iPhone 15)는 같은 환경에서 로그인 페이지 열기가 실패했고 원인은 조사하지 못했다. 확인한 기본 대상은 iOS 27.3이다.

도구 판정은 이렇다.

- Android는 agent-device로 충분하다.
- iOS도 agent-device로 충분하다. Xcode 27.3과 iOS 27.3에서 확인했다.
- Maestro와 Appium은 필요하지 않았다. 설치하지 않았다.

## 환경 (스파이크에서 쓴 값)

- agent-device 0.22.15, `@agent-device/replay` 0.22.15 플러그인(`.ad` 재생에 필요하다). 스파이크는 이 버전에서만 확인했다. `npm i -g agent-device@0.22.15`와 `agent-device plugins add @agent-device/replay`로 맞춘다.
- Android: system image `android-34;google_apis;arm64-v8a` r14, AVD `dwf-qa-android`(Pixel 6 해상도 1080x2400, 램 3GB), Chrome 113.
- iOS: Xcode 27.3, iOS 27.3 런타임, 시뮬레이터 iPhone 18 Pro(402x874). 새 기기는 만들지 않고 기본 제공 기기를 쓴다.
- 로컬 Supabase와 `apps/web` 프로덕션 빌드를 `vite preview`로 띄운 서버(5174). 운영 DB와 운영 서비스는 쓰지 않는다.

Android SDK에 `cmdline-tools`가 없어 `sdkmanager`와 `avdmanager`를 못 썼다. system image zip을 `dl.google.com`에서 받아 체크섬을 맞춘 뒤 `~/Library/Android/sdk/system-images/`에 풀고 `~/.android/avd/dwf-qa-android.avd/config.ini`를 직접 만들었다. `cmdline-tools`를 설치하면 이 절차는 필요 없다.

## 실행

서버를 먼저 올린다. 로그인은 시드된 `e2e@example.com`(비밀번호 `test1234`)로 한다. 시드 방법은 [E2E_SETUP.md](../E2E_SETUP.md)에 있다. 계정이 없으면 `run.sh`가 로그인 단계에서 시간 초과로 멈춘다. Supabase 기동은 [local-supabase.md](./local-supabase.md)를 본다.

```sh
supabase start   # 이미 떠 있으면 생략
scripts/qa-mobile/build-web.sh
cd apps/web && npx vite preview --port 5174 --strictPort
```

`build-web.sh`는 로컬 Supabase 키를 `supabase status`에서 읽어 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`를 명령에 직접 넘긴다. `.env`가 운영 Supabase를 가리키는 경우가 있어서다. 같은 명령에 `VITE_SENTRY_DISABLED=true`도 넘긴다. 프로덕션 빌드는 Sentry를 켜므로 이 값이 없으면 QA 실행이 운영 Sentry에 이벤트를 쌓는다. 번들에 로컬 주소가 박히므로 `preview`에는 환경변수를 넘길 필요가 없다. `run.sh`는 서빙 중인 번들에 `http://127.0.0.1:54321`이 있고 `.supabase.co`가 없는지 확인하고, 아니면 멈춘다.

시드는 `scripts/seed-e2e-users.ts`와 `scripts/seed-e2e-domain.ts`가 이미 한다. 계정 `e2e@example.com`이 게시판 `e2e-test-board`에 쓰기 권한을 갖는다. 이번 시나리오를 위해 추가한 시드는 없다.

그다음 루트에서 부른다.

```sh
scripts/qa-mobile/run.sh android   # 부팅, 사진 시드, 연결, 로그인, 시나리오, 영상, Storage 단언
scripts/qa-mobile/run.sh ios       # 부팅, 시드, 로그인, 시나리오, 영상, Storage 단언 (QA_SIM_NAME 또는 QA_IOS_UDID로 기기 지정)
```

`run.sh android`가 하는 일이다.

1. 에뮬레이터가 없으면 부팅한다. `-feature -Vulkan`이 필요하다(아래 함정).
2. `fixtures/dwf-qa-*.png` 3장을 `/sdcard/Pictures`에 넣고 미디어 스캔을 보낸다.
3. Chrome에 사진 권한을 `pm grant`로 준다. `adb reverse`로 5174와 54321을 연다.
4. Chrome 데이터를 지우고 첫 실행 안내와 알림 권한 창이 안 뜨게 한다(`pm clear`, `chrome-command-line`, `POST_NOTIFICATIONS` 부여).
5. `adb screenrecord`를 켜고 `flows/editor-multi-image.android.ad`를 재생한다. 로그인도 이 안에서 한다.
6. 로컬 DB에서 이번 실행 이후 생긴 `post-images` 객체가 3개인지, 제목이 `모바일 QA 실제 흐름`이고 본문 이미지가 3장인 글이 1건인지 센다.

`run.sh ios`는 같은 흐름이다. 시작 전에 시뮬레이터를 끄고 Safari 사이트 데이터를 지운다. 기기는 `QA_SIM_NAME`(기본 `iPhone 18 Pro`) 또는 `QA_IOS_UDID`로 정하고, `simctl addmedia`와 `simctl privacy`로 시드와 권한을 주고, `simctl io recordVideo`로 녹화한다. 선택기 좌표가 402x874 기준이라 다른 기기에서는 `.ad`의 좌표를 고쳐야 한다. 시드 사진은 실행마다 쌓이지만 최신 3장이 첫 줄에 오므로 결과는 같다.

시나리오가 하는 일이다. 위 규칙의 순서대로 로그인하고 글쓰기 화면에 들어가, 이미지 버튼으로 선택기에서 3장을 고르고 완료를 누른다. 토스트 `이미지 3장이 업로드되었습니다.`를 기다린 뒤 제목을 쓰고 `글 저장`을 눌러 완료 화면까지 간다.

## 증적 규칙

- 출력은 `.qa-mobile-out/<실행 이름>/`에 둔다. 기본값은 시각이다. `QA_OUT`으로 바꾼다. 이 폴더는 git에 올리지 않는다.
- 파일 이름은 `<플랫폼>-<시나리오>[-단계].<확장자>`다. 예: `android-multi-image-done.png`, `android-multi-image.mp4`.
- PR 본문에는 `gh pr create/edit --attach './파일#alt'`로 넣는다([PR 검증 법](../pr-verification-law.md)의 증적 배치와 같다).
- 변경이 네이티브 OS 기능을 쓰면 이 증적이 필수다. 걸리는 기준과 본문 양식은 [PR 검증 법](../pr-verification-law.md)의 네이티브 OS 절이다. 그 밖의 변경에는 요구하지 않는다.

## 알려진 함정

- **Chrome이 죽는다.** 에뮬레이터 33.1.24와 API 34 이미지 조합에서 Chrome GPU 프로세스가 `libvulkan_enc.so`에서 SIGABRT로 죽는다. 이미지가 요구하는 에뮬레이터는 34.2.16 이상이다. 에뮬레이터를 `-feature -Vulkan`으로 띄우면 안 죽는다. 에뮬레이터를 올리면 이 옵션은 필요 없을 수 있다.
- **`settings permission grant photos`는 한 번만 유효하다.** 권한이 `ONE_TIME`으로 들어가 Chrome 프로세스가 죽거나 에뮬레이터를 다시 켜면 시스템 권한 창이 다시 뜬다. 재생은 그 창을 앱 밖의 낯선 화면으로 보고 실패한다. `adb shell pm grant`는 유지된다.
- **Chrome이 첫 실행 안내와 알림 권한을 묻는다.** 그대로 두면 재생이 낯선 화면에서 멈춘다. `run.sh`가 `chrome-command-line`에 `--disable-fre --no-first-run --no-default-browser-check`를 쓰고 `POST_NOTIFICATIONS`를 부여한다. 비밀번호 저장 말풍선은 글쓰기 화면 위에 뜰 수 있어서 시나리오가 위로 밀어 닫는다.
- **`adb reverse`는 adb 서버나 에뮬레이터를 다시 켜면 사라진다.** 없으면 로그인이 `로그인에 실패했습니다`로 끝난다. `run.sh`가 매번 5174와 54321을 다시 연다.
- **웹 내용은 늦게 보인다.** 페이지를 연 직후 스냅샷에는 제목만 있고, 몇 초 뒤에 툴바가 나온다. 재생은 `wait`로 기다린다.
- **툴바 이미지 버튼이 화면 밖이다.** 390 폭 모바일 툴바는 가로 스크롤이고 이미지 버튼이 오른쪽 끝이다. `swipe 900 2320 200 2320`으로 밀고 `wait`한 뒤 누른다. 좌표는 1080x2400 AVD 기준이다.
- **선택기 타일 라벨은 `<MediaStore _id> <날짜>`다.** 파일 이름이 아니다. 같은 화면에 라벨이 같은 타일은 없지만 `_id`는 실행마다 다를 수 있어서 `run.sh`가 `_id`를 읽어 `AD_VAR_PHOTO_1..3`으로 넘긴다. 좌표 탭은 타일 배치가 바뀌어 2장만 골라지는 일이 있었다.
- **ref는 액션마다 만료된다.** 한 번 누르면 이전 스냅샷의 `@e`는 못 쓴다. 선택자를 쓴다.
- **재생이 끝난 뒤 세션이 남는다.** `.ad` 끝에 `close`가 없으면 임시 daemon이 장치를 계속 점유해 다음 실행이 `DEVICE_IN_USE`로 막힌다. 스크립트 끝에 `close`를 둔다.
- **`agent-device devices`에 실기기가 섞여 나온다.** owner의 실제 iPhone이 목록에 있다. 명령에는 항상 시뮬레이터 `--udid`나 에뮬레이터 `--serial`을 지정한다. `run.sh`는 `emulator-*`가 아닌 `QA_SERIAL`을 거부한다(`pm clear`가 Chrome 데이터를 지우기 때문이다). iOS는 `QA_SIM_NAME`이 같은 시뮬레이터가 둘이면 첫 번째를 고르고, 선택한 시뮬레이터를 끄고 Safari 사이트 데이터를 지운다. 작업 중인 기기를 가리키지 않게 한다.

## 한계

시뮬레이터와 에뮬레이터는 아래를 못 잡는다. 실기기는 owner가 수동으로 본다. PR 본문 `실기기 수동 확인 필요:` 줄에 해당 항목을 적는다.

- iCloud 사진과 사진 최적화로 기기에서 내려받아야 하는 원본이 없는 원본. 실기기에서만 지연과 실패가 난다.
- HEIC 변환. 시뮬레이터 Safari는 실기기와 변환 경로가 다르다. 이번 시나리오는 PNG만 썼다.
- 카메라 촬영 선택지. 시뮬레이터에는 카메라가 없다.
- 메모리 부족. 큰 사진 여러 장을 동시에 처리할 때 실기기 Safari가 탭을 죽이는 경우.
- 실제 모바일 Safari와 Chrome 버전 차이. 이 에뮬레이터의 Chrome은 113이다.
- 접근성 트리가 웹 이미지 요소를 안 준다. 본문에 이미지가 3장 들어갔는지는 토스트와 로컬 Storage 객체 수로 간접 단언한다. 본문 이미지 노드는 스크린샷으로만 확인된다.

## 보완안

- iOS 좌표 탭이 흔들리면 시드 사진을 별도 앨범에 두고 앨범 화면에서 고르는 방식을 시험한다.
- Maestro는 `.ad`를 YAML로 내보내는 `replay export`가 있어 옮기기 쉽다. 지금은 필요 없다.
- Appium(XCUITest 드라이버 + WebDriverAgent)은 설치와 설정이 가장 무겁다. 위 둘이 안 될 때 쓴다.
- 실기기 확인은 owner 수동이다. 시뮬레이터 증적은 그것을 대신하지 않는다.

## 부하

시뮬레이터와 에뮬레이터는 호스트 부하를 크게 올린다. 한 번에 한 기기만 띄우고, 부팅 전에 `uptime`으로 load average가 50 이하인지 본다. 높으면 기다린다. iOS는 load가 100을 넘으면 러너가 스냅샷을 못 끝내 거짓 실패가 난다. 쓰고 나면 바로 끈다.

에뮬레이터는 `run.sh`가 띄우고 끄지 않는다. 쓰고 나면 `adb emu kill`로 끈다. 시뮬레이터는 `xcrun simctl shutdown all`로 끈다.
