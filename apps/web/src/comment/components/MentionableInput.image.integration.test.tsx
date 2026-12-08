import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { deferred } from '@/test/utils/deferred';
import { withProviders } from '@/test/utils/withProviders';

const mocks = vi.hoisted(() => ({
  uploadImage: vi.fn(),
  removeImage: vi.fn(),
  getCurrentUserId: vi.fn(),
  getPublicImageUrl: vi.fn(),
}));
vi.mock('@/shared/external/imageStorage', () => mocks);
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/user/hooks/useMentionCandidates', async () => {
  const actual = await vi.importActual<typeof import('@/user/hooks/useMentionCandidates')>(
    '@/user/hooks/useMentionCandidates',
  );
  return { ...actual, useBoardMembers: () => ({ data: [] }) };
});

import { toast } from 'sonner';
import { MentionableInput } from './MentionableInput';

beforeAll(() => {
  class NoopObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  vi.stubGlobal('ResizeObserver', NoopObserver);
  vi.stubGlobal('IntersectionObserver', NoopObserver);
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUserId.mockResolvedValue('u1');
  mocks.removeImage.mockResolvedValue(undefined);
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
});

function renderInput(
  onSubmit: (content: string, json: unknown, imagePath?: string) => Promise<void>,
  props: { initialContent?: string; allowImage?: boolean } = {},
) {
  const { Wrapper } = withProviders();
  return render(
    <MemoryRouter>
      <Wrapper>
        <MentionableInput boardId='b1' allowImage onSubmit={onSubmit} {...props} />
      </Wrapper>
    </MemoryRouter>,
  );
}

const png = () => new File(['x'], 'a.png', { type: 'image/png' });
const fileInput = () => screen.getByLabelText('이미지 파일 선택');
const submit = () => screen.getByRole('button', { name: '댓글 등록' });

describe('MentionableInput — 이미지 첨부', () => {
  it('수정 화면처럼 allowImage가 꺼지면 이미지 버튼이 없다', () => {
    renderInput(vi.fn(() => Promise.resolve()), { allowImage: false });

    expect(screen.queryByRole('button', { name: '이미지 첨부' })).not.toBeInTheDocument();
  });

  it('업로드 중에는 제출할 수 없고, 끝나면 이미지 경로와 함께 제출된다', async () => {
    const user = userEvent.setup({ delay: null });
    const upload = deferred<string>();
    mocks.uploadImage.mockReturnValue(upload.promise);
    const onSubmit = vi.fn((_c: string, _j: unknown, _p?: string) => Promise.resolve());
    renderInput(onSubmit, { initialContent: '사진 봐요' });

    await user.upload(fileInput(), png());
    await waitFor(() =>
      expect(screen.getByTestId('comment-image-attachment')).toHaveAttribute('data-status', 'uploading'),
    );
    expect(submit()).toBeDisabled();

    upload.resolve('https://x/a.png');
    await waitFor(() => expect(submit()).toBeEnabled());
    await user.click(submit());

    expect(onSubmit).toHaveBeenCalledWith(
      expect.stringContaining('사진 봐요'),
      expect.anything(),
      expect.stringMatching(/^u1\/\d{8}\/.+\.png$/),
    );
    await waitFor(() =>
      expect(screen.queryByTestId('comment-image-attachment')).not.toBeInTheDocument(),
    );
    expect(mocks.removeImage).not.toHaveBeenCalled();
  });

  it('텍스트 없이 이미지만 있어도 제출할 수 있다', async () => {
    const user = userEvent.setup({ delay: null });
    mocks.uploadImage.mockResolvedValue('https://x/a.png');
    const onSubmit = vi.fn((_c: string, _j: unknown, _p?: string) => Promise.resolve());
    renderInput(onSubmit, { initialContent: '' });

    await user.upload(fileInput(), png());
    await waitFor(() =>
      expect(screen.getByTestId('comment-image-attachment')).toHaveAttribute('data-status', 'uploaded'),
    );
    await user.click(submit());

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('텍스트도 이미지도 없으면 제출되지 않는다', async () => {
    const user = userEvent.setup({ delay: null });
    const onSubmit = vi.fn(() => Promise.resolve());
    renderInput(onSubmit, { initialContent: '' });

    await user.click(submit());

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('업로드가 실패하면 제출할 수 없고 제거 버튼 하나로 비운다', async () => {
    const user = userEvent.setup({ delay: null });
    mocks.uploadImage.mockRejectedValue(new Error('network'));
    const onSubmit = vi.fn(() => Promise.resolve());
    renderInput(onSubmit, { initialContent: '글' });

    await user.upload(fileInput(), png());
    await waitFor(() =>
      expect(screen.getByTestId('comment-image-attachment')).toHaveAttribute('data-status', 'failed'),
    );
    expect(submit()).toBeDisabled();
    expect(screen.queryByRole('button', { name: /다시|재시도/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '이미지 제거' }));

    expect(screen.queryByTestId('comment-image-attachment')).not.toBeInTheDocument();
    expect(submit()).toBeEnabled();
  });

  it('5MB를 넘는 파일은 toast로 알리고 첨부하지 않는다', async () => {
    const user = userEvent.setup({ delay: null });
    renderInput(vi.fn(() => Promise.resolve()));
    const big = png();
    Object.defineProperty(big, 'size', { value: 8 * 1024 * 1024 });

    await user.upload(fileInput(), big);

    expect(toast.error).toHaveBeenCalledWith(
      '이미지는 5MB까지 올릴 수 있어요. 선택한 파일은 8.0MB였어요.',
      expect.anything(),
    );
    expect(screen.queryByTestId('comment-image-attachment')).not.toBeInTheDocument();
  });
});
