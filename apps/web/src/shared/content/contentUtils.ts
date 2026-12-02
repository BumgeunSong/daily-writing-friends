import DOMPurify from 'dompurify';
import { userProfilePath } from '@/shared/constants/routes';
import type { ProseMirrorDoc } from '@/shared/model/ProseMirror';

/**
 * HTML 태그가 포함되어 있는지 확인
 */
const isHtmlContent = (content: string): boolean => {
  return /<[a-zA-Z][^>]*>/i.test(content);
};

/**
 * 일반 텍스트의 줄바꿈 문자를 <br> 태그로 변환
 * HTML 태그가 없는 일반 텍스트에만 적용하여 줄바꿈이 화면에 표시되도록 함
 */
const convertNewlinesToBr = (content: string): string => {
  if (isHtmlContent(content)) {
    return content;
  }
  return content.replace(/\n/g, '<br>');
};

// 게시글 본문용 DOMPurify 설정
const renderPostBodyHtml = (content: string): string => {
  // 일반 텍스트인 경우 줄바꿈을 <br> 태그로 변환 (이전 형식 호환성)
  const contentWithBreaks = convertNewlinesToBr(content);

  // 가장 기본적인 설정만 유지
  const sanitizedContent = DOMPurify.sanitize(contentWithBreaks, {
    USE_PROFILES: { html: true }
  });

  // DOM 변환 (빈 단락 보존 + 글머리 기호 목록 변환)
  return normalizeSanitizedHtml(sanitizedContent);
};

/**
 * DOMPurify 정제 후 HTML을 정규화: 빈 단락 보존 및 Quill 목록 변환
 *
 * @param html - 변환할 HTML 문자열
 * @returns 정규화된 HTML 문자열
 */
const normalizeSanitizedHtml = (html: string): string => {
  const div = document.createElement('div');
  // Safe: html is always DOMPurify.sanitize()'d before reaching here
  div.innerHTML = html;

  preserveEmptyParagraphs(div);
  convertQuillBulletLists(div);

  return div.innerHTML;
};

/**
 * 빈 <p> 태그에 <br>을 삽입하여 빈 줄이 화면에 표시되도록 함
 * 에디터에서는 빈 단락이 높이를 가지지만, 브라우저에서는 빈 <p>가 높이 0으로 축소됨
 * DOM 레벨에서 처리하여 속성이 있는 빈 단락이나 공백만 있는 단락도 포함
 */
const preserveEmptyParagraphs = (element: HTMLElement): void => {
  element.querySelectorAll('p').forEach(p => {
    if (p.innerHTML.trim() === '') {
      p.appendChild(document.createElement('br'));
    }
  });
};

/**
 * Quill 에디터의 글머리 기호 목록을 의미적으로 올바른 HTML로 변환
 *
 * Quill 에디터는 글머리 기호 목록(bullet list)을 <ol> 태그와 data-list="bullet" 속성을 사용하여 표현합니다.
 * 이는 시맨틱하지 않으며, 에디터 외부에서 렌더링할 때 번호 매기기 목록으로 표시되는 문제가 있습니다.
 * 이 함수는 해당 마크업을 찾아 <ul> 태그로 변환하여 시맨틱하게 올바른 HTML을 생성합니다.
 *
 * @param element - 변환할 DOM 요소
 */
const convertQuillBulletLists = (element: HTMLElement): void => {
  // 모든 data-list="bullet" 속성을 가진 li 요소 찾기
  const bulletLists = element.querySelectorAll('li[data-list="bullet"]');

  // 이미 처리된 ol 요소를 추적하기 위한 Set
  const processedOls = new Set<Element>();

  bulletLists.forEach(li => {
    const parentOl = li.closest('ol');

    // 부모 ol이 존재하고 아직 처리되지 않았는지 확인
    if (parentOl && !processedOls.has(parentOl)) {
      processedOls.add(parentOl);

      if (isAllChildrenBulletType(parentOl)) {
        // 모든 자식이 bullet 타입: ol을 ul로 변환
        parentOl.replaceWith(createUlFromOl(parentOl));
      } else {
        // 혼합 타입: 연속된 같은 타입끼리 그룹으로 분리
        splitMixedList(parentOl);
      }
    }
  });
};

/**
 * 혼합된 bullet/ordered 리스트를 연속된 같은 타입끼리 분리
 * 예: <ol><li data-list="bullet">A</li><li>B</li></ol>
 * → <ul><li data-list="bullet">A</li></ul><ol><li>B</li></ol>
 */
