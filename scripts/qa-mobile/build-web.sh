#!/usr/bin/env bash
# 모바일 QA용 웹 번들을 만든다. 로컬 Supabase를 가리키고 Sentry 전송을 끈다.
# 운영 DB와 운영 Sentry에는 아무것도 보내지 않는다. 이 번들을 vite preview 로 서빙한다.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

# 로컬 키는 supabase status 에서 읽는다. 운영 .env 값은 쓰지 않는다.
ANON_KEY="$(supabase status -o env 2>/dev/null | sed -n 's/^ANON_KEY="\(.*\)"$/\1/p')"
[ -n "$ANON_KEY" ] || { echo "로컬 Supabase가 떠 있지 않다. supabase start 를 먼저 한다." >&2; exit 1; }

cd apps/web
VITE_SUPABASE_URL=http://127.0.0.1:54321 \
VITE_SUPABASE_ANON_KEY="$ANON_KEY" \
VITE_SENTRY_DISABLED=true \
  npx vite build
