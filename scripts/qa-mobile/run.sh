#!/usr/bin/env bash
# 모바일 QA 실행기. 사용법은 .agents/skills/mobile-qa/SKILL.md.
# 예: scripts/qa-mobile/run.sh android   (부팅, 시드, 연결, 시나리오, 증적, 단언)
# check 는 기기 없이 서버만 점검한다.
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
# 대기 예산은 관찰값에 여유를 둔 값이고 근거는 scripts/qa-mobile/README.md 에 적는다.
BOOT_TIMEOUT_SECS="${QA_BOOT_TIMEOUT:-240}"
BOOT_SETTLE_SECS="${QA_BOOT_SETTLE:-20}"
CHROME_TIMEOUT_SECS="${QA_CHROME_TIMEOUT:-90}"
AGENT_DEVICE_SETTLE_SECS="${QA_AGENT_DEVICE_SETTLE:-10}"
LOAD_LIMIT="${QA_LOAD_LIMIT:-50}"
LOAD_WAIT_SECS="${QA_LOAD_WAIT:-600}"
LOCK_DIR="/tmp/qa-mobile-${SERIAL}.lock"

log() { printf '[qa-mobile] %s\n' "$*" >&2; }
die() { log "실패: $*"; exit 1; }
die_env() { log "환경 실패: $*"; exit 3; }

check_server() {
  curl -fsS -o /dev/null "http://localhost:$PORT/" \
    || die_env "웹 앱이 localhost:$PORT 에 없다. .agents/skills/mobile-qa/SKILL.md 의 서버 기동 절을 먼저 한다."
  curl -fsS -o /dev/null "http://127.0.0.1:$SUPABASE_PORT/auth/v1/health" -H 'apikey: x' \
    || die_env "로컬 Supabase가 127.0.0.1:$SUPABASE_PORT 에 없다."
  # 번들이 운영 Supabase로 빌드됐으면 여기서 멈춘다. 운영 요청은 하지 않는다.
  local entry
  entry="$(curl -fsS "http://localhost:$PORT/" | grep -o '/assets/index-[^"]*\.js' | head -1)"
  [ -n "$entry" ] || die_env "빌드된 번들을 찾지 못했다. vite build 후 vite preview 로 띄운다."
  local bundle; bundle="$(curl -fsS "http://localhost:$PORT$entry")"
  grep -q "http://127.0.0.1:$SUPABASE_PORT" <<<"$bundle" \
    || die_env "번들이 로컬 Supabase를 가리키지 않는다. scripts/qa-mobile/build-web.sh 로 다시 빌드한다."
  if grep -q "\.supabase\.co" <<<"$bundle"; then
    die_env "번들에 운영 Supabase 주소가 들어 있다. scripts/qa-mobile/build-web.sh 로 다시 빌드한다."
  fi
}

android_claims() {
  local raw
  raw="$(agent-device device status --json 2>/dev/null || true)"
  [ -n "$raw" ] || return 0
  printf '%s' "$raw" | SERIAL="$SERIAL" node -e '
    let input = "";
    process.stdin.on("data", (chunk) => { input += chunk; });
    process.stdin.on("end", () => {
      try {
        const claims = JSON.parse(input).data?.claims ?? [];
        for (const claim of claims) {
          if (claim.device?.id !== process.env.SERIAL) continue;
          const owner = claim.owner ?? {};
          console.log([claim.classification ?? "", owner.workspace ?? "", owner.session ?? ""].join("\t"));
        }
      } catch {}
    });
  ' 2>/dev/null || true
}

session_count() {
  local raw
  raw="$(agent-device session list 2>/dev/null || true)"
  [ -n "$raw" ] || { echo 0; return; }
  printf '%s' "$raw" | node -e '
    let input = "";
    process.stdin.on("data", (chunk) => { input += chunk; });
    process.stdin.on("end", () => {
      try { console.log((JSON.parse(input).sessions ?? []).length); } catch { console.log(1); }
    });
  ' 2>/dev/null || echo 1
}

acquire_android_lock() {
  if [ -d "$LOCK_DIR" ]; then
    local pid
    pid="$(cat "$LOCK_DIR/pid" 2>/dev/null || true)"
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null && ps -p "$pid" -o command= 2>/dev/null | grep -q 'qa-mobile/run.sh'; then
      die_env "다른 QA 실행(pid $pid)이 $SERIAL 을 점유 중이다. 그 실행이 끝나면 다시 돌린다."
    fi
    rm -rf "$LOCK_DIR"
  fi
  mkdir "$LOCK_DIR" 2>/dev/null || die_env "$SERIAL 잠금을 잡지 못했다. 다른 QA 실행이 점유 중일 수 있다."
  echo "$$" >"$LOCK_DIR/pid"
  LOCK_HELD=1
}

