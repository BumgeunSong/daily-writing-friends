import { describe, expect, it } from 'vitest';
import {
  MORE_FROM_AUTHOR_LIMIT,
  selectMoreFromAuthorCards,
  type MoreFromAuthorRow,
} from './moreFromAuthor';

function makeRow(overrides: Partial<MoreFromAuthorRow> = {}): MoreFromAuthorRow {
  return {
    id: 'p1',
    boardId: 'b1',
    title: '제목',
    contentPreview: '<p>미리보기</p>',
    ...overrides,
  };
}

const AUTHOR_ID = 'author-1';

function select(rows: MoreFromAuthorRow[], overrides: { currentPostId?: string; blockedAuthorIds?: string[] } = {}) {
  return selectMoreFromAuthorCards({
    rows,
    currentPostId: 'current',
    authorId: AUTHOR_ID,
    blockedAuthorIds: [],
    ...overrides,
  });
}

describe('selectMoreFromAuthorCards', () => {
  it('현재 글은 후보에서 빠진다', () => {
    const cards = select([makeRow({ id: 'current' }), makeRow({ id: 'other' })]);

    expect(cards.map((card) => card.postId)).toEqual(['other']);
  });

  it('현재 글이 앞에 끼어 있어도 최대 개수를 채운다', () => {
    const rows = ['current', 'a', 'b', 'c'].map((id) => makeRow({ id }));

    expect(select(rows)).toHaveLength(MORE_FROM_AUTHOR_LIMIT);
  });

  it('현재 글이 중간에 끼어 있어도 순서를 유지하며 뺀다', () => {
    const rows = ['a', 'current', 'b', 'c'].map((id) => makeRow({ id }));

    expect(select(rows).map((card) => card.postId)).toEqual(['a', 'b', 'c']);
  });

  it('받은 순서(최신순)를 유지하고 최대 3개만 돌려준다', () => {
    const rows = ['a', 'b', 'c', 'd'].map((id) => makeRow({ id }));

    expect(select(rows).map((card) => card.postId)).toEqual(['a', 'b', 'c']);
  });

  it('글이 1~2개뿐이면 있는 만큼만 돌려준다', () => {
    expect(select([makeRow({ id: 'a' })])).toHaveLength(1);
    expect(select([makeRow({ id: 'a' }), makeRow({ id: 'b' })])).toHaveLength(2);
  });

  it('후보가 없으면 빈 배열이다', () => {
    expect(select([])).toEqual([]);
    expect(select([makeRow({ id: 'current' })])).toEqual([]);
  });

  it('작성자가 차단 목록에 있으면 비어 있다', () => {
    const cards = select([makeRow({ id: 'a' })], { blockedAuthorIds: ['x', AUTHOR_ID] });

    expect(cards).toEqual([]);
  });

  it('차단 목록에 없는 작성자는 영향이 없다', () => {
    const cards = select([makeRow({ id: 'a' })], { blockedAuthorIds: ['someone-else'] });

    expect(cards).toHaveLength(1);
  });

  it('카드는 글 위치(boardId, postId)와 제목을 담는다', () => {
    const [card] = select([makeRow({ id: 'a', boardId: 'b9', title: '다른 보드 글' })]);

    expect(card).toMatchObject({ postId: 'a', boardId: 'b9', title: '다른 보드 글' });
  });

  describe('발췌문', () => {
    it('HTML 태그를 벗긴 텍스트로 만든다', () => {
      const [card] = select([makeRow({ contentPreview: '<p>첫 문단</p><p>둘째 문단</p>' })]);

      expect(card.excerpt).toBe('첫 문단\n둘째 문단');
    });

    describe('content_preview가 500자에서 잘려 태그나 엔티티가 끊긴 경우', () => {
      it.each([
        ['여는 태그의 속성 중간', '<p>가나다<a href="https://exam', '가나다'],
        ['여는 태그 이름 중간', '<p>가나다<a', '가나다'],
        ['닫는 태그 중간', '<p>가나다</', '가나다'],
        ['태그 시작 기호만', '<p>가나다<', '가나다'],
        ['엔티티 중간', '<p>가나다 &am', '가나다'],
        ['숫자 엔티티 중간', '<p>가나다 &#39', '가나다'],
      ])('%s에서 끊겨도 파편을 발췌문에 남기지 않는다', (_label, contentPreview, expectedExcerpt) => {
        const [card] = select([makeRow({ contentPreview })]);

        expect(card.excerpt).toBe(expectedExcerpt);
      });

      it('완결된 태그와 엔티티는 그대로 해석한다', () => {
        const [card] = select([makeRow({ contentPreview: '<p>a &amp; b <strong>c</strong></p>' })]);

        expect(card.excerpt).toBe('a & b c');
      });

      it('끊긴 파편만 남는 미리보기는 발췌문이 없다', () => {
        const [card] = select([makeRow({ contentPreview: '<img src="https://exam' })]);

        expect(card.excerpt).toBeNull();
      });
    });

    it.each([
      ['null', null],
      ['빈 문자열', ''],
      ['공백뿐', '   '],
      ['빈 태그뿐', '<p></p>'],
    ])('미리보기가 %s이면 발췌문이 없다', (_label, contentPreview) => {
      const [card] = select([makeRow({ contentPreview })]);

      expect(card.excerpt).toBeNull();
    });
  });
});
