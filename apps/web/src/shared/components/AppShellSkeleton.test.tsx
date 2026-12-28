import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AppShellSkeleton } from './AppShellSkeleton';

describe('AppShellSkeleton', () => {
  it('보조 기술에 로딩 상태로 알린다', () => {
    render(<AppShellSkeleton />);

    expect(screen.getByRole('status', { name: '불러오는 중' })).toBeInTheDocument();
  });

  it('index.html 정적 셸과 같은 앱 이름을 상단 바에 둔다', () => {
    render(<AppShellSkeleton />);

    expect(screen.getByText('매일 글쓰기 프렌즈')).toBeInTheDocument();
  });
});
