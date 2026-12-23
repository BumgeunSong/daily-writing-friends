import { Ban, Check, Mail } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/shared/ui/button';

const AVATAR_URL = '/maegeul-poodle-avatar.webp';

type Badge = 'avatar' | 'success' | 'mail' | 'blocked';

function BadgeIcon({ badge }: { badge: Badge }) {
  if (badge === 'avatar') {
    return (
      <img
        src={AVATAR_URL}
        alt=""
        width={72}
        height={72}
        className="size-[72px] rounded-full bg-muted object-cover ring-1 ring-black/10 dark:ring-white/10"
      />
    );
  }
  if (badge === 'success') {
    return (
      <div className="flex size-[72px] items-center justify-center rounded-full bg-[hsl(var(--success)/0.14)] text-[hsl(var(--success))]">
        <Check className="size-8" strokeWidth={2.5} />
      </div>
    );
  }
  return (
    <div className="flex size-[72px] items-center justify-center rounded-full bg-muted text-muted-foreground">
      {badge === 'mail' ? <Mail className="size-8" /> : <Ban className="size-8" />}
    </div>
  );
}

export interface NewsletterLinkAction {
  label: string;
  onClick: () => void;
  variant: 'cta' | 'default' | 'outline' | 'ghost';
  busy?: boolean;
}

interface NewsletterLinkCardProps {
  badge: Badge;
  title: string;
  description: string;
  errorLine?: string;
  actions: NewsletterLinkAction[];
  fine?: ReactNode;
}

/** 로그인 없는 뉴스레터 링크 페이지의 중앙 카드. 앱 내비게이션이 없는 단독 화면이다. */
export function NewsletterLinkCard({ badge, title, description, errorLine, actions, fine }: NewsletterLinkCardProps) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
      <div className="reading-shadow flex w-full max-w-md flex-col items-center rounded-lg border border-border/50 bg-card px-6 pb-6 pt-8 text-center md:px-10 md:pb-8 md:pt-10">
        <BadgeIcon badge={badge} />
        <h1 className="mt-5 text-balance break-keep text-[22px] font-semibold leading-snug tracking-tight text-foreground md:text-2xl">
          {title}
        </h1>
        <p className="mt-3 text-balance break-keep text-[15px] leading-relaxed text-muted-foreground">{description}</p>
        {errorLine ? (
          <p role="alert" className="mt-3 text-[13px] text-destructive">
            {errorLine}
          </p>
        ) : null}
        <div className="mt-7 flex w-full flex-col gap-2">
          {actions.map((action) => (
            <Button
              key={action.label}
              type="button"
              variant={action.variant}
              size="lg"
              className="h-11 w-full"
              disabled={action.busy}
              onClick={action.onClick}
            >
              {action.busy ? '처리하는 중…' : action.label}
            </Button>
          ))}
        </div>
        {fine ? (
          <p className="mt-4 text-balance break-keep text-xs leading-relaxed text-muted-foreground">{fine}</p>
        ) : null}
      </div>
    </div>
  );
}
