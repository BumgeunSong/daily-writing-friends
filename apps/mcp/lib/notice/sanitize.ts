import sanitizeHtml from 'sanitize-html';

/** 에디터 스키마(`apps/web/src/post/utils/sanitizeHtml.ts`)가 쓰는 태그에서 이미지만 뺀 목록. */
const ALLOWED_TAGS = ['p', 'h1', 'h2', 'strong', 'em', 'u', 's', 'a', 'blockquote', 'ul', 'ol', 'li', 'br', 'hr'];

const INTERNAL_PATH = /^\/(?!\/)/;
const WEB_URL = /^https?:\/\/[^/\s]/i;
const FORBIDDEN_URL_CHARS = /[\s\\]/;
const hasControlChar = (text: string) => [...text].some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f);

/** 링크는 http, https, 앱 내부 경로("/"로 시작, "//" 제외)만 살린다. */
export function isAllowedLinkHref(href: string | undefined): href is string {
  if (!href || href.length > 2048 || FORBIDDEN_URL_CHARS.test(href) || hasControlChar(href)) return false;
  return INTERNAL_PATH.test(href) || WEB_URL.test(href);
}

/** HTML에서 글자만 꺼낸다. 본문이 비었는지 볼 때 쓴다. 정규식으로 태그를 걷어내지 않고 라이브러리에 맡긴다. */
export function plainTextOf(html: string): string {
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} }).trim();
}

const ANCHOR_TAG = /<a(\s[^>]*)?>|<\/a>/g;

/**
 * href가 없는 `<a>`를 풀고 글자만 남긴다. 입력은 sanitize-html이 만든 균형 잡힌 HTML이다.
 * transformTags로 `<a>`를 다른 태그로 바꾸면 라이브러리가 닫는 태그를 짝짓지 못해 구조가 깨지므로
 * 나쁜 링크는 속성만 비운 `<a>`로 남겨 두고 여기서 푼다.
 */
function unwrapBareAnchors(html: string): string {
  const bareStack: boolean[] = [];
  return html.replace(ANCHOR_TAG, (tag, attrs: string | undefined) => {
    if (tag === '</a>') return bareStack.pop() ? '' : tag;
    const bare = attrs === undefined;
    bareStack.push(bare);
    return bare ? '' : tag;
  });
}

/**
 * 공지 본문 HTML에서 허용 태그와 링크만 남긴다. 스크립트, 이벤트 속성, style, class는 지운다.
 * 허용되지 않은 태그는 글자만 남기고, script와 style은 안의 내용까지 지운다.
 * 링크가 허용되지 않으면 `<a>`는 풀리고 글자만 남는다.
 */
export function sanitizeNoticeHtml(html: string): string {
  const cleaned = sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: { a: ['href', 'target', 'rel'] },
    allowedSchemes: ['http', 'https'],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript'],
    transformTags: {
      a: (tagName, attribs) => {
        const href = attribs.href;
        if (!isAllowedLinkHref(href)) return { tagName, attribs: {} as Record<string, string> };
        // 앱 안 링크는 같은 탭으로 연다. 바깥 링크만 새 탭으로 연다.
        return INTERNAL_PATH.test(href)
          ? { tagName, attribs: { href } }
          : { tagName, attribs: { href, target: '_blank', rel: 'noopener noreferrer' } };
      },
    },
  });
  return unwrapBareAnchors(cleaned).trim();
}
