import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { WritingStats } from '@/stats/model/WritingStats';
import { UserPostingStatsCard } from './UserPostingStatsCard';

const stats: WritingStats = {
  user: { id: 'u1', nickname: '글쓰는곰', realname: null, profilePhotoURL: null, bio: null },
  contributions: [],
  badges: [],
  recentStreak: 0,
};

describe('UserPostingStatsCard 30% 규칙 칩', () => {
  it('내 카드에 6개 이상이면 충족 문구를 보여 준다', () => {
    render(<UserPostingStatsCard stats={stats} isCurrentUser cohortChip={{ status: 'ready', count: 6 }} />);
    expect(screen.getByRole('img', { name: '이번 기수 6개 작성, 다음 기수 신청 조건 충족' })).toBeTruthy();
    expect(screen.getByText('다음 기수 신청 조건을 채웠어요')).toBeTruthy();
  });

  it('내 카드에 5개면 남은 개수를 글자로 알린다', () => {
    render(<UserPostingStatsCard stats={stats} isCurrentUser cohortChip={{ status: 'ready', count: 5 }} />);
    expect(screen.getByRole('img', { name: '이번 기수 5개 작성, 다음 기수 신청 조건까지 1개 남음' })).toBeTruthy();
    expect(screen.getByText('1개만 더 쓰면 다음 기수 신청 조건을 채워요')).toBeTruthy();
  });

  it('0개도 칩을 보여 준다', () => {
    render(<UserPostingStatsCard stats={stats} isCurrentUser cohortChip={{ status: 'ready', count: 0 }} />);
    expect(screen.getByText('6개를 쓰면 다음 기수 신청 조건을 채워요')).toBeTruthy();
  });

  it('다른 사람 카드에는 글 수가 넘어와도 칩이 없다', () => {
    render(<UserPostingStatsCard stats={stats} cohortChip={{ status: 'ready', count: 7 }} />);
    expect(screen.queryByRole('img', { name: /이번 기수/ })).toBeNull();
  });

  it.each([{ status: 'none' }, { status: 'error' }] as const)('상태가 $status이면 내 카드에도 칩이 없다', (state) => {
    render(<UserPostingStatsCard stats={stats} isCurrentUser cohortChip={state} />);
    expect(screen.queryByRole('img', { name: /이번 기수/ })).toBeNull();
    expect(screen.queryByText(/다음 기수 신청 조건/)).toBeNull();
  });

  it('로딩 중에는 칩 대신 보이지 않는 자리만 둔다', () => {
    const { container } = render(<UserPostingStatsCard stats={stats} isCurrentUser cohortChip={{ status: 'loading' }} />);
    expect(screen.queryByRole('img', { name: /이번 기수/ })).toBeNull();
    expect(container.querySelectorAll('[aria-hidden="true"].invisible, span.h-5[aria-hidden="true"]').length).toBe(2);
  });
});
