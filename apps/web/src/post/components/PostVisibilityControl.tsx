import { Check, ChevronDown } from 'lucide-react';
import { useRef, useState, type KeyboardEvent } from 'react';
import type { PostVisibility } from '@/post/model/Post';
import {
  POST_VISIBILITY_COPY,
  POST_VISIBILITY_ORDER,
  requiresWidenConfirmation,
} from '@/post/utils/postVisibility';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { Button } from '@/shared/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { cn } from '@/shared/utils/cn';
import { PostVisibilityIcon } from './PostVisibilityIcon';

interface PostVisibilityControlProps {
  value: PostVisibility;
  onChange: (next: PostVisibility) => void;
  /** 이 값이 기본값이다. 기본에서 벗어나면 칩에 색을 입혀 알린다. */
  defaultValue: PostVisibility;
  disabled?: boolean;
}

/**
 * 작성과 수정 화면이 함께 쓰는 공개 범위 컨트롤. 헤더 오른쪽 슬롯에 놓는 작은 칩 + Popover다.
 * '나만'에서 더 넓은 범위로 바꾸려 하면 확인을 받은 뒤에 반영한다.
 */
export function PostVisibilityControl({ value, onChange, defaultValue, disabled }: PostVisibilityControlProps) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<PostVisibility | null>(null);
  const isChanged = value !== defaultValue;
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // 라디오 그룹의 화살표 키 이동. 포커스만 옮기고, 고르는 건 Enter나 Space다.
  // 화살표로 바로 고르면 '나만'에서 지나가기만 해도 확인 dialog가 뜬다.
  const moveFocus = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const current = optionRefs.current.findIndex((node) => node === document.activeElement);
    const next = (current + step + POST_VISIBILITY_ORDER.length) % POST_VISIBILITY_ORDER.length;
    optionRefs.current[next]?.focus();
  };

  const select = (next: PostVisibility) => {
    setOpen(false);
    if (next === value) return;
    if (requiresWidenConfirmation(value, next)) {
      setPending(next);
      return;
    }
    onChange(next);
  };

  const confirmWiden = () => {
    if (pending) onChange(pending);
    setPending(null);
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type='button'
            variant='ghost'
            disabled={disabled}
            aria-label={`공개 범위: ${POST_VISIBILITY_COPY[value].label}`}
            className={cn(
              'h-9 gap-1.5 px-2 sm:px-3',
              isChanged
                ? 'bg-accent/10 text-accent hover:bg-accent/15 hover:text-accent data-[state=open]:bg-accent/15'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground data-[state=open]:bg-muted',
            )}
          >
            <PostVisibilityIcon visibility={value} />
            <span className='hidden sm:inline'>{POST_VISIBILITY_COPY[value].label}</span>
            <ChevronDown aria-hidden='true' className='!size-3.5' />
          </Button>
        </PopoverTrigger>
        <PopoverContent align='end' collisionPadding={12} className='w-72 max-w-[calc(100vw-1.5rem)] p-1.5'>
          <div role='radiogroup' aria-label='공개 범위' className='flex flex-col gap-0.5'>
            {POST_VISIBILITY_ORDER.map((visibility, index) => {
              const copy = POST_VISIBILITY_COPY[visibility];
              const selected = visibility === value;
              return (
                <button
                  key={visibility}
                  ref={(node) => {
                    optionRefs.current[index] = node;
                  }}
                  type='button'
                  role='radio'
                  aria-checked={selected}
                  tabIndex={selected ? 0 : -1}
                  onKeyDown={moveFocus}
                  onClick={() => select(visibility)}
                  className={cn(
                    'flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-2 text-left transition-colors reading-focus',
                    selected ? 'bg-muted' : 'hover:bg-muted/60',
                  )}
                >
                  <PostVisibilityIcon visibility={visibility} className='size-4 shrink-0 text-muted-foreground' />
                  <span className='flex min-w-0 flex-1 flex-col'>
                    <span className='text-sm font-medium text-foreground'>
                      {copy.label}
                      {visibility === defaultValue && (
                        <span className='ml-1.5 text-xs font-normal text-muted-foreground'>기본</span>
                      )}
                    </span>
                    <span className='text-xs text-muted-foreground'>{copy.optionDescription}</span>
                  </span>
                  {selected && <Check aria-hidden='true' className='size-4 shrink-0 text-foreground' />}
                </button>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>

      <AlertDialog open={pending !== null} onOpenChange={(next) => !next && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>정말로 공개하시겠어요?</AlertDialogTitle>
            <AlertDialogDescription>다른 사람이 글 내용을 볼 수 있게 돼요.</AlertDialogDescription>
          </AlertDialogHeader>
          {/* 모바일에서도 취소가 위, 공개하기가 아래다. 기본 푸터는 모바일에서 순서를 뒤집어 공개하기가 위로 간다. */}
          <AlertDialogFooter className='flex-col gap-2 sm:gap-0'>
            <AlertDialogCancel className='mt-0'>취소</AlertDialogCancel>
            <AlertDialogAction onClick={confirmWiden}>공개하기</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
