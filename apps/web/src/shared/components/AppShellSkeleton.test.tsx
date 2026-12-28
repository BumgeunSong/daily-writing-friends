import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AppShellSkeleton } from './AppShellSkeleton';

describe('AppShellSkeleton', () => {
  it('보조 기술에 로딩 중인 상태로 알린다', () => {
    render(<AppShellSkeleton />);

    expect(screen.getByRole('status', { name: '불러오는 중' })).toHaveAttribute('aria-busy', 'true');
  });

  it('실제 화면에 없는 헤더나 문구를 그리지 않는다', () => {
    render(<AppShellSkeleton />);

    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.queryByText('매일 글쓰기 프렌즈')).not.toBeInTheDocument();
  });

  it('장식 로고는 보조 기술에서 숨긴다', () => {
    const { container } = render(<AppShellSkeleton />);

    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});
