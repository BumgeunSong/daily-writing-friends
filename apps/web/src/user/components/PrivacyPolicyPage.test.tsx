import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PrivacyPolicyPage from '@/user/components/PrivacyPolicyPage';

describe('PrivacyPolicyPage', () => {
  it('PostHog 수집 항목과 국외 이전 항목을 보여 준다', () => {
    render(<PrivacyPolicyPage />);
    expect(screen.getByRole('heading', { name: '개인정보 처리방침' })).toBeTruthy();
    for (const label of ['이전받는 자', '이전 국가', '이전 시기와 방법', '이전 항목', '이용 목적', '보유 기간']) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
  });

  it('세션 리플레이를 쓰지 않는다고 밝힌다', () => {
    render(<PrivacyPolicyPage />);
    expect(screen.getByText(/세션 리플레이\)는 사용하지 않는다/)).toBeTruthy();
  });
});
