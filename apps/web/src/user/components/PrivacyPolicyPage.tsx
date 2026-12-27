import { ReadingColumn } from '@/shared/ui/reading-column';

const CONTACT_EMAIL = 'dailywritingfriends@gmail.com';
const POSTHOG_PRIVACY_EMAIL = 'privacy@posthog.com';

const TRANSFER_ROWS: ReadonlyArray<readonly [string, string]> = [
  ['이전받는 자', `PostHog Inc. (${POSTHOG_PRIVACY_EMAIL})`],
  ['이전 국가', '독일(EU 클라우드 서버). 수탁자 법인은 미국에 있다.'],
  ['이전 시기와 방법', '서비스를 이용할 때 네트워크로 수시 전송'],
  ['이전 항목', '위 수집 항목과 동일'],
  ['이용 목적', '서비스 이용 분석'],
  ['보유 기간', '수집일로부터 1년'],
];

function TransferTable() {
  return (
    <dl className="overflow-hidden rounded-lg border border-border/50 bg-card">
      {TRANSFER_ROWS.map(([label, value]) => (
        <div key={label} className="flex flex-col gap-1 border-b border-border/30 px-4 py-3 last:border-b-0 sm:flex-row sm:items-baseline sm:gap-4">
          <dt className="shrink-0 text-sm font-medium text-muted-foreground sm:w-32">{label}</dt>
          <dd className="text-pretty text-base text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 개인정보 처리방침 공개 페이지. 현재는 서비스 이용 분석(PostHog) 고지만 담는다. */
export default function PrivacyPolicyPage() {
  return (
    <ReadingColumn className="min-h-screen space-y-6 py-8">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">개인정보 처리방침</h1>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-foreground">서비스 이용 분석 (PostHog)</h2>
        <p className="text-base leading-relaxed text-foreground">
          매일 글쓰기 친구들은 서비스를 개선하기 위해 어떤 화면에서 사용자가 머물고 떠나는지 분석한다.
          이를 위해 PostHog를 사용한다.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-foreground">수집 항목</h2>
        <ul className="list-disc space-y-1 pl-5 text-base leading-relaxed text-foreground">
          <li>방문한 화면 경로, 글쓰기 화면 진입·작성 시작·발행 여부, 알림 클릭, 신청 흐름 단계</li>
          <li>계정 식별자(내부 사용자 ID)</li>
          <li>브라우저 종류와 같은 기본 접속 정보</li>
        </ul>
        <p className="text-base leading-relaxed text-foreground">
          이름, 이메일, 닉네임, 글 내용, 댓글 내용은 수집하지 않는다. 화면 녹화(세션 리플레이)는 사용하지 않는다.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-foreground">이용 목적</h2>
        <p className="text-base leading-relaxed text-foreground">
          서비스 개선과 이용 흐름 분석에만 쓴다. 광고나 제3자 제공에는 쓰지 않는다.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-foreground">처리 위탁과 국외 이전</h2>
        <p className="text-base leading-relaxed text-foreground">
          위 분석은 PostHog Inc.에 위탁한다. 개인정보 보호법 제28조의8 제1항 제3호 가목에 따른 국외 이전이다.
        </p>
        <TransferTable />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-foreground">문의와 삭제 요청</h2>
        <p className="text-base leading-relaxed text-foreground">
          수집 정보의 열람·삭제는{' '}
          <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>로 요청할 수 있다.
        </p>
      </section>
    </ReadingColumn>
  );
}
