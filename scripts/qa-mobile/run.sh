#!/usr/bin/env bash
# 모바일 QA 초안. 사용법은 docs/verifier/mobile-qa.md.
# 예: scripts/qa-mobile/run.sh android   (부팅, 시드, 연결, 시나리오, 증적, 단언)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
HERE="$ROOT/scripts/qa-mobile"
OUT="${QA_OUT:-$ROOT/.qa-mobile-out/$(date +%Y%m%d-%H%M%S)}"
PORT="${QA_WEB_PORT:-5174}"
SUPABASE_PORT=54321
AVD="${QA_AVD:-dwf-qa-android}"
SERIAL="${QA_SERIAL:-emulator-5554}"
# pm clear 로 Chrome 데이터를 지우므로 실기기에는 돌리지 않는다.
case "$SERIAL" in emulator-*) ;; *) echo "QA_SERIAL 은 에뮬레이터(emulator-*)만 허용한다: $SERIAL" >&2; exit 2 ;; esac
export ANDROID_SERIAL="$SERIAL"
SIM_NAME="${QA_SIM_NAME:-iPhone 18 Pro}"
CHROME=com.android.chrome
ANDROID_SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export PATH="$PATH:$ANDROID_SDK/platform-tools:$ANDROID_SDK/emulator"

log() { printf '[qa-mobile] %s\n' "$*" >&2; }
die() { log "실패: $*"; exit 1; }

check_server() {
  curl -fsS -o /dev/null "http://localhost:$PORT/" \
    || die "웹 앱이 localhost:$PORT 에 없다. docs/verifier/mobile-qa.md 의 서버 기동 절을 먼저 한다."
  curl -fsS -o /dev/null "http://127.0.0.1:$SUPABASE_PORT/auth/v1/health" -H 'apikey: x' \
    || die "로컬 Supabase가 127.0.0.1:$SUPABASE_PORT 에 없다."
  # 번들이 운영 Supabase로 빌드됐으면 여기서 멈춘다. 운영 요청은 하지 않는다.
  local entry
  entry="$(curl -fsS "http://localhost:$PORT/" | grep -o '/assets/index-[^"]*\.js' | head -1)"
  [ -n "$entry" ] || die "빌드된 번들을 찾지 못했다. vite build 후 vite preview 로 띄운다."
  local bundle; bundle="$(curl -fsS "http://localhost:$PORT$entry")"
  grep -q "http://127.0.0.1:$SUPABASE_PORT" <<<"$bundle" \
    || die "번들이 로컬 Supabase를 가리키지 않는다. scripts/qa-mobile/build-web.sh 로 다시 빌드한다."
  if grep -q "\.supabase\.co" <<<"$bundle"; then
    die "번들에 운영 Supabase 주소가 들어 있다. scripts/qa-mobile/build-web.sh 로 다시 빌드한다."
  fi
}

