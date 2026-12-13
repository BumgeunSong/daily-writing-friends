import { describe, expect, it } from 'vitest';
import { parseOpenchatRow } from './openchat';

describe('parseOpenchatRow', () => {
  it('링크와 참여코드가 있으면 앞뒤 공백을 지운 값을 돌려준다', () => {
    expect(
      parseOpenchatRow({ link: ' https://open.kakao.com/o/example ', join_code: ' testcode ' }),
    ).toEqual({ link: 'https://open.kakao.com/o/example', joinCode: 'testcode' });
  });

  it.each([
    ['행이 없을 때', null],
    ['둘 다 null', { link: null, join_code: null }],
    ['링크만 있을 때', { link: 'https://open.kakao.com/o/example', join_code: null }],
    ['참여코드만 있을 때', { link: null, join_code: 'testcode' }],
    ['공백뿐인 링크', { link: '   ', join_code: 'testcode' }],
    ['빈 참여코드', { link: 'https://open.kakao.com/o/example', join_code: '' }],
  ])('%s: null', (_label, row) => {
    expect(parseOpenchatRow(row)).toBeNull();
  });

  it.each(['javascript:alert(1)', 'http://open.kakao.com/o/example', 'not a url'])(
    'https가 아닌 링크(%s)는 거부한다',
    (link) => {
      expect(parseOpenchatRow({ link, join_code: 'testcode' })).toBeNull();
    },
  );
});
