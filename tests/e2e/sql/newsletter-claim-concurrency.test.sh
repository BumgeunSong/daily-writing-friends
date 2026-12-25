#!/usr/bin/env bash
# newsletter_claim_batch 를 두 세션이 동시에 부를 때 같은 건을 두 번 가져가지 않고 서로를 기다리지도 않는지 확인한다.
# 세션 A 가 한 건을 가져간 채 트랜잭션을 열어 두면, 세션 B 는 막히지 않고 다른 건을 가져가야 한다.
# FOR UPDATE SKIP LOCKED 가 빠지면 B 는 A 의 잠금을 기다리다가 statement_timeout 으로 실패한다.
#
#   bash tests/e2e/sql/newsletter-claim-concurrency.test.sh
#
# 커밋된 시험 데이터를 만들고 끝나면(실패해도) 지운다. test 종류 캠페인이라 야간에도 가져갈 수 있다.
set -euo pipefail

DB=$(docker ps --format '{{.Names}}' | grep '^supabase_db_' | head -1)
psql_db() { docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -t -A "$@"; }

CAMPAIGN='f0000000-0000-4000-8000-0000000000c1'
USERS=('f0000000-0000-4000-8000-0000000000a1' 'f0000000-0000-4000-8000-0000000000a2' 'f0000000-0000-4000-8000-0000000000a3')

cleanup() {
  psql_db -c "DELETE FROM public.newsletter_campaigns WHERE id = '$CAMPAIGN';
              DELETE FROM public.users WHERE id::text LIKE 'f0000000-0000-4000-8000-0000000000a%';
              DELETE FROM auth.users WHERE id::text LIKE 'f0000000-0000-4000-8000-0000000000a%';" >/dev/null || true
}
trap cleanup EXIT
cleanup

for i in 1 2 3; do
  id=${USERS[$((i - 1))]}
  psql_db -c "INSERT INTO auth.users (id, instance_id, aud, role, email) VALUES ('$id', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cc$i@claim.test');
              INSERT INTO public.users (id, email) VALUES ('$id', 'cc$i@claim.test');" >/dev/null
done
psql_db -c "INSERT INTO public.newsletter_campaigns (id, campaign_key, kind, subject, html, text_body, created_by)
            VALUES ('$CAMPAIGN', 'claim-concurrency', 'test', 's', 'h', 't', 'ci');" >/dev/null
for i in 1 2 3; do
  psql_db -c "INSERT INTO public.newsletter_deliveries (campaign_id, user_id, email, priority)
              VALUES ('$CAMPAIGN', '${USERS[$((i - 1))]}', 'cc$i@claim.test', now() - interval '$i minutes');" >/dev/null
done

# 세션 A: 한 건을 가져가고 6초 동안 커밋하지 않는다.
A_OUT=$(mktemp)
psql_db -c "BEGIN; SELECT user_id FROM public.newsletter_claim_batch(1, '$CAMPAIGN'); SELECT pg_sleep(6); COMMIT;" >"$A_OUT" &
A_PID=$!
sleep 2

# 세션 B: A 가 잠근 행을 건너뛰고 다른 한 건을 바로 가져와야 한다. 3초 안에 못 끝나면 실패다.
B_OUT=$(psql_db -c "SET statement_timeout = '3s'; SELECT user_id FROM public.newsletter_claim_batch(1, '$CAMPAIGN');" 2>&1 | grep -v '^SET$') || {
  echo "FAIL: 세션 B 가 세션 A 의 잠금을 기다렸다(SKIP LOCKED 없음?): $B_OUT"; wait "$A_PID" || true; exit 1; }
wait "$A_PID"

A_USER=$(grep -E '^[0-9a-f-]{36}$' "$A_OUT" | head -1)
if [[ ! "$A_USER" =~ ^[0-9a-f-]{36}$ || ! "$B_OUT" =~ ^[0-9a-f-]{36}$ ]]; then
  echo "FAIL: 두 세션 모두 한 건씩 가져가야 한다. A='$A_USER' B='$B_OUT'"; exit 1
fi
if [[ "$A_USER" == "$B_OUT" ]]; then echo "FAIL: 두 세션이 같은 건을 가져갔다: $A_USER"; exit 1; fi
SENDING=$(psql_db -c "SELECT count(*) FROM public.newsletter_deliveries WHERE campaign_id = '$CAMPAIGN' AND status = 'sending' AND attempts = 1")
[[ "$SENDING" == "2" ]] || { echo "FAIL: sending 2건이어야 한다, 실제 $SENDING"; exit 1; }
echo "newsletter-claim-concurrency: ok"
