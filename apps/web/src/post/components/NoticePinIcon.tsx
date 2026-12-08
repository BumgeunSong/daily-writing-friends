import { Pin } from 'lucide-react';

/** pin된 공지 표시. 카드 배경은 일반 글과 같고, 구분은 이 아이콘과 뱃지뿐이다. */
export function NoticePinIcon() {
  return (
    <span role='img' aria-label='고정된 공지' className='ml-auto mt-0.5 flex shrink-0 self-start text-notice-icon'>
      <Pin aria-hidden className='size-4 rotate-[35deg] fill-current/20' />
    </span>
  );
}
