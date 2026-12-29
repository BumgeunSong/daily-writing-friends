// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  buildCommentImagePath,
  canSubmitComment,
  commentImageReducer,
  formatFileSize,
  hasVisibleText,
  isImageOnly,
  validateCommentImage,
  type CommentImageState,
} from '@/comment/utils/commentImage';

const MB = 1024 * 1024;
const fileOf = (name: string, type: string, size = 1000) => {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

describe('validateCommentImage', () => {
  it.each([
    ['a.jpg', 'image/jpeg'],
    ['a.png', 'image/png'],
    ['a.webp', 'image/webp'],
    ['a.gif', 'image/gif'],
  ])('%s는 허용한다', (name, type) => {
    expect(validateCommentImage(fileOf(name, type))).toEqual({ valid: true });
  });

  it('정확히 5MB는 허용한다', () => {
    expect(validateCommentImage(fileOf('a.png', 'image/png', 5 * MB))).toEqual({ valid: true });
  });

  it('5MB를 넘으면 선택한 파일 크기를 안내한다', () => {
    expect(validateCommentImage(fileOf('a.png', 'image/png', 7.2 * MB))).toEqual({
      valid: false,
      message: '이미지는 5MB까지 올릴 수 있어요. 선택한 파일은 7.2MB였어요.',
    });
  });

  it('지원하지 않는 형식이면 확장자를 안내한다', () => {
    expect(validateCommentImage(fileOf('a.HEIC', 'image/heic'))).toEqual({
      valid: false,
      message: 'JPEG, PNG, WebP, GIF만 올릴 수 있어요. 선택한 파일은 heic 형식이에요.',
    });
  });

  it('확장자가 없으면 MIME 하위 타입을 안내한다', () => {
    const result = validateCommentImage(fileOf('noext', 'image/svg+xml'));
    expect(result).toMatchObject({ valid: false });
    expect((result as { message: string }).message).toContain('svg+xml 형식');
  });

  it('형식과 크기가 모두 틀리면 형식 오류를 먼저 알린다', () => {
    const result = validateCommentImage(fileOf('a.heic', 'image/heic', 9 * MB));
    expect((result as { message: string }).message).toContain('JPEG, PNG, WebP, GIF');
  });

  it('MIME이 비어 있으면 확장자로 판단하지 않고 거부한다', () => {
    expect(validateCommentImage(fileOf('a.png', ''))).toMatchObject({ valid: false });
  });
});

describe('formatFileSize', () => {
  it('MB를 소수점 한 자리로 표시한다', () => {
    expect(formatFileSize(7.2 * MB)).toBe('7.2MB');
  });
});

describe('commentImageReducer', () => {
  const none: CommentImageState = { status: 'none' };

  it('선택하면 업로드 중이 된다', () => {
    expect(commentImageReducer(none, { type: 'select', previewUrl: 'blob:1' })).toEqual({
      status: 'uploading',
      previewUrl: 'blob:1',
    });
  });

  it('업로드가 끝나면 경로를 가진 완료 상태가 된다', () => {
    const uploading: CommentImageState = { status: 'uploading', previewUrl: 'blob:1' };
    expect(commentImageReducer(uploading, { type: 'uploaded', path: 'u/a.png' })).toEqual({
      status: 'uploaded',
      previewUrl: 'blob:1',
      path: 'u/a.png',
    });
  });

  it('업로드가 실패하면 미리보기를 유지한 실패 상태가 된다', () => {
    const uploading: CommentImageState = { status: 'uploading', previewUrl: 'blob:1' };
    expect(commentImageReducer(uploading, { type: 'failed' })).toEqual({
      status: 'failed',
      previewUrl: 'blob:1',
    });
  });

  it('제거하면 비어 있는 상태로 돌아간다', () => {
    const failed: CommentImageState = { status: 'failed', previewUrl: 'blob:1' };
    expect(commentImageReducer(failed, { type: 'remove' })).toEqual(none);
  });

  it('첨부가 없을 때 들어온 uploaded/failed는 무시한다', () => {
    expect(commentImageReducer(none, { type: 'uploaded', path: 'u/a.png' })).toBe(none);
    expect(commentImageReducer(none, { type: 'failed' })).toBe(none);
  });

  it('제거 뒤 늦게 도착한 업로드 결과는 무시한다', () => {
    const removed = commentImageReducer(
      { status: 'uploading', previewUrl: 'blob:1' },
      { type: 'remove' },
    );
    expect(commentImageReducer(removed, { type: 'uploaded', path: 'u/a.png' })).toBe(removed);
  });
});

describe('canSubmitComment', () => {
  const none: CommentImageState = { status: 'none' };
  const uploaded: CommentImageState = { status: 'uploaded', previewUrl: 'b', path: 'u/a.png' };

  it('텍스트만 있으면 제출할 수 있다', () => {
    expect(canSubmitComment({ hasText: true, image: none })).toBe(true);
  });

  it('이미지만 업로드 완료면 제출할 수 있다', () => {
    expect(canSubmitComment({ hasText: false, image: uploaded })).toBe(true);
  });

  it('텍스트도 이미지도 없으면 제출할 수 없다', () => {
    expect(canSubmitComment({ hasText: false, image: none })).toBe(false);
  });

  it('업로드 중이면 텍스트가 있어도 제출할 수 없다', () => {
    expect(
      canSubmitComment({ hasText: true, image: { status: 'uploading', previewUrl: 'b' } }),
    ).toBe(false);
  });

  it('업로드 실패 상태면 텍스트가 있어도 제출할 수 없다', () => {
    expect(
      canSubmitComment({ hasText: true, image: { status: 'failed', previewUrl: 'b' } }),
    ).toBe(false);
  });
});

describe('buildCommentImagePath', () => {
  it('uid/날짜/uuid.확장자 형태로 만든다', () => {
    const path = buildCommentImagePath(
      'user-1',
      fileOf('내 사진.GIF', 'image/gif'),
      new Date('2026-12-08T10:20:30Z'),
      'abc',
    );
    expect(path).toBe('user-1/20261208/abc.gif');
  });

  it('MIME에 맞는 확장자를 쓴다', () => {
    expect(
      buildCommentImagePath('u', fileOf('x.jpeg', 'image/jpeg'), new Date('2026-01-02T00:00:00Z'), 'i'),
    ).toBe('u/20260102/i.jpg');
  });
});

describe('hasVisibleText', () => {
  it('빈 단락만 있는 이미지 전용 댓글은 본문이 없다', () => {
    expect(hasVisibleText('<p></p>')).toBe(false);
    expect(hasVisibleText('')).toBe(false);
    expect(hasVisibleText('<p> <br></p>')).toBe(false);
  });

  it('글자가 있으면 본문이 있다', () => {
    expect(hasVisibleText('<p>안녕</p>')).toBe(true);
  });

  it('멘션이나 인용 안의 글자도 본문으로 센다', () => {
    expect(hasVisibleText('<blockquote><p>인용</p></blockquote><p></p>')).toBe(true);
  });
});

describe('isImageOnly', () => {
  it('이미지가 있고 본문이 비면 이미지 전용이다', () => {
    expect(isImageOnly('<p></p>', 'u/a.png')).toBe(true);
  });

  it('본문이 있으면 이미지가 있어도 이미지 전용이 아니다', () => {
    expect(isImageOnly('<p>안녕</p>', 'u/a.png')).toBe(false);
  });

  it('이미지가 없으면 본문이 비어도 이미지 전용이 아니다', () => {
    expect(isImageOnly('<p></p>', undefined)).toBe(false);
  });
});