release_android_lock() {
  if [ "${LOCK_HELD:-0}" = 1 ]; then
    rm -rf "$LOCK_DIR"
    LOCK_HELD=0
  fi
}

prepare_android_device() {
  local claims kind ws session deadline left released
  released="$(agent-device device release --stale --platform android --serial "$SERIAL" 2>&1 || true)"
  if [[ "$released" == released* ]]; then
    log "오래된 기기 점유 해제: $released"
  fi
  claims="$(android_claims)"
  while IFS=$'\t' read -r kind ws session; do
    [ "$kind" = "live" ] || continue
    # 다른 워크트리 세션이 잡은 기기는 그대로 두고 멈춘다. 같은 워크트리의 남은 세션만 닫는다.
    if [ "$ws" != "$ROOT" ]; then
      die_env "다른 워크트리 세션($session, $ws)이 $SERIAL 을 점유 중이다. 그 작업이 끝나면 다시 돌린다."
    fi
    log "이전 agent-device 세션 정리: $session"
    agent-device close --session "$session" >/dev/null 2>&1 || true
  done <<<"$claims"
  deadline=$((SECONDS + AGENT_DEVICE_SETTLE_SECS))
  while [ "$SECONDS" -lt "$deadline" ]; do
    claims="$(android_claims)"
    if ! printf '%s\n' "$claims" | grep -q $'^live\t'; then
      return 0
    fi
    sleep 1
  done
  left="$(printf '%s\n' "$claims" | awk -F'\t' '$1=="live"{printf "%s (%s) ", $3, $2}')"
  die_env "$SERIAL 에 남은 agent-device 세션을 닫지 못했다: $left"
}

android_emulator_running() {
  pgrep -f "qemu-system-.* -avd $AVD( |$)" >/dev/null 2>&1
}

host_load() {
  if sysctl -n vm.loadavg >/dev/null 2>&1; then
    sysctl -n vm.loadavg | awk '{print $2}'
  else
    uptime | sed 's/.*averages: *//' | cut -d' ' -f1
  fi
}

wait_for_host_load() {
  local deadline=$((SECONDS + LOAD_WAIT_SECS)) load
  while :; do
    load="$(host_load)"
    if awk -v load="${load:-999}" -v limit="$LOAD_LIMIT" 'BEGIN { exit !(load <= limit) }'; then
      return 0
    fi
    if [ "$SECONDS" -ge "$deadline" ]; then
      die_env "호스트 1분 load average ${load}가 기준 ${LOAD_LIMIT} 을 넘어 ${LOAD_WAIT_SECS}초 안에 내려오지 않았다"
    fi
    log "호스트 부하 ${load} > ${LOAD_LIMIT}. 60초 기다린다"
    sleep 60
  done
}

