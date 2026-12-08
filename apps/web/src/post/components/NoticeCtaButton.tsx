import { ExternalLink } from 'lucide-react';
import type { PostNotice } from '@/post/model/Post';
import { parseNoticeCtaUrl } from '@/post/utils/noticeRules';
import { Link } from '@/shared/navigation';
import { Button } from '@/shared/ui/button';

interface NoticeCtaButtonProps {
  cta: NonNullable<PostNotice['cta']>;
}

/**
 * 공지 상세 본문 끝의 CTA 버튼 하나. 링크는 렌더링 직전에 다시 검증하므로
 * 허용되지 않는 scheme은 버튼을 만들지 않는다.
 * 내부 경로는 같은 탭, 외부 https는 새 탭과 외부 링크 아이콘.
 */
export function NoticeCtaButton({ cta }: NoticeCtaButtonProps) {
  const target = parseNoticeCtaUrl(cta.url);
  if (!target) return null;

  const className = 'h-11 w-full px-6 sm:w-auto sm:min-w-[200px]';

  return (
    <div className='mt-8'>
      <Button variant='cta' className={className} asChild>
        {target.kind === 'external' ? (
          <a href={target.href} target='_blank' rel='noopener noreferrer'>
            {cta.label}
            <ExternalLink aria-hidden />
            <span className='sr-only'>(새 탭에서 열림)</span>
          </a>
        ) : (
          <Link to={target.href}>{cta.label}</Link>
        )}
      </Button>
    </div>
  );
}
