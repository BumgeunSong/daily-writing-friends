/** ASCII URL 문자만 허용해 한글 조사("https://a.com/b를")에서 URL이 끊기게 한다. */
const URL_CANDIDATE = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/gi;

const TRAILING_PUNCTUATION = /[.,;:!?'*]$/;
const CLOSING_TO_OPENING: Record<string, string> = { ')': '(', ']': '[' };
const LINK_CLASS = 'text-primary underline underline-offset-2 [overflow-wrap:anywhere]';
const SKIPPED_ANCESTORS = 'a, code, pre';

function countChar(text: string, char: string): number {
  return text.split(char).length - 1;
}

/** 문장 끝 구두점과, 짝이 맞지 않는 닫는 괄호를 URL에서 떼어낸다. */
function trimTrailingNoise(candidate: string): string {
  let url = candidate;
  for (;;) {
    const last = url.slice(-1);
    const opening = CLOSING_TO_OPENING[last];
    const isUnbalancedClosing = opening !== undefined && countChar(url, last) > countChar(url, opening);
    if (TRAILING_PUNCTUATION.test(url) || isUnbalancedClosing) {
      url = url.slice(0, -1);
      continue;
    }
    return url;
  }
}

function toSafeHref(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

function createAnchor(url: string, href: string): HTMLAnchorElement {
  const anchor = document.createElement('a');
  anchor.setAttribute('href', href);
  anchor.setAttribute('target', '_blank');
  anchor.setAttribute('rel', 'noopener noreferrer');
  anchor.className = LINK_CLASS;
  anchor.textContent = url;
  return anchor;
}

function linkifyTextNode(node: Text): void {
  const text = node.data;
  const fragment = document.createDocumentFragment();
  let cursor = 0;

  for (const match of text.matchAll(URL_CANDIDATE)) {
    const url = trimTrailingNoise(match[0]);
    const href = toSafeHref(url);
    if (!href) continue;

    const start = match.index ?? 0;
    fragment.append(text.slice(cursor, start), createAnchor(url, href));
    cursor = start + url.length;
  }

  if (cursor === 0) return;
  fragment.append(text.slice(cursor));
  node.replaceWith(fragment);
}

/**
 * 정제가 끝난 DOM의 텍스트 노드에서 http/https URL을 앵커로 바꾼다.
 * 이미 앵커·코드 안에 있는 텍스트는 건드리지 않는다. 문자열 정규식 치환과 달리
 * 태그 속성 안을 매칭하지 않는다.
 */
export function linkifyElement(root: HTMLElement): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    if (!text.parentElement?.closest(SKIPPED_ANCESTORS)) textNodes.push(text);
  }
  textNodes.forEach(linkifyTextNode);
}