const splitMixedList = (ol: Element): void => {
  const children = Array.from(ol.children);

  // li가 아닌 자식이 있으면 콘텐츠 손실 방지를 위해 변환하지 않음
  if (children.some(child => child.tagName !== 'LI')) return;

  const groups: { type: 'bullet' | 'ordered'; items: Element[] }[] = [];

  children.forEach(child => {
    const isBullet = child.getAttribute('data-list') === 'bullet';
    const type = isBullet ? 'bullet' : 'ordered';
    const lastGroup = groups[groups.length - 1];

    if (lastGroup && lastGroup.type === type) {
      lastGroup.items.push(child);
    } else {
      groups.push({ type, items: [child] });
    }
  });

  const fragment = document.createDocumentFragment();
  const originalStart = parseInt(ol.getAttribute('start') || '1', 10);
  let orderedItemCount = 0;

  groups.forEach(group => {
    const list = document.createElement(group.type === 'bullet' ? 'ul' : 'ol');
    // 원본 ol의 속성을 새 리스트에 복사
    Array.from(ol.attributes).forEach(attr => {
      list.setAttribute(attr.name, attr.value);
    });
    // 분리된 ordered 그룹의 번호 매기기 연속성 유지
    if (group.type === 'ordered' && orderedItemCount > 0) {
      list.setAttribute('start', String(originalStart + orderedItemCount));
    }
    group.items.forEach(item => list.appendChild(item.cloneNode(true)));
    if (group.type === 'ordered') {
      orderedItemCount += group.items.length;
    }
    fragment.appendChild(list);
  });

  ol.replaceWith(fragment);
};

/**
 * ol 요소의 모든 자식이 글머리 기호 타입(data-list="bullet")인지 확인
 *
 * @param ol - 확인할 ol 요소
 * @returns 모든 자식이 글머리 기호 타입이면 true, 아니면 false
 */
const isAllChildrenBulletType = (ol: Element): boolean => {
  return Array.from(ol.children).every(
    child => child.tagName === 'LI' && child.getAttribute('data-list') === 'bullet'
  );
};

/**
 * ol 요소로부터 동일한 속성과 내용을 가진 ul 요소 생성
 * 순수 함수로 구현하여 원본 요소를 변경하지 않음
 *
 * @param ol - 변환할 ol 요소
 * @returns 생성된 ul 요소
 */
const createUlFromOl = (ol: Element): HTMLUListElement => {
  // 새 ul 요소 생성
  const ul = document.createElement('ul');

  // ol의 모든 속성을 ul로 복사
  Array.from(ol.attributes).forEach(attr => {
    ul.setAttribute(attr.name, attr.value);
  });

  // Safe: ol.innerHTML comes from DOMPurify-sanitized content
  ul.innerHTML = ol.innerHTML;

  return ul;
};

/**
 * ">" 기호로 시작하는 라인들을 HTML blockquote로 변환
 *
 * @param content - 변환할 텍스트 콘텐츠
 * @returns blockquote가 적용된 HTML 문자열
 */
const convertQuotesToBlockquotes = (content: string): string => {
  const lines = content.split('\n');
  const result: string[] = [];
  let quoteLines: string[] = [];

  const flushQuoteLines = () => {
    if (quoteLines.length > 0) {
      const quotedContent = quoteLines
        .map(line => line.replace(/^>\s*/, '')) // ">" 및 공백 제거
        .join('\n');
      result.push(`<blockquote>${quotedContent}</blockquote>`);
      quoteLines = [];
    }
  };

  lines.forEach((line) => {
    if (line.trim().startsWith('>')) {
      quoteLines.push(line);
    } else {
      flushQuoteLines();
      // blockquote 직후 텍스트인 경우 줄바꿈 제거해서 댓글이 불필요하게 길어지지 않게 함
      if (result.length > 0 && result[result.length - 1].endsWith('</blockquote>') && line.trim() !== '') {
        result[result.length - 1] += line;
      } else {
        result.push(line);
      }
    }
  });

  // 마지막에 남은 인용문 처리
  flushQuoteLines();

  return result.join('\n');
};

// 댓글/답글용 DOMPurify 설정 (게시글과 동일하게 적용)
const renderCommentBodyHtml = (content: string): string => {
  // 1. 인용문 변환 적용
  const contentWithQuotes = convertQuotesToBlockquotes(content);

  // 2. URL을 링크로 변환하고 DOMPurify로 정제
  const sanitized = DOMPurify.sanitize(convertUrlsToLinks(contentWithQuotes), {
    USE_PROFILES: { html: true }
  });

  // 3. 댓글에도 글머리 기호 목록 변환 적용
  return normalizeSanitizedHtml(sanitized);
};

