import { renderHook, act } from '@testing-library/react';
import Image from '@tiptap/extension-image';
import StarterKit from '@tiptap/starter-kit';
import { Editor } from '@tiptap/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { uploadImage, toastError, toastSuccess, captureException } = vi.hoisted(() => ({
  uploadImage: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock('@/shared/external/imageStorage', () => ({
  getCurrentUserId: vi.fn().mockResolvedValue('user-1'),
  uploadImage,
}));
vi.mock('@/post/utils/ImageUtils', () => ({
  processImageForUpload: vi.fn(async (file: File) => ({
    file,
    rawSize: file.size,
    processedSize: file.size,
    didResize: false,
    resizeFailed: false,
  })),
}));
vi.mock('sonner', () => ({ toast: { error: toastError, success: toastSuccess } }));
vi.mock('@sentry/react', () => ({ captureException, addBreadcrumb: vi.fn() }));

import { useTiptapImageUpload } from '../useTiptapImageUpload';

const png = (name: string) => new File(['x'], name, { type: 'image/png' });

const newEditor = () => new Editor({ extensions: [StarterKit, Image] });

const imageAlts = (editor: Editor) =>
  (editor.getJSON().content ?? []).filter((n) => n.type === 'image').map((n) => n.attrs?.alt);

function pickFiles(files: File[]) {
  const input = document.createElement('input');
  vi.spyOn(document, 'createElement').mockReturnValueOnce(input);
  vi.spyOn(input, 'click').mockImplementation(() => undefined);
  Object.defineProperty(input, 'files', { value: files });
  return input;
}

describe('useTiptapImageUpload.openFilePicker', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    uploadImage.mockImplementation(async ({ path }: { path: string }) => `https://cdn/${path}`);
  });

  it('여러 장을 선택하면 선택한 순서대로 모두 삽입한다', async () => {
    const editor = newEditor();
    const { result } = renderHook(() => useTiptapImageUpload({ editor }));
    const input = pickFiles([png('a.png'), png('b.png'), png('c.png')]);

    await act(async () => {
      await result.current.openFilePicker();
      await input.onchange?.(new Event('change'));
    });

    expect(input.multiple).toBe(true);
    expect(imageAlts(editor)).toEqual(['a.png', 'b.png', 'c.png']);
    expect(toastSuccess).toHaveBeenCalledWith('이미지 3장이 업로드되었습니다.', expect.anything());
  });

  it('중간 한 장이 실패해도 실패한 장만 알리고 나머지는 삽입한다', async () => {
    uploadImage
      .mockResolvedValueOnce('https://cdn/a')
      .mockRejectedValueOnce(new Error('스토리지 500'))
      .mockResolvedValueOnce('https://cdn/c');
    const editor = newEditor();
    const { result } = renderHook(() => useTiptapImageUpload({ editor }));
    const input = pickFiles([png('a.png'), png('b.png'), png('c.png')]);

    await act(async () => {
      await result.current.openFilePicker();
      await input.onchange?.(new Event('change'));
    });

    expect(imageAlts(editor)).toEqual(['a.png', 'c.png']);
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith('스토리지 500', expect.anything());
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith('이미지 2장이 업로드되었습니다.', expect.anything());
  });

  it('선택을 취소하면 아무것도 하지 않는다', async () => {
    const editor = newEditor();
    const { result } = renderHook(() => useTiptapImageUpload({ editor }));
    const input = pickFiles([]);

    await act(async () => {
      await result.current.openFilePicker();
      await input.onchange?.(new Event('change'));
    });

    expect(uploadImage).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
  });
});
