import * as Sentry from '@sentry/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createRef } from 'react';
import { Toaster } from 'sonner';
import { afterEach, beforeAll, beforeEach, describe, expect, it, type Mock } from 'vitest';
import { signInWithEmail, signOutUser } from '@/shared/auth/supabaseAuth';
import { server } from '@/test/msw/server';
import { deferred, type Deferred } from '@/test/utils/deferred';
import { EditorTiptap, type EditorTiptapHandle } from './EditorTiptap';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';
const STORAGE_UPLOAD_URL = `${SUPABASE_URL}/storage/v1/object/post-images/*`;
const noop = () => undefined;

// jsdom has no layout engine; ProseMirror and floating-ui measure rects.
beforeAll(() => {
  const emptyRect = { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, toJSON: () => ({}) };
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => emptyRect as DOMRect;
  // jsdom cannot decode images; the upload pipeline only needs the dimensions.
  globalThis.createImageBitmap = (async () => ({ width: 1, height: 1, close: noop })) as unknown as typeof createImageBitmap;
  // yieldToBrowser waits for a frame, which jsdom does not paint.
  window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(0), 0);
  Object.assign(document, { elementFromPoint: () => null });
  Object.assign(Text.prototype, { getClientRects: () => [] });
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener: noop, removeEventListener: noop })) as typeof window.matchMedia;
  class NoopObserver {
    observe = noop;
    unobserve = noop;
    disconnect = noop;
  }
  globalThis.ResizeObserver ??= NoopObserver as unknown as typeof ResizeObserver;
});

// setupTest replaces @sentry/react with recording stubs.
const sentryReports = () => (Sentry.captureException as unknown as Mock).mock.calls.length;

let uploadedPaths: string[];
let sentryBefore: number;
beforeEach(async () => {
  sentryBefore = sentryReports();
  uploadedPaths = [];
  await signInWithEmail('writer@test.local', 'pw');
});
afterEach(async () => {
  document.querySelectorAll('input[type=file]').forEach((input) => input.remove());
  await signOutUser();
});

/** 업로드 요청을 도착한 순서(0부터)로 세고, 그 순서의 요청에 지연이나 실패를 건다. 본문은 읽지 않는다(jsdom File 본문은 읽으면 멈춘다). */
function storageAnswers(options: { failAt?: number[]; gates?: Record<number, Deferred> } = {}) {
  server.use(
    http.post(STORAGE_UPLOAD_URL, async ({ request }) => {
      const path = new URL(request.url).pathname.split('/post-images/')[1];
      const order = uploadedPaths.push(path) - 1;
      await options.gates?.[order]?.promise;
      if (options.failAt?.includes(order)) {
        return HttpResponse.json({ message: 'boom', error: 'boom', statusCode: '500' }, { status: 500 });
      }
      return HttpResponse.json({ Key: `post-images/${path}` });
    }),
  );
}

const png = (name: string) => new File(['x'], name, { type: 'image/png' });
const FILE_INPUT = 'input[type=file]';

function renderEditor() {
  const ref = createRef<EditorTiptapHandle>();
  render(
    <>
      <Toaster />
      <EditorTiptap ref={ref} onChange={noop} />
    </>,
  );
  const imageAlts = () =>
    (ref.current?.getCurrentContent()?.json.content ?? [])
      .filter((node) => node.type === 'image')
      .map((node) => node.attrs?.alt);
  const blockTypes = () => ref.current?.getCurrentContent()?.json.content?.map((node) => node.type);
  const editorDom = () => document.querySelector('.ProseMirror') as HTMLElement;
  return { imageAlts, blockTypes, editorDom };
}

const clickImageButton = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getAllByTestId('toolbar-image')[0]);

const pickedInput = () => document.querySelector(FILE_INPUT) as HTMLInputElement;

describe('이미지 버튼 파일 선택기', () => {
  it('여러 장 선택을 허용하고 지원 형식만 보여 준다', async () => {
    storageAnswers();
    const user = userEvent.setup({ delay: null });
    renderEditor();

    await clickImageButton(user);

    expect(pickedInput().multiple).toBe(true);
    expect(pickedInput().accept).toMatch(/image\/(jpeg|png|webp)/);
  });

  it('3장을 고르면 선택한 순서대로 모두 삽입하고 알림은 한 번 나간다', async () => {
    storageAnswers();
    const user = userEvent.setup({ delay: null });
    const { imageAlts } = renderEditor();

    await clickImageButton(user);
    await user.upload(pickedInput(), [png('a.png'), png('b.png'), png('c.png')]);

    await waitFor(() => expect(imageAlts()).toEqual(['a.png', 'b.png', 'c.png']));
    expect(await screen.findAllByText('이미지 3장이 업로드되었습니다.')).toHaveLength(1);
  });

  it('1장을 고르면 이전과 같이 이미지 하나와 끝 문단 하나만 남는다', async () => {
    storageAnswers();
    const user = userEvent.setup({ delay: null });
    const { imageAlts, blockTypes } = renderEditor();

    await clickImageButton(user);
    await user.upload(pickedInput(), png('solo.png'));

    await waitFor(() => expect(imageAlts()).toEqual(['solo.png']));
    expect(blockTypes()).toEqual(['image', 'paragraph']);
    expect(await screen.findByText('이미지가 업로드되었습니다.')).toBeInTheDocument();
  });

});

