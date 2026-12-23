import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PostVisibility } from '@/post/model/Post';
import { PostVisibilityControl } from './PostVisibilityControl';

function Harness({ initial, onChange }: { initial: PostVisibility; onChange?: (v: PostVisibility) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <PostVisibilityControl
      value={value}
      defaultValue={PostVisibility.BOARD}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

const setup = () => userEvent.setup({ delay: null });

describe('PostVisibilityControl', () => {
  it('shows the current value on the chip', () => {
    render(<Harness initial={PostVisibility.BOARD} />);
    expect(screen.getByRole('button', { name: '공개 범위: 같은 기수만' })).toBeInTheDocument();
  });

  it('changes between non-private levels without asking', async () => {
    const user = setup();
    const onChange = vi.fn();
    render(<Harness initial={PostVisibility.BOARD} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: /공개 범위/ }));
    await user.click(screen.getByRole('radio', { name: /모든 회원/ }));

    expect(onChange).toHaveBeenCalledWith(PostVisibility.MEMBERS);
    expect(screen.queryByText('정말로 공개하시겠어요?')).not.toBeInTheDocument();
  });

  it('asks before widening from private, and applies only after confirming', async () => {
    const user = setup();
    const onChange = vi.fn();
    render(<Harness initial={PostVisibility.PRIVATE} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: /공개 범위/ }));
    await user.click(screen.getByRole('radio', { name: /같은 기수만/ }));

    expect(screen.getByText('정말로 공개하시겠어요?')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: '공개하기' }));
    expect(onChange).toHaveBeenCalledWith(PostVisibility.BOARD);
  });

  it('keeps private when the confirmation is cancelled', async () => {
    const user = setup();
    const onChange = vi.fn();
    render(<Harness initial={PostVisibility.PRIVATE} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: /공개 범위/ }));
    await user.click(screen.getByRole('radio', { name: /모든 회원/ }));
    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '공개 범위: 나만' })).toBeInTheDocument();
  });

  it('does not ask when narrowing to private', async () => {
    const user = setup();
    const onChange = vi.fn();
    render(<Harness initial={PostVisibility.MEMBERS} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: /공개 범위/ }));
    await user.click(screen.getByRole('radio', { name: /나만/ }));

    expect(onChange).toHaveBeenCalledWith(PostVisibility.PRIVATE);
  });

  it('moves focus between options with the arrow keys without selecting them', async () => {
    const user = setup();
    const onChange = vi.fn();
    render(<Harness initial={PostVisibility.PRIVATE} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: /공개 범위/ }));
    const radios = screen.getAllByRole('radio');
    radios[2].focus();

    await user.keyboard('{ArrowUp}');
    expect(radios[1]).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(radios[0]).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(radios[2]).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(radios[0]).toHaveFocus();

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByText('정말로 공개하시겠어요?')).not.toBeInTheDocument();
  });

  it('gives only the selected option a tab stop', async () => {
    const user = setup();
    render(<Harness initial={PostVisibility.BOARD} />);

    await user.click(screen.getByRole('button', { name: /공개 범위/ }));

    const tabStops = screen.getAllByRole('radio').filter((radio) => radio.tabIndex === 0);
    expect(tabStops).toHaveLength(1);
    expect(tabStops[0]).toHaveAccessibleName(/같은 기수만/);
  });

  it('keeps cancel before publish on mobile instead of the reversed default footer', async () => {
    const user = setup();
    render(<Harness initial={PostVisibility.PRIVATE} />);

    await user.click(screen.getByRole('button', { name: /공개 범위/ }));
    await user.click(screen.getByRole('radio', { name: /같은 기수만/ }));

    const cancel = screen.getByRole('button', { name: '취소' });
    const publish = screen.getByRole('button', { name: '공개하기' });
    expect(cancel.compareDocumentPosition(publish) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const footer = cancel.parentElement as HTMLElement;
    expect(footer.className).toContain('flex-col');
    expect(footer.className).not.toContain('flex-col-reverse');
  });
});
