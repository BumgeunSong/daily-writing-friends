import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PostVisibility } from '@/post/model/Post';

import { PostCardHeader } from './PostCardHeader';

const AUTHOR = { id: 'a1', displayName: '작성자' };

function renderHeader(props: { visibility?: PostVisibility; isPrivate?: boolean; notice?: { badge: string | null; isPinned: boolean } }) {
  return render(
    <PostCardHeader
      title='카드 제목'
      isPrivate={props.isPrivate ?? false}
      visibility={props.visibility}
      authorData={AUTHOR}
      isAuthorLoading={false}
      isDonator={false}
      onClickProfile={vi.fn()}
      notice={props.notice}
    />,
  );
}

describe('PostCardHeader 공개 범위 표시', () => {
  it.each([
    [PostVisibility.MEMBERS, '공개 범위: 모든 회원'],
    [PostVisibility.BOARD, '공개 범위: 같은 기수만'],
    [PostVisibility.PRIVATE, '공개 범위: 나만'],
  ])('%s 글은 범위 아이콘을 보인다', (visibility, label) => {
    renderHeader({ visibility, isPrivate: visibility === PostVisibility.PRIVATE });
    expect(screen.getByRole('img', { name: label })).toBeInTheDocument();
  });

  it('공지 카드에는 범위 아이콘을 두지 않는다', () => {
    renderHeader({ visibility: PostVisibility.BOARD, notice: { badge: null, isPinned: true } });
    expect(screen.queryByRole('img', { name: /공개 범위/ })).not.toBeInTheDocument();
  });

  it('visibility를 주지 않으면 기존처럼 나만 글에만 자물쇠를 둔다', () => {
    renderHeader({ isPrivate: true });
    expect(screen.getByLabelText('비공개 글')).toBeInTheDocument();
  });
});