describe('이미지 버튼 파일 선택기: 실패, 진행 중, 취소', () => {
  it('중간 한 장이 실패해도 나머지는 삽입하고 실패 한 건만 알린다', async () => {
    storageAnswers({ failAt: [1] });
    const user = userEvent.setup({ delay: null });
    const { imageAlts } = renderEditor();

    await clickImageButton(user);
    await user.upload(pickedInput(), [png('a.png'), png('b.png'), png('c.png')]);

    await waitFor(() => expect(imageAlts()).toEqual(['a.png', 'c.png']));
    expect(await screen.findByText('이미지 2장이 업로드되었습니다.')).toBeInTheDocument();
    expect(sentryReports() - sentryBefore).toBe(1);
  });

  it('전부 실패하면 성공 알림 없이 실패만 알린다', async () => {
    storageAnswers({ failAt: [0, 1] });
    const user = userEvent.setup({ delay: null });
    const { imageAlts } = renderEditor();

    await clickImageButton(user);
    await user.upload(pickedInput(), [png('a.png'), png('b.png')]);

    await waitFor(() => expect(sentryReports() - sentryBefore).toBe(2));
    expect(imageAlts()).toEqual([]);
    expect(screen.queryByText(/업로드되었습니다/)).not.toBeInTheDocument();
  });

  it('지원하지 않는 형식은 업로드하지 않고 Sentry에도 보내지 않는다', async () => {
    storageAnswers();
    const user = userEvent.setup({ delay: null, applyAccept: false });
    const { imageAlts } = renderEditor();

    await clickImageButton(user);
    await user.upload(pickedInput(), new File(['x'], 'notes.txt', { type: 'text/plain' }));

    await waitFor(() => expect(document.querySelector('[data-sonner-toast][data-type="error"]')).not.toBeNull());
    expect(uploadedPaths).toHaveLength(0);
    expect(sentryReports() - sentryBefore).toBe(0);
    expect(imageAlts()).toEqual([]);
  });

  it('앞 장 응답이 늦어도 삽입 순서는 선택 순서를 따른다', async () => {
    const slowFirst = deferred();
    storageAnswers({ gates: { 0: slowFirst } });
    const user = userEvent.setup({ delay: null });
    const { imageAlts } = renderEditor();

    await clickImageButton(user);
    await user.upload(pickedInput(), [png('a.png'), png('b.png')]);
    await waitFor(() => expect(uploadedPaths).toHaveLength(1));
    expect(imageAlts()).toEqual([]);

    slowFirst.resolve();
    await waitFor(() => expect(imageAlts()).toEqual(['a.png', 'b.png']));
  });

  it('업로드 중 다시 고르면 안내를 한 번만 하고 진행 중인 묶음을 건드리지 않는다', async () => {
    const hold = deferred();
    storageAnswers({ gates: { 0: hold } });
    const user = userEvent.setup({ delay: null });
    const { imageAlts } = renderEditor();

    await clickImageButton(user);
    await user.upload(pickedInput(), [png('a.png'), png('b.png')]);
    await waitFor(() => expect(uploadedPaths).toHaveLength(1));

    await clickImageButton(user);
    await user.upload(pickedInput(), [png('x.png'), png('y.png'), png('z.png')]);

    expect(await screen.findAllByText(/이미 업로드가 진행 중/)).toHaveLength(1);
    expect(sentryReports() - sentryBefore).toBe(0);

    hold.resolve();
    await waitFor(() => expect(imageAlts()).toEqual(['a.png', 'b.png']));
    expect(uploadedPaths).toHaveLength(2);
  });

  it('고르지 않고 닫으면 입력 요소를 치우고 아무것도 올리지 않는다', async () => {
    storageAnswers();
    const user = userEvent.setup({ delay: null });
    renderEditor();

    await clickImageButton(user);
    fireEvent(pickedInput(), new Event('cancel'));

    expect(document.querySelector(FILE_INPUT)).toBeNull();
    expect(uploadedPaths).toHaveLength(0);
  });
});

describe('슬래시 명령의 이미지', () => {
  it('/ 메뉴에서 이미지를 고르면 같은 다중 선택기가 열리고 모두 삽입한다', async () => {
    storageAnswers();
    const user = userEvent.setup({ delay: null });
    const { imageAlts, editorDom } = renderEditor();

    await user.click(editorDom());
    await user.keyboard('/');
    await user.click(await screen.findByRole('option', { name: /이미지/ }));

    expect(pickedInput().multiple).toBe(true);
    await user.upload(pickedInput(), [png('s1.png'), png('s2.png')]);
    await waitFor(() => expect(imageAlts()).toEqual(['s1.png', 's2.png']));
  });
});

describe('붙여넣기와 드롭 (선택기와 같은 업로드 루프)', () => {
  const transfer = (files: File[]) => ({
    items: files.map((file) => ({ kind: 'file', type: file.type, getAsFile: () => file })),
    types: ['Files'],
    files,
  });

  it('여러 장을 붙여넣으면 순서대로 모두 삽입한다', async () => {
    storageAnswers();
    const user = userEvent.setup({ delay: null });
    const { imageAlts, editorDom } = renderEditor();
    await waitFor(() => expect(editorDom()).toHaveAttribute('data-image-handlers', 'ready'));

    await user.click(editorDom());
    await user.paste(transfer([png('p1.png'), png('p2.png')]) as unknown as DataTransfer);

    await waitFor(() => expect(imageAlts()).toEqual(['Pasted image', 'Pasted image']));
    expect(uploadedPaths).toHaveLength(2);
  });

  it('여러 장을 드롭하면 파일 이름을 alt로 순서대로 삽입한다', async () => {
    storageAnswers();
    const { imageAlts, editorDom } = renderEditor();
    await waitFor(() => expect(editorDom()).toHaveAttribute('data-image-handlers', 'ready'));

    fireEvent.drop(editorDom(), { dataTransfer: transfer([png('d1.png'), png('d2.png'), png('d3.png')]) });

    await waitFor(() => expect(imageAlts()).toEqual(['d1.png', 'd2.png', 'd3.png']));
  });
});
