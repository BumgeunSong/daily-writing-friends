import { describe, expect, it } from 'vitest';
import {
  confirmButtonLabel,
  isPlausibleEmail,
  isSameEmail,
  requestFailureMessage,
  resolveAddressRow,
} from './newsletterEmail';

describe('isPlausibleEmail', () => {
  it('공백을 다듬고 형식을 본다', () => {
    expect(isPlausibleEmail(' a@b.co ')).toBe(true);
    expect(isPlausibleEmail('a@b')).toBe(false);
    expect(isPlausibleEmail('a b@c.co')).toBe(false);
    expect(isPlausibleEmail('')).toBe(false);
    expect(isPlausibleEmail('evil<victim@b.co>')).toBe(false);
    expect(isPlausibleEmail('a,b@c.co')).toBe(false);
    expect(isPlausibleEmail('a@b.co\nBcc: x@y.co')).toBe(false);
    expect(isPlausibleEmail(`${'a'.repeat(250)}@b.co`)).toBe(false);
  });
});

describe('isSameEmail', () => {
  it('대소문자와 공백을 무시한다', () => {
    expect(isSameEmail('A@B.co', ' a@b.CO')).toBe(true);
    expect(isSameEmail('a@b.co', 'c@b.co')).toBe(false);
  });
});

describe('resolveAddressRow', () => {
  it('구독 중인 주소는 받는 중이다', () => {
    expect(resolveAddressRow({ currentEmail: 'a@b.co', status: 'subscribed' })).toBe('receiving');
  });
  it('수신 거부와 미응답은 받지 않는 주소다', () => {
    expect(resolveAddressRow({ currentEmail: 'a@b.co', status: 'none' })).toBe('idle');
    expect(resolveAddressRow({ currentEmail: 'a@b.co', status: 'unsubscribed' })).toBe('idle');
  });
  it('주소가 없거나 막힌 주소는 바꿔야 한다', () => {
    expect(resolveAddressRow({ currentEmail: '  ', status: 'subscribed' })).toBe('needs-attention');
    expect(resolveAddressRow({ currentEmail: 'a@b.co', status: 'blocked' })).toBe('needs-attention');
  });
});

describe('confirmButtonLabel', () => {
  it('구독이 꺼져 있으면 구독까지 한다고 밝힌다', () => {
    expect(confirmButtonLabel('subscribed')).toBe('이 주소로 받기');
    expect(confirmButtonLabel('none')).toBe('확인하고 구독하기');
    expect(confirmButtonLabel('unsubscribed')).toBe('확인하고 구독하기');
    expect(confirmButtonLabel('blocked')).toBe('확인하고 구독하기');
  });
});

describe('requestFailureMessage', () => {
  it('거절 사유마다 안내가 있다', () => {
    expect(requestFailureMessage('throttled')).toBe('잠시 뒤에 다시 시도해 주세요');
    expect(requestFailureMessage('unchanged')).toBe('지금 받는 주소와 같아요');
    expect(requestFailureMessage('invalid_email')).toBe('이메일 주소를 확인해 주세요');
    expect(requestFailureMessage('no_pending')).toBe('확인을 기다리는 주소가 없어요');
  });
});
