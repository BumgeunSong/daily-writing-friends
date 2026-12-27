#!/usr/bin/env bash
# 모바일 QA 사전 점검. 읽기만 하고 설치나 설정은 하지 않는다. 기기를 켜지 않는다.
# 정본은 .agents/skills/mobile-qa/SKILL.md 의 런타임 준비 절이다.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
AVD="${QA_AVD:-dwf-qa-android}"
SIM_NAME="${QA_SIM_NAME:-iPhone 18 Pro}"
ANDROID_SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export PATH="$PATH:$ANDROID_SDK/platform-tools:$ANDROID_SDK/emulator"
AGENT_DEVICE_VERSION=0.22.15
LOAD_LIMIT="${QA_LOAD_LIMIT:-50}"
failed=0

ok() { printf 'ok    %s\n' "$*"; }
bad() { printf 'FAIL  %s\n' "$*"; failed=1; }

xcode_major="$(xcodebuild -version 2>/dev/null | sed -n 's/^Xcode \([0-9]*\).*/\1/p')"
if [ -n "$xcode_major" ] && [ "$xcode_major" -ge 16 ]; then ok "Xcode $xcode_major"; else bad "Xcode 16 이상이 필요하다 (지금: ${xcode_major:-없음})"; fi

if xcrun simctl list devices available 2>/dev/null | grep -q "^ *$SIM_NAME ("; then ok "iOS 시뮬레이터 $SIM_NAME"; else bad "iOS 시뮬레이터 $SIM_NAME 이 없다"; fi

if [ -x "$ANDROID_SDK/emulator/emulator" ]; then ok "Android emulator"; else bad "Android emulator 가 $ANDROID_SDK/emulator 에 없다"; fi
if command -v adb >/dev/null 2>&1; then ok "adb"; else bad "adb 가 없다 (platform-tools)"; fi
if emulator -list-avds 2>/dev/null | grep -qx "$AVD"; then ok "AVD $AVD"; else bad "AVD $AVD 가 없다"; fi

installed="$(agent-device --version 2>/dev/null || true)"
if [[ "$installed" == *"$AGENT_DEVICE_VERSION"* ]]; then ok "agent-device $installed"; else bad "agent-device $AGENT_DEVICE_VERSION 이 필요하다 (지금: ${installed:-없음})"; fi
if agent-device plugins list 2>/dev/null | grep -q "@agent-device/replay@$AGENT_DEVICE_VERSION"; then ok "replay 플러그인"; else bad "@agent-device/replay@$AGENT_DEVICE_VERSION 플러그인이 없다"; fi

load="$(uptime | sed 's/.*averages: //' | cut -d' ' -f1 | cut -d. -f1 | tr -d ',')"
if [ "${load:-999}" -le "$LOAD_LIMIT" ]; then ok "load average $load"; else bad "load average $load 이 $LOAD_LIMIT 을 넘는다. 기기를 켜지 말고 기다린다"; fi

if "$ROOT/scripts/qa-mobile/run.sh" check >/dev/null 2>&1; then ok "웹 서버와 로컬 Supabase 번들"; else bad "웹 서버나 로컬 Supabase가 준비되지 않았다. run.sh check 로 원인을 본다"; fi

exit "$failed"