const MENTION_CHIP_CLASS =
  'rounded bg-primary/10 px-1 font-medium text-primary no-underline hover:bg-primary/20';

/**
 * 저장된 멘션 span(data-user-id 보유)을 프로필로 향하는 앵커 chip으로 교체.
 * uid는 encodeURIComponent로 감싸 href 밖으로 탈출하지 못하게 한다.
 */
const convertMentionsToLinks = (element: HTMLElement): void => {
  element.querySelectorAll('[data-user-id]').forEach((node) => {
    const uid = node.getAttribute('data-user-id');
    if (!uid) return;

    const anchor = document.createElement('a');
    anchor.setAttribute('href', userProfilePath(uid));
    anchor.setAttribute('data-user-id', uid);
    anchor.className = MENTION_CHIP_CLASS;
    anchor.textContent = node.textContent ?? '';

    node.replaceWith(anchor);
  });
};

/**
 * content_json이 있는(멘션형) 댓글/답글 본문 렌더링.
 *
 * 평문 전제인 convertUrlsToLinks·convertQuotesToBlockquotes를 건너뛴다. TipTap이
 * 이미 완전한 HTML을 내보내므로 그 정규식들이 태그 속성 안까지 매칭해 마크업을
 * 깨뜨린다. 멘션 span만 프로필 앵커로 바꾸고 나머지는 정제만 한다.
 */
const renderMentionBodyHtml = (html: string): string => {
  const sanitized = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['blockquote', 'p', 'br', 'span', 'strong', 'em', 's', 'code'],
    ALLOWED_ATTR: ['data-user-id'],
  });

  const div = createTempElement(sanitized);
  preserveEmptyParagraphs(div);
  convertMentionsToLinks(div);

  return div.innerHTML;
};

/**
 * 댓글/답글 본문 렌더 진입점. content_json이 있고 content가 실제 HTML일 때만 멘션
 * 보존 경로로 간다. 수정이 content만 갱신해 content_json이 남는 경우처럼 둘이
 * 어긋나면 평문 변환 경로로 떨어져 레거시 댓글과 하위 호환한다.
 */
const renderCommentContentHtml = (content: string, contentJson?: ProseMirrorDoc): string => {
  return contentJson && isHtmlContent(content)
    ? renderMentionBodyHtml(content)
    : renderCommentBodyHtml(content);
};

