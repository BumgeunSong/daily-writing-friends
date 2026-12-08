import { act, renderHook, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { deferred } from '@/test/utils/deferred';

const mocks = vi.hoisted(() => ({
  uploadImage: vi.fn(),
  removeImage: vi.fn(),
  getCurrentUserId: vi.fn(),
}));

vi.mock('@/shared/external/imageStorage', () => mocks);
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));

import * as Sentry from '@sentry/react';
import { useCommentImageAttachment } from './useCommentImageAttachment';

const png = (size = 1000) => {
  const file = new File(['x'], 'a.png', { type: 'image/png' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUserId.mockResolvedValue('u1');
  mocks.removeImage.mockResolvedValue(undefined);
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
});

describe('댓글 이미지 첨부 훅', () => {
  it('파일을 고르면 업로드 중이었다가 끝나면 경로를 가진 완료 상태가 된다', async () => {
    const upload = deferred<string>();
    mocks.uploadImage.mockReturnValue(upload.promise);
    const { result } = renderHook(() => useCommentImageAttachment());

    act(() => void result.current.select(png()));
    await waitFor(() => expect(result.current.image.status).toBe('uploading'));

    await act(async () => upload.resolve('https://x/y.png'));
    await waitFor(() => expect(result.current.image.status).toBe('uploaded'));
    expect(result.current.image).toMatchObject({ path: expect.stringMatching(/^u1\/\d{8}\/.+\.png$/) });
    expect(mocks.uploadImage).toHaveBeenCalledWith(
      expect.objectContaining({ bucket: 'comment-images', contentType: 'image/png' }),
    );
  });

  it('형식이나 크기가 틀리면 toast만 띄우고 업로드하지 않는다', async () => {
    const { result } = renderHook(() => useCommentImageAttachment());

    await act(async () => result.current.select(png(7.2 * 1024 * 1024)));

    expect(toast.error).toHaveBeenCalledWith(
      '이미지는 5MB까지 올릴 수 있어요. 선택한 파일은 7.2MB였어요.',
      expect.anything(),
    );
    expect(mocks.uploadImage).not.toHaveBeenCalled();
    expect(result.current.image.status).toBe('none');
  });

  it('업로드가 실패하면 실패 상태가 되고 제거하면 비워진다', async () => {
    mocks.uploadImage.mockRejectedValue(new Error('network'));
    const { result } = renderHook(() => useCommentImageAttachment());

    await act(async () => result.current.select(png()));
    expect(result.current.image.status).toBe('failed');

    act(() => result.current.remove());
    expect(result.current.image.status).toBe('none');
    expect(mocks.removeImage).not.toHaveBeenCalled();
  });

  it('완료된 이미지를 제거하면 올라간 파일도 지운다', async () => {
    mocks.uploadImage.mockResolvedValue('https://x/y.png');
    const { result } = renderHook(() => useCommentImageAttachment());
    await act(async () => result.current.select(png()));

    act(() => result.current.remove());

    expect(mocks.removeImage).toHaveBeenCalledWith('comment-images', expect.stringMatching(/^u1\//));
  });

  it('업로드 중 제거하면 끝난 뒤에 그 파일을 지우고 상태는 비어 있다', async () => {
    const upload = deferred<string>();
    mocks.uploadImage.mockReturnValue(upload.promise);
    const { result } = renderHook(() => useCommentImageAttachment());
    act(() => void result.current.select(png()));
    await waitFor(() => expect(result.current.image.status).toBe('uploading'));

    act(() => result.current.remove());
    await act(async () => upload.resolve('https://x/y.png'));

    expect(result.current.image.status).toBe('none');
    expect(mocks.removeImage).toHaveBeenCalledTimes(1);
  });

  it('제출 성공 처리(consume)는 파일을 지우지 않고 비운다', async () => {
    mocks.uploadImage.mockResolvedValue('https://x/y.png');
    const { result, unmount } = renderHook(() => useCommentImageAttachment());
    await act(async () => result.current.select(png()));

    act(() => result.current.consume());
    unmount();

    expect(result.current.image.status).toBe('none');
    expect(mocks.removeImage).not.toHaveBeenCalled();
  });

  it('제출하지 않고 닫히면 올라간 파일을 지운다', async () => {
    mocks.uploadImage.mockResolvedValue('https://x/y.png');
    const { result, unmount } = renderHook(() => useCommentImageAttachment());
    await act(async () => result.current.select(png()));

    unmount();

    expect(mocks.removeImage).toHaveBeenCalledWith('comment-images', expect.stringMatching(/^u1\//));
  });

  it('파일 삭제가 실패하면 조용히 삼키지 않고 Sentry로 보고한다', async () => {
    mocks.uploadImage.mockResolvedValue('https://x/y.png');
    mocks.removeImage.mockRejectedValue(new Error('Image not removed'));
    const { result } = renderHook(() => useCommentImageAttachment());
    await act(async () => result.current.select(png()));

    act(() => result.current.remove());

    await waitFor(() =>
      expect(Sentry.captureException).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({ tags: expect.objectContaining({ operation: 'discard' }) }),
      ),
    );
  });
});
