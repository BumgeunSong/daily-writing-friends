import { describe, expect, it } from 'vitest';
import {
  type NewsletterStatus,
  parseNewsletterStatus,
  parseNewsletterToggleResult,
  resolveInitialLinkView,
  resolveNewsletterRow,
  resolveViewAfterAction,
  shouldShowNewsletterCheckbox,
} from './newsletter';

const row = (over: Partial<Parameters<typeof resolveNewsletterRow>[0]> = {}) =>
  resolveNewsletterRow({ isLoading: false, isError: false, hasEmail: true, status: 'none', ...over });

describe('parseNewsletterStatus', () => {
  it('알 수 없는 값은 미응답으로 본다', () => {
    expect(parseNewsletterStatus('subscribed')).toBe('subscribed');
    expect(parseNewsletterStatus('unsubscribed')).toBe('unsubscribed');
    expect(parseNewsletterStatus('blocked')).toBe('blocked');
    expect(parseNewsletterStatus(null)).toBe('none');
    expect(parseNewsletterStatus('weird')).toBe('none');
  });
});

describe('parseNewsletterToggleResult', () => {
  it('이메일 없음은 미응답으로 뭉개지 않고 구분한다', () => {
    expect(parseNewsletterToggleResult('no_email')).toBe('no_email');
    expect(parseNewsletterToggleResult('subscribed')).toBe('subscribed');
    expect(parseNewsletterToggleResult(null)).toBe('none');
  });
});

describe('resolveNewsletterRow', () => {
  it('수신 거부와 미응답은 모두 꺼진 스위치다', () => {
    expect(row({ status: 'none' })).toBe('switch-off');
    expect(row({ status: 'unsubscribed' })).toBe('switch-off');
    expect(row({ status: 'subscribed' })).toBe('switch-on');
  });
  it('이메일이 없으면 스위치 대신 등록 버튼이다', () => {
    expect(row({ hasEmail: false, status: 'subscribed' })).toBe('register-email');
  });
  it('차단된 주소는 확인 필요 상태다', () => {
    expect(row({ status: 'blocked' })).toBe('check-email');
  });
  it('조회 실패는 꺼진 스위치로 숨기지 않는다', () => {
    expect(row({ isError: true })).toBe('error');
    expect(row({ isLoading: true, isError: true })).toBe('loading');
  });
});

describe('shouldShowNewsletterCheckbox', () => {
  const show = (hasEmail: boolean, status: NewsletterStatus) => shouldShowNewsletterCheckbox({ hasEmail, status });
  it('미응답과 수신 거부한 사람에게만 보인다', () => {
    expect(show(true, 'none')).toBe(true);
    expect(show(true, 'unsubscribed')).toBe(true);
    expect(show(true, 'subscribed')).toBe(false);
    expect(show(true, 'blocked')).toBe(false);
    expect(show(false, 'none')).toBe(false);
  });
});

describe('링크 페이지 화면', () => {
  it('열기만 한 첫 화면은 현재 상태를 따른다', () => {
    expect(resolveInitialLinkView('consent', 'none')).toBe('confirm');
    expect(resolveInitialLinkView('consent', 'unsubscribed')).toBe('confirm');
    expect(resolveInitialLinkView('consent', 'subscribed')).toBe('already');
    expect(resolveInitialLinkView('unsubscribe', 'subscribed')).toBe('confirm');
    expect(resolveInitialLinkView('unsubscribe', 'none')).toBe('confirm');
    expect(resolveInitialLinkView('unsubscribe', 'unsubscribed')).toBe('already');
    expect(resolveInitialLinkView('consent', 'blocked')).toBe('blocked');
    expect(resolveInitialLinkView('unsubscribe', 'blocked')).toBe('blocked');
  });
  it('버튼 뒤 화면은 서버가 돌려준 상태를 따른다', () => {
    expect(resolveViewAfterAction('consent', 'subscribed')).toBe('done');
    expect(resolveViewAfterAction('unsubscribe', 'unsubscribed')).toBe('done');
    expect(resolveViewAfterAction('resubscribe', 'subscribed')).toBe('resubscribed');
    expect(resolveViewAfterAction('resubscribe', 'blocked')).toBe('blocked');
    expect(resolveViewAfterAction('consent', 'blocked')).toBe('blocked');
  });
});

describe('이메일 확인 링크', () => {
  it('이전 주소가 차단돼 있어도 확인 화면이 열린다', () => {
    expect(resolveInitialLinkView('email_change', 'blocked')).toBe('confirm');
    expect(resolveInitialLinkView('email_change', 'none')).toBe('confirm');
    expect(resolveInitialLinkView('email_change', 'subscribed')).toBe('confirm');
  });
  it('확인 버튼 뒤에는 구독된 상태만 완료로 본다', () => {
    expect(resolveViewAfterAction('confirm_email', 'subscribed')).toBe('done');
    expect(resolveViewAfterAction('confirm_email', 'none')).toBe('confirm');
    expect(resolveViewAfterAction('confirm_email', 'blocked')).toBe('confirm');
  });
});