function convertUrlsToLinks(content: string): string {
  const urlRegex =
    /(\b(https?|ftp|file):\/\/[-A-Z0-9+&@#\\/%?=~_|!:,.;]*[-A-Z0-9+&@#\\/%=~_|]|\bwww\.[-A-Z0-9+&@#\\/%?=~_|!:,.;]*[-A-Z0-9+&@#\\/%=~_|]|\b[-A-Z0-9+&@#\\/%?=~_|!:,.;]+\.[A-Z]{2,4}\b)/gi;
  return content.replace(urlRegex, (url) => {
    const href = url.startsWith('http') ? url : `http://${url}`;
    return `<a href="${href}" target="_blank" rel="noopener noreferrer">${url}</a>`;
  });
}

// 이미지 태그 제거
const removeImages = (element: HTMLElement): void => {
  const images = element.getElementsByTagName('img');
  while (images.length > 0) {
    images[0].parentNode?.removeChild(images[0]);
  }
};

// 제목 태그를 p 태그로 변환
const convertHeadingsToParagraphs = (element: HTMLElement): void => {
  ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].forEach(tag => {
    const headings = element.getElementsByTagName(tag);
    while (headings.length > 0) {
      const heading = headings[0];
      const p = document.createElement('p');
      p.innerHTML = heading.innerHTML;
      heading.parentNode?.replaceChild(p, heading);
    }
  });
};

// 리스트 아이템을 텍스트로 변환
const convertListItemsToParagraphs = (element: HTMLElement): void => {
  const listItems = element.querySelectorAll('li');
  listItems.forEach(item => {
    const p = document.createElement('p');
    p.innerHTML = `- ${item.innerHTML}`;
    item.parentNode?.replaceChild(p, item);
  });
};

// 리스트 컨테이너 태그 제거
const removeListContainers = (element: HTMLElement): void => {
  ['ul', 'ol'].forEach(tag => {
    const lists = element.getElementsByTagName(tag);
    while (lists.length > 0) {
      const list = lists[0];
      const fragment = document.createDocumentFragment();
      while (list.firstChild) {
        fragment.appendChild(list.firstChild);
      }
      list.parentNode?.replaceChild(fragment, list);
    }
  });
};

// 빈 태그 제거
const removeEmptyTags = (element: HTMLElement): void => {
  const removeEmpty = (el: HTMLElement) => {
    // 모든 자식 요소에 대해 재귀적으로 처리
    Array.from(el.children).forEach(child => {
      if (child instanceof HTMLElement) {
        removeEmpty(child);
      }
    });

    // 텍스트 내용이 없고 이미지도 없는 빈 요소 제거
    if (
      el.textContent?.trim() === '' &&
      !el.querySelector('img') &&
      el !== element // 최상위 요소는 제거하지 않음
    ) {
      el.parentNode?.removeChild(el);
    }
  };

  removeEmpty(element);
};

// HTML 문자열을 DOM 요소로 변환
const createTempElement = (html: string): HTMLDivElement => {
  const tempDiv = document.createElement('div');
  // Safe: callers pass DOMPurify.sanitize()'d content
  tempDiv.innerHTML = html;
  return tempDiv;
};

const renderPostPreviewHtml = (content: string): string => {
  // 1. XSS 방지를 위한 콘텐츠 정제
  const sanitizedContent = DOMPurify.sanitize(content);

  // 2. HTML 처리
  const tempDiv = createTempElement(sanitizedContent);

  // 3. 컨텐츠 변환 적용
  removeImages(tempDiv);
  convertHeadingsToParagraphs(tempDiv);
  convertListItemsToParagraphs(tempDiv);
  removeListContainers(tempDiv);
  removeEmptyTags(tempDiv);

  return tempDiv.innerHTML;
};

/**
 * 3줄쓰기 글(`blockquote` 질문 + `p` 답만 번갈아 나오는 글)만 질문/답 경계를 줄바꿈으로 나눈다.
 * 일반 인용 글은 건드리지 않아 기존 복사/미리보기 출력이 그대로다.
 */
const JUST_THREE_QUESTIONS_SHAPE = /^(?:<blockquote><p>[^<]*<\/p><\/blockquote><p>(?:[^<]|<br>)*<\/p>)+$/;

const separateJustThreeQuestionsBlocks = (html: string): string =>
  JUST_THREE_QUESTIONS_SHAPE.test(html)
    ? html.replace(/<\/blockquote><p>/g, '</blockquote>\n<p>').replace(/<\/p><blockquote>/g, '</p>\n<blockquote>')
    : html;

/**
 * HTML을 텍스트로 변환하는 함수 (복사-붙여넣기용)
 * 정규식 기반으로 성능 최적화 및 에러 처리 개선
 *
 * @param rawHtml - 변환할 HTML 문자열
 * @returns 순수 텍스트 문자열
 */
const extractPlainText = (rawHtml: string): string => {
  try {
    if (!rawHtml || typeof rawHtml !== 'string') {
      return '';
    }
    const html = separateJustThreeQuestionsBlocks(rawHtml);

    // 정규식으로 HTML 태그 제거 및 변환 (DOM 조작보다 빠름)
    const text = html
      // 구분선은 문단 사이에 놓이므로 먼저 지워 </p><p>가 인접하게 만든다
      .replace(/<hr[^>]*>/gi, '')
      // </p><p> 사이를 줄바꿈으로 변환 (단락 구분)
      .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
      // 이미 저장된 옛 3줄쓰기 글(질문 라벨 class + h2 답)의 경계. 마커 class가 있는 글에만 적용돼 다른 글의 출력은 그대로다
      .replace(/(<p class="jtq-question">[^<]*)<\/p>\s*<h2>/gi, '$1\n')
      .replace(/<\/h2>\s*<p class="jtq-question">/gi, '\n')
      // <br> 태그를 줄바꿈으로 변환
      .replace(/<br\s*\/?>/gi, '\n')
      // 모든 HTML 태그 제거
      .replace(/<[^>]*>/g, '')
      // HTML 엔티티 디코딩 (&amp; 는 반드시 마지막에 디코딩)
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
      // 연속된 공백을 단일 공백으로 변환 (줄바꿈 제외)
      .replace(/[ \t]+/g, ' ')
      // 연속된 줄바꿈을 최대 2개까지만 허용
      .replace(/\n\s*\n\s*\n/g, '\n\n')
      // 앞뒤 공백 제거
      .trim();

    return text;
  } catch (error) {
    console.error('HTML to text conversion failed:', error);
    // fallback으로 입력값 그대로 반환
    return rawHtml || '';
  }
};

export {
  renderPostPreviewHtml,
  renderPostBodyHtml,
  renderCommentBodyHtml,
  renderMentionBodyHtml,
  renderCommentContentHtml,
  extractPlainText,
};
