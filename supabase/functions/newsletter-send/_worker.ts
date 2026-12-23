// 발송 대기열을 작은 묶음으로 비운다. DB, 메일 서버, 시계는 밖에서 주입한다.
//
// 묶음 크기와 호출 간격(pg_cron 1분)이 발송 속도를 정한다. 반송과 스팸 신고율을 보면서
// BATCH_SIZE 를 늘린다(점진적 확대). 야간(KST 21~8시)에는 DB 가 테스트 외에는 건을 내주지 않는다.
import { classifySendError, type OutgoingMail } from '../_shared/mailer.ts';
import { buildMail, type MessageConfig, type QueuedMail } from '../_shared/newsletterMessage.ts';

/** 한 번 호출(1분)에 가져갈 건수. 처음엔 작게 시작해서 늘린다. */
export const BATCH_SIZE = 20;

export interface ClaimedDelivery extends QueuedMail {
  campaignId: string;
  kind: string;
  attempts: number;
}

export interface WorkerDeps {
  claim: (limit: number, campaignId?: string) => Promise<ClaimedDelivery[]>;
  complete: (
    delivery: ClaimedDelivery,
    result: { ok: true } | { ok: false; error: string; permanent: boolean },
  ) => Promise<void>;
  send: (mail: OutgoingMail) => Promise<void>;
  config: MessageConfig;
  nowSeconds: () => number;
  /** 기록 재시도 사이의 대기. 시험에서는 바로 끝나게 바꾼다. */
  sleep?: (ms: number) => Promise<void>;
}

export interface TickResult {
  claimed: number;
  sent: number;
  retry: number;
  failed: number;
  /** 메일은 나갔는데 결과를 DB 에 적지 못한 건. sending 으로 남고 10분 뒤 다시 가져가면 한 번 더 나갈 수 있다(at-least-once). */
  unrecorded: number;
}

/** 발송 결과 기록은 일시적인 DB 오류를 견디도록 몇 번 다시 시도한다. */
export const COMPLETE_ATTEMPTS = 3;
const COMPLETE_BACKOFF_MS = 300;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function recordWithRetry(deps: WorkerDeps, delivery: ClaimedDelivery, result: Parameters<WorkerDeps['complete']>[1]) {
  const sleep = deps.sleep ?? defaultSleep;
  for (let attempt = 1; ; attempt++) {
    try {
      await deps.complete(delivery, result);
      return true;
    } catch (err) {
      if (attempt >= COMPLETE_ATTEMPTS) {
        // 건 식별자와 오류 이름만 남긴다. 받는 사람 주소는 로그에 남기지 않는다.
        console.error('newsletter-send: could not record result', delivery.campaignId, delivery.userId, err instanceof Error ? err.name : typeof err);
        return false;
      }
      await sleep(COMPLETE_BACKOFF_MS * attempt);
    }
  }
}

export async function runTick(deps: WorkerDeps, options: { campaignId?: string } = {}): Promise<TickResult> {
  const batch = await deps.claim(BATCH_SIZE, options.campaignId);
  const result: TickResult = { claimed: batch.length, sent: 0, retry: 0, failed: 0, unrecorded: 0 };

  for (const delivery of batch) {
    // 보내기와 기록을 같은 try 에 두지 않는다. 메일이 이미 나간 뒤 기록이 실패했다고 pending 으로 되돌리면 같은 사람에게 두 번 나간다.
    let failure: ReturnType<typeof classifySendError> | undefined;
    try {
      await deps.send(await buildMail(delivery, deps.config, deps.nowSeconds()));
    } catch (err) {
      failure = classifySendError(err);
    }

    if (!failure) {
      if (await recordWithRetry(deps, delivery, { ok: true })) result.sent += 1;
      else result.unrecorded += 1;
      continue;
    }
    const recorded = await recordWithRetry(deps, delivery, { ok: false, error: failure.message, permanent: failure.permanent });
    if (!recorded) result.unrecorded += 1;
    else if (failure.permanent) result.failed += 1;
    else result.retry += 1;
  }
  return result;
}
