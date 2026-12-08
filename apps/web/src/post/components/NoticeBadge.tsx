interface NoticeBadgeProps {
  text: string;
}

/**
 * 공지 뱃지. 자유 문구(최대 20자)라 길면 말줄임 없이 줄바꿈한다.
 * 글 카드와 상세에서만 쓴다. 댓글과 답글에는 쓰지 않는다.
 */
export function NoticeBadge({ text }: NoticeBadgeProps) {
  return (
    <span className='inline-flex min-h-5 max-w-full items-center rounded-full border border-notice-border bg-notice px-2 py-0.5 text-[11px] font-semibold leading-tight tracking-[0.01em] text-notice-foreground'>
      {text}
    </span>
  );
}