boot_android() {
  if [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" != 1 ]; then
    log "에뮬레이터 부팅: $AVD"
    # Vulkan을 끄지 않으면 이 emulator 버전에서 Chrome GPU 프로세스가 죽는다.
    nohup emulator -avd "$AVD" -no-snapshot -no-audio -no-boot-anim \
      -gpu swiftshader_indirect -feature -Vulkan >"$OUT/emulator.log" 2>&1 &
    for _ in $(seq 1 60); do
      [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break
      sleep 3
    done
    [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ] || die "에뮬레이터가 부팅하지 않았다"
    sleep 20 # 부팅 직후엔 미디어 볼륨이 아직 없다.
  fi
}

seed_android() {
  log "사진 시드 (/sdcard/Pictures)"
  adb shell content delete --uri content://media/external/images/media --where "_display_name like 'dwf-qa-%'" >/dev/null 2>&1 || true
  for f in "$HERE"/fixtures/dwf-qa-*.png; do
    adb push "$f" /sdcard/Pictures/ >/dev/null
    adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE \
      -d "file:///sdcard/Pictures/$(basename "$f")" >/dev/null
  done
  # 로그아웃 상태에서 시작한다. 앱 데이터를 지우면 Chrome 첫 실행 화면이 뜨므로 명령줄 플래그로 건너뛴다.
  adb shell pm clear "$CHROME" >/dev/null
  adb shell "echo '_ --disable-fre --no-first-run --no-default-browser-check' > /data/local/tmp/chrome-command-line"
  adb shell chmod 755 /data/local/tmp/chrome-command-line
  # agent-device settings permission grant 는 ONE_TIME 이라 프로세스가 죽으면 다시 묻는다. pm grant 는 유지된다.
  for p in READ_MEDIA_IMAGES READ_MEDIA_VIDEO READ_MEDIA_VISUAL_USER_SELECTED POST_NOTIFICATIONS; do
    adb shell pm grant "$CHROME" "android.permission.$p"
  done
  adb reverse "tcp:$PORT" "tcp:$PORT" >/dev/null
  adb reverse "tcp:$SUPABASE_PORT" "tcp:$SUPABASE_PORT" >/dev/null
}

# 성공이든 실패든 녹화를 멈추고, 영상을 가져오고, 세션을 닫는다. 실패면 화면도 남긴다.
cleanup_android() {
  local code=$?
  adb shell pkill -2 screenrecord 2>/dev/null || true
  [ -n "${REC_PID:-}" ] && wait "$REC_PID" 2>/dev/null || true
  sleep 1
  adb pull /sdcard/qa.mp4 "$OUT/android-multi-image.mp4" >/dev/null 2>&1 || true
  if [ "$code" != 0 ]; then
    adb exec-out screencap -p >"$OUT/android-failure.png" 2>/dev/null || true
    log "실패. 증적: $OUT"
  fi
  agent-device close --session qa-android >/dev/null 2>&1 || true
  agent-device daemon stop >/dev/null 2>&1 || true
}

run_android() {
  mkdir -p "$OUT"
  local started; started="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  trap cleanup_android EXIT
  check_server
  boot_android
  seed_android
  adb shell am force-stop "$CHROME"
  agent-device daemon stop >/dev/null 2>&1 || true

  # 선택기 타일 라벨은 "<MediaStore _id> <날짜>" 라서 _id 를 시나리오에 넘긴다.
  local ids n=1 id
  ids="$(adb shell content query --uri content://media/external/images/media --projection _id:_display_name \
    | tr -d '\r' | sed -n 's/.*_id=\([0-9]*\), _display_name=dwf-qa-[123]\.png$/\1/p')" \
    || die "MediaStore 조회에 실패했다"
  [ "$(echo "$ids" | wc -l | tr -d ' ')" = 3 ] || die "시드 사진 3장이 MediaStore에 없다"
  for id in $ids; do export "AD_VAR_PHOTO_$n=$id"; n=$((n+1)); done
  export AD_VAR_WEB_PORT="$PORT"

  adb shell rm -f /sdcard/qa.mp4
  adb shell screenrecord --time-limit 180 /sdcard/qa.mp4 >/dev/null 2>&1 &
  REC_PID=$!
  sleep 2
  # replay 는 .ad 안의 screenshot 경로를 현재 디렉터리 기준으로 푼다.
  (cd "$OUT" && agent-device replay "$HERE/flows/editor-multi-image.android.ad" \
    --platform android --serial "$SERIAL" --session qa-android --timeout 600000) || die "시나리오 실패"
  verify_uploads "$started"
  log "증적: $OUT"
}

ios_udid() {
  [ -n "${QA_IOS_UDID:-}" ] && { echo "$QA_IOS_UDID"; return; }
  xcrun simctl list devices | awk -v n="$SIM_NAME" '$0 ~ "^ *" n " \\(" { for(i=1;i<=NF;i++){ g=$i; gsub(/[()]/,"",g); if (g ~ /^[0-9A-F-]{36}$/) {print g; exit} } }'
}

cleanup_ios() {
  local code=$?
  if [ -n "${IOS_REC_PID:-}" ] && kill -INT "$IOS_REC_PID" 2>/dev/null; then
    for _ in $(seq 1 20); do kill -0 "$IOS_REC_PID" 2>/dev/null || break; sleep 0.5; done
    kill -TERM "$IOS_REC_PID" 2>/dev/null || true
  fi
  [ -s "$OUT/ios-multi-image.mp4" ] || log "경고: iOS 녹화 파일이 비었다"
  if [ "$code" != 0 ]; then
    [ -n "${UDID:-}" ] && xcrun simctl io "$UDID" screenshot "$OUT/ios-failure.png" >/dev/null 2>&1 || true
    log "실패. 증적: $OUT"
  fi
  agent-device close --session qa-ios >/dev/null 2>&1 || true
  agent-device daemon stop >/dev/null 2>&1 || true
}

run_ios() {
  mkdir -p "$OUT"
  local started; started="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  trap cleanup_ios EXIT
  check_server
  UDID="$(ios_udid)"
  [ -n "$UDID" ] || die "시뮬레이터 $SIM_NAME 이 없다. QA_SIM_NAME 또는 QA_IOS_UDID 로 지정한다."
  # 이전 실행의 로그인 세션이 남으면 /login이 곧장 게시판으로 넘어간다. 매번 초기화한다.
  xcrun simctl shutdown "$UDID" 2>/dev/null || true
  # erase는 Safari를 시작 페이지에 묶고 부팅 부하가 커서, Safari 사이트 데이터만 지운다.
  find "$HOME/Library/Developer/CoreSimulator/Devices/$UDID/data/Containers/Data/Application" \
    -type d -path "*/Library/WebKit/com.apple.mobilesafari/WebsiteData" -exec rm -rf {} + 2>/dev/null || true
  xcrun simctl boot "$UDID" 2>/dev/null || true
  xcrun simctl bootstatus "$UDID" -b >/dev/null
  # 로그인 뒤 뜨는 "암호를 저장하시겠습니까?" 시트가 뒤 단계를 가리지 않게 Safari 자동 완성을 끈다.
  xcrun simctl spawn "$UDID" defaults write com.apple.mobilesafari AutoFillPasswords -bool false || true
  xcrun simctl spawn "$UDID" defaults write com.apple.WebUI AutoFillPasswords -bool false || true
  # 앨범에는 기본 사진이 있다. 시드 3장이 가장 최근이라 선택기 첫 줄 3칸에 온다.
  xcrun simctl addmedia "$UDID" "$HERE"/fixtures/dwf-qa-*.png
  xcrun simctl privacy "$UDID" grant photos com.apple.mobilesafari
  export AD_VAR_WEB_PORT="$PORT"
  xcrun simctl io "$UDID" recordVideo --codec h264 --force "$OUT/ios-multi-image.mp4" >/dev/null 2>&1 &
  IOS_REC_PID=$!
  sleep 2
  (cd "$OUT" && agent-device replay "$HERE/flows/editor-multi-image.ios.ad" \
    --platform ios --udid "$UDID" --session qa-ios --timeout 600000) || die "시나리오 실패"
  verify_uploads "$started"
  log "증적: $OUT"
}

# 업로드가 로컬 Storage에 정확히 3개 들어갔는지 센다. 화면 단언과 별개의 서버 쪽 증거다.
# 로컬 DB 컨테이너만 본다. 운영 DB에는 접속하지 않는다.
verify_uploads() {
  local since="$1" count
  count="$(docker exec supabase_db_DailyWritingFriends psql -U postgres -Atc \
    "select count(*) from storage.objects where bucket_id='post-images' and created_at >= '$since'")" \
    || die "로컬 DB 컨테이너(supabase_db_DailyWritingFriends)에 접속하지 못했다"
  log "post-images 업로드 객체 수($since 이후): $count"
  [ "$count" = 3 ] || die "업로드 객체가 3개가 아니다: $count"
  # 글 저장까지 실제로 끝났는지, 이미지 3개가 본문에 들어갔는지 센다.
  local saved
  saved="$(docker exec supabase_db_DailyWritingFriends psql -U postgres -Atc \
    "select count(*) from posts where title='모바일 QA 실제 흐름' and created_at >= '$since' and (length(content) - length(replace(content, '<img', ''))) / 4 = 3")" \
    || die "posts 조회 실패"
  log "저장된 글(이미지 3장 본문, $since 이후): $saved"
  [ "$saved" = 1 ] || die "저장된 글이 1건이 아니다: $saved"
}

case "${1:-}" in
  android) run_android ;;
  ios) run_ios ;;
  *) echo "usage: $0 android|ios" >&2; exit 2 ;;
esac
