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
}

export interface TickResult {
  claimed: number;
  sent: number;
  retry: number;
  failed: number;
}

export async function runTick(deps: WorkerDeps, options: { campaignId?: string } = {}): Promise<TickResult> {
  const batch = await deps.claim(BATCH_SIZE, options.campaignId);
  const result: TickResult = { claimed: batch.length, sent: 0, retry: 0, failed: 0 };

  for (const delivery of batch) {
    try {
      await deps.send(await buildMail(delivery, deps.config, deps.nowSeconds()));
      await deps.complete(delivery, { ok: true });
      result.sent += 1;
    } catch (err) {
      const failure = classifySendError(err);
      await deps.complete(delivery, { ok: false, error: failure.message, permanent: failure.permanent });
      if (failure.permanent) result.failed += 1;
      else result.retry += 1;
    }
  }
  return result;
}
