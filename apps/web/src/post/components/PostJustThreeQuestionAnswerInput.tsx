import { useEffect, useRef, type ChangeEvent } from 'react';
import {
  countNonWhitespaceCharacters,
  isWithinCharacterLimit,
  truncateToNonWhitespaceLimit,
} from '@/post/utils/topicInputUtils';
import { Textarea } from '@/shared/ui/textarea';
import { cn } from '@/shared/utils/cn';

export const MAX_ANSWER_LENGTH = 30;

interface PostJustThreeQuestionAnswerInputProps {
  value: string;
  onChange: (value: string) => void;
  questionLabelId: string;
  question: string;
  /** 앞 줄은 다음줄을 누른 뒤 수정할 수 없다. */
  disabled?: boolean;
  className?: string;
}

/** 줄마다 하나씩 쌓인다. 새 줄이 마운트되거나 질문이 바뀌면 포커스를 가져가 모바일 키보드가 닫히지 않게 한다. 잠긴 줄의 focus()는 무시된다. */
export function PostJustThreeQuestionAnswerInput({
  value,
  onChange,
  questionLabelId,
  question,
  disabled = false,
  className,
}: PostJustThreeQuestionAnswerInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textareaRef.current?.focus();
  }, [question]);

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const truncated = isWithinCharacterLimit(e.target.value, MAX_ANSWER_LENGTH)
      ? e.target.value
      : truncateToNonWhitespaceLimit(e.target.value, MAX_ANSWER_LENGTH);
    onChange(truncated);
  };

  const currentCharacterCount = countNonWhitespaceCharacters(value);

  return (
    <div className={className}>
      <Textarea
        ref={textareaRef}
        value={value}
        disabled={disabled}
        onChange={handleChange}
        aria-labelledby={questionLabelId}
        placeholder="30자 이내로 답해보세요"
        className={cn('reading-focus min-h-[4.5rem] resize-none bg-input border-border', disabled && 'opacity-60')}
        rows={3}
      />
      <p
        aria-live="polite"
        className={cn('mt-1 text-right text-xs text-muted-foreground tabular-nums')}
      >
        {currentCharacterCount}/{MAX_ANSWER_LENGTH}
      </p>
    </div>
  );
}
