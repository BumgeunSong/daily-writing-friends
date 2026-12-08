import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { NoticeCtaButton } from './NoticeCtaButton';

function renderCta(url: string) {
  return render(
    <MemoryRouter>
      <NoticeCtaButton cta={{ label: '지원하기', url }} />
    </MemoryRouter>,
  );
}

describe('NoticeCtaButton', () => {
  it('내부 경로는 같은 탭 링크이고 외부 링크 아이콘이 없다', () => {
    const { container } = renderCta('/support');
    const link = screen.getByRole('link', { name: '지원하기' });
    expect(link).toHaveAttribute('href', '/support');
    expect(link).not.toHaveAttribute('target');
    expect(container.querySelector('svg')).toBeNull();
  });

  it('외부 https는 새 탭, noopener noreferrer, 외부 링크 아이콘을 쓴다', () => {
    const { container } = renderCta('https://example.com/a');
    const link = screen.getByRole('link', { name: /지원하기/ });
    expect(link).toHaveAttribute('href', 'https://example.com/a');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', 'http://example.com', '//evil.com'])(
    '위험한 링크 %s는 버튼을 만들지 않는다',
    (url) => {
      renderCta(url);
      expect(screen.queryByRole('link')).toBeNull();
    },
  );
});
