import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { PostVisibility } from '@/post/model/Post';
import { PostVisibilityBadge } from './PostVisibilityBadge';

const setup = () => userEvent.setup({ delay: null });
const badge = () => screen.getByRole('button', { name: /공개 범위: 모든 회원/ });

describe('PostVisibilityBadge', () => {
  it('opens the one-line description when focused with the keyboard and keeps it open on Enter', async () => {
    const user = setup();
    render(<PostVisibilityBadge visibility={PostVisibility.MEMBERS} />);

    await user.tab();
    expect(badge()).toHaveFocus();
    expect((await screen.findAllByText('로그인한 모든 회원이 볼 수 있어요')).length).toBeGreaterThan(0);

    await user.keyboard('{Enter}');
    expect(screen.getAllByText('로그인한 모든 회원이 볼 수 있어요').length).toBeGreaterThan(0);
  });

  it('does not add aria-describedby on top of the description already in the label', async () => {
    const user = setup();
    render(<PostVisibilityBadge visibility={PostVisibility.MEMBERS} />);

    await user.tab();
    await screen.findAllByText('로그인한 모든 회원이 볼 수 있어요');

    expect(badge()).not.toHaveAttribute('aria-describedby');
    expect(badge()).toHaveAccessibleName('공개 범위: 모든 회원. 로그인한 모든 회원이 볼 수 있어요');
  });

  it('opens on click and closes with Escape', async () => {
    const user = setup();
    render(<PostVisibilityBadge visibility={PostVisibility.PRIVATE} />);

    await user.click(screen.getByRole('button', { name: /공개 범위: 나만/ }));
    expect((await screen.findAllByText('나만 볼 수 있어요')).length).toBeGreaterThan(0);

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });
});
