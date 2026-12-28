import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PrivacyPolicyPage from '@/user/components/PrivacyPolicyPage';
import { EFFECTIVE_DATE, OFFICER, SECTIONS } from '@/user/components/privacyPolicyContent';

describe('PrivacyPolicyPage', () => {
  it('모든 절의 제목을 보여 준다', () => {
    render(<PrivacyPolicyPage />);
    expect(screen.getByRole('heading', { level: 1, name: '개인정보 처리방침' })).toBeTruthy();
    for (const section of SECTIONS) {
      expect(screen.getByRole('heading', { level: 2, name: section.title })).toBeTruthy();
    }
  });

  it('서비스 이용 분석 절이 세션 리플레이를 쓰지 않는다고 밝힌다', () => {
    render(<PrivacyPolicyPage />);
    expect(screen.getByText(/세션 리플레이\)는 사용하지 않는다/)).toBeTruthy();
  });

  it('국외 이전 표마다 이전받는 자, 국가, 항목, 목적, 보유 기간을 갖춘다', () => {
    const overseas = SECTIONS.find((s) => s.id === 'overseas');
    const tables = overseas?.blocks.filter((b) => b.kind === 'table') ?? [];
    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) {
      if (table.kind !== 'table') continue;
      expect(table.rows.map(([label]) => label)).toEqual(['이전받는 자', '이전 국가', '이전 항목', '이용 목적', '보유 기간']);
    }
  });

  it('개인정보 보호책임자와 시행일을 보여 준다', () => {
    render(<PrivacyPolicyPage />);
    expect(screen.getByText(OFFICER.name)).toBeTruthy();
    expect(screen.getByText(OFFICER.email)).toBeTruthy();
    expect(screen.getByText(`시행일: ${EFFECTIVE_DATE}`)).toBeTruthy();
  });

  it('휴대전화 번호를 싣지 않는다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    expect(container.textContent).not.toMatch(/01[016789][-\s]?\d{3,4}[-\s]?\d{4}/);
  });

  it('미확정 표시를 싣지 않는다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    expect(container.textContent).not.toContain('확인 필요');
  });

  it('호스팅은 Vercel만 적고 Firebase는 이미지 저장으로만 적는다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    const text = container.textContent ?? '';
    expect(text).not.toContain('Firebase Hosting');
    expect(screen.getAllByText('웹 서비스 호스팅')).toHaveLength(2);
    expect(screen.getByText('과거에 업로드한 이미지 저장')).toBeTruthy();
  });

  it('후원 서비스 정보는 수집 항목에 싣지 않는다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    expect(container.textContent).not.toContain('Fairy');
  });
});
