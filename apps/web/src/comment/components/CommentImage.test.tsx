import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/external/imageStorage', () => ({
  getPublicImageUrl: (_bucket: string, path: string) => `https://cdn.test/${path}`,
}));

import { CommentImage } from './CommentImage';

describe('CommentImage', () => {
  it('목록에서는 고정 alt의 썸네일을 보여 준다', () => {
    render(<CommentImage path='u1/20261208/a.png' />);

    expect(screen.getByAltText('댓글 이미지')).toHaveAttribute('src', 'https://cdn.test/u1/20261208/a.png');
  });

  it('클릭하면 확대 뷰어가 열리고 닫기로 닫힌다', async () => {
    const user = userEvent.setup({ delay: null });
    render(<CommentImage path='u1/20261208/a.png' />);

    await user.click(screen.getByRole('button', { name: '이미지 크게 보기' }));
    expect(screen.getAllByAltText('댓글 이미지')).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: '닫기' }));
    expect(screen.getAllByAltText('댓글 이미지')).toHaveLength(1);
  });
});
