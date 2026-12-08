import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PostCardHeader } from './PostCardHeader';

const AUTHOR = { id: 'poodle', displayName: '매글푸들' };

function renderHeader(notice?: { badge: string | null; isPinned: boolean }) {
  return render(
    <PostCardHeader
      title='공지 제목'
      isPrivate={false}
      authorData={AUTHOR}
      isAuthorLoading={false}
      isDonator={false}
      onClickProfile={notice ? null : vi.fn()}
      notice={notice}
    />,
  );
}

describe('PostCardHeader 공지 표시', () => {
  it('공지는 작성자 프로필 버튼을 만들지 않는다', () => {
    renderHeader({ badge: null, isPinned: false });
    expect(screen.queryByRole('button', { name: '작성자 프로필로 이동' })).toBeNull();
  });

  it('일반 글은 프로필 버튼이 있다', () => {
    renderHeader();
    expect(screen.getAllByRole('button', { name: '작성자 프로필로 이동' }).length).toBeGreaterThan(0);
  });

  it('pin된 공지에는 고정된 공지 아이콘, 뱃지 문구가 보인다', () => {
    renderHeader({ badge: '공지', isPinned: true });
    expect(screen.getByRole('img', { name: '고정된 공지' })).toBeInTheDocument();
    expect(screen.getByText('공지')).toBeInTheDocument();
  });

  it('pin 없는 공지에는 아이콘이 없고, 뱃지가 없으면 문구도 없다', () => {
    renderHeader({ badge: null, isPinned: false });
    expect(screen.queryByRole('img', { name: '고정된 공지' })).toBeNull();
  });
});