boot_android() {
  if [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" != 1 ]; then
    # 같은 AVD 인스턴스를 두 개 띄우면 두 번째는 바로 실패한다. 이미 부팅 중이면 기다린다.
    if android_emulator_running || adb devices | grep -q "^$SERIAL[[:space:]]"; then
      log "부팅 중인 에뮬레이터를 기다린다: $AVD"
    else
      wait_for_host_load
      log "에뮬레이터 부팅: $AVD"
      # Vulkan을 끄지 않으면 이 emulator 버전에서 Chrome GPU 프로세스가 죽는다.
      nohup emulator -avd "$AVD" -no-snapshot -no-audio -no-boot-anim \
        -gpu swiftshader_indirect -feature -Vulkan >"$OUT/emulator.log" 2>&1 &
    fi
    local deadline=$((SECONDS + BOOT_TIMEOUT_SECS))
    while [ "$SECONDS" -lt "$deadline" ]; do
      [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break
      sleep 3
    done
    [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] \
      || die_env "에뮬레이터가 ${BOOT_TIMEOUT_SECS}초 안에 부팅하지 않았다"
    sleep "$BOOT_SETTLE_SECS" # 부팅 직후엔 미디어 볼륨이 아직 없다.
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

wait_chrome_android() {
  log "Chrome 기동 대기"
  local deadline=$((SECONDS + CHROME_TIMEOUT_SECS))
  local pid="" top=""
  # 콜드 부팅 뒤 첫 Chrome 기동은 느리거나 프로세스 없이 홈 화면에 남기도 한다.
  adb shell am start -W -a android.intent.action.VIEW -d "http://localhost:$PORT/login" "$CHROME" >/dev/null 2>&1 || true
  while [ "$SECONDS" -lt "$deadline" ]; do
    pid="$(adb shell pidof "$CHROME" 2>/dev/null | tr -d '\r' || true)"
    top="$(adb shell dumpsys activity activities 2>/dev/null | tr -d '\r' | grep -m1 'topResumedActivity=' || true)"
    if [ -n "$pid" ] && [[ "$top" == *"$CHROME/"* ]]; then
      log "Chrome 전면 확인"
      return 0
    fi
    if [ -z "$pid" ]; then
      adb shell am start -a android.intent.action.VIEW -d "http://localhost:$PORT/login" "$CHROME" >/dev/null 2>&1 || true
    fi
    sleep 2
  done
  die_env "Chrome이 ${CHROME_TIMEOUT_SECS}초 안에 전면에 오지 않았다(pid=${pid:-없음}, top=${top:-없음})"
}

# 성공이든 실패든 녹화를 멈추고, 영상을 가져오고, 세션을 닫는다. 실패면 화면도 남긴다.
cleanup_android() {
  local code=$?
  if [ "${OWN_DEVICE:-0}" = 1 ]; then
    adb shell pkill -2 screenrecord 2>/dev/null || true
    [ -n "${REC_PID:-}" ] && wait "$REC_PID" 2>/dev/null || true
    sleep 1
    adb pull /sdcard/qa.mp4 "$OUT/android-multi-image.mp4" >/dev/null 2>&1 || true
    if [ "$code" != 0 ]; then
      adb exec-out screencap -p >"$OUT/android-failure.png" 2>/dev/null || true
      log "실패. 증적: $OUT"
    fi
    agent-device close --session qa-android >/dev/null 2>&1 || true
    agent-device device release --stale --platform android --serial "$SERIAL" >/dev/null 2>&1 || true
    # 공용 데몬은 남은 세션이 없을 때만 멈춘다. 다른 워크트리 세션을 끊지 않기 위해서다.
    if [ "$(session_count)" = 0 ]; then
      agent-device daemon stop >/dev/null 2>&1 || true
    fi
  fi
  release_android_lock
}

run_android() {
  mkdir -p "$OUT"
  local started; started="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  check_server
  acquire_android_lock
  trap cleanup_android EXIT
  prepare_android_device
  OWN_DEVICE=1
  boot_android
  seed_android
  adb shell am force-stop "$CHROME"
  wait_chrome_android

  # 선택기 타일 라벨은 "<MediaStore _id> <날짜>" 라서 _id 를 시나리오에 넘긴다.
  local ids n=1 id
  ids="$(adb shell content query --uri content://media/external/images/media --projection _id:_display_name \
    | tr -d '\r' | sed -n 's/.*_id=\([0-9]*\), _display_name=dwf-qa-[123]\.png$/\1/p')" \
    || die_env "MediaStore 조회에 실패했다"
  [ "$(echo "$ids" | wc -l | tr -d ' ')" = 3 ] || die_env "시드 사진 3장이 MediaStore에 없다"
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
    || die_env "로컬 DB 컨테이너(supabase_db_DailyWritingFriends)에 접속하지 못했다"
  log "post-images 업로드 객체 수($since 이후): $count"
  [ "$count" = 3 ] || die "업로드 객체가 3개가 아니다: $count"
  # 글 저장까지 실제로 끝났는지, 이미지 3개가 본문에 들어갔는지 센다.
  local saved
  saved="$(docker exec supabase_db_DailyWritingFriends psql -U postgres -Atc \
    "select count(*) from posts where title='모바일 QA 실제 흐름' and created_at >= '$since' and (length(content) - length(replace(content, '<img', ''))) / 4 = 3")" \
    || die_env "posts 조회 실패"
  log "저장된 글(이미지 3장 본문, $since 이후): $saved"
  [ "$saved" = 1 ] || die "저장된 글이 1건이 아니다: $saved"
}

case "${1:-}" in
  android) run_android ;;
  ios) run_ios ;;
  check) check_server; log "서버 점검 통과" ;;
  *) echo "usage: $0 android|ios|check" >&2; exit 2 ;;
esac
