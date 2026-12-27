const DECLARATION_TYPES = new Set([
  'FunctionDeclaration',
  'ClassDeclaration',
  'VariableDeclaration',
  'ExportNamedDeclaration',
  'ExportDefaultDeclaration',
  'TSInterfaceDeclaration',
  'TSTypeAliasDeclaration',
  'TSEnumDeclaration',
  'TSModuleDeclaration',
  'TSDeclareFunction',
  'TSPropertySignature',
  'TSMethodSignature',
  'TSEnumMember',
  'MethodDefinition',
  'PropertyDefinition',
  'TSAbstractMethodDefinition',
  'TSAbstractPropertyDefinition',
  'Property',
  'TSIndexSignature',
  'TSCallSignatureDeclaration',
  'TSConstructSignatureDeclaration',
  'TSAbstractAccessorProperty',
  'AccessorProperty',
  'StaticBlock',
  'TSImportEqualsDeclaration',
  'TSExportAssignment',
  'TSParameterProperty',
]);

const TRIPLE_SLASH = /^\/\s*<(reference|amd-module|amd-dependency)\b[^>]*\/>\s*$/;
const ESLINT_DIRECTIVE = /^\s*(eslint-(?:disable(?:-next-line|-line)?|enable)|eslint-env|eslint|globals?|exported)(?=\s|$)/;
const TS_REASON_DIRECTIVE = /^\s*@ts-(?:expect-error|ignore)(?=\s|$)(.*)$/s;
const TS_BARE_DIRECTIVE = /^\s*@ts-(?:nocheck|check)\s*$/;
const HAS_WORD = /[\p{L}\p{N}]/u;
const WEBPACK_KEYS = 'webpack(?:ChunkName|Mode|Ignore|Prefetch|Preload|Include|Exclude|Exports)';
const WEBPACK_VALUE = `(?:"[\\x21-\\x7e]*"|'[\\x21-\\x7e]*'|[\\w.-]+|\\[[\\w,"'./*-]*\\])`;
const WEBPACK_PAIR = `${WEBPACK_KEYS}:\\s*${WEBPACK_VALUE}`;
const WEBPACK_MAGIC = `${WEBPACK_PAIR}(?:\\s*,\\s*${WEBPACK_PAIR})*`;
const TOOL_DIRECTIVE = new RegExp(
  `^\\s*(?:prettier-ignore|@refresh\\s+(?:reset|skip)|deno-lint-ignore(?:-file)?|@vite-ignore|@vitest-environment\\s+\\S+|(?:istanbul|c8|v8)\\s+ignore\\s+(?:next|file|start|stop)|#__PURE__|${WEBPACK_MAGIC})\\s*$`,
);
const EXTERNAL_TAG = /(?:^|\s)@external(?=\s|$)(.*)$/s;
const URL_PATTERN = /https?:\/\/\S+/;
const FILE_TAG = /(?:^|\s)@(?:file|fileoverview)(?=\s|$)/;

/**
 * `@external <이유> <링크>` 꼬리표를 검사한다.
 * 이유는 링크를 뺀 나머지가 비어 있지 않아야 하고, 링크는 http(s) 주소여야 한다.
 */
function hasValidExternalTag(text) {
  const match = EXTERNAL_TAG.exec(text);
  if (!match) return null;
  const rest = match[1].replace(/^\s*\*+\s*/gm, ' ');
  const hasLink = URL_PATTERN.test(rest);
  const reason = rest.replace(URL_PATTERN, '').replace(/\s+/g, ' ').trim();
  return hasLink && reason.length > 0;
}

/** eslint 지시 주석은 ` -- 이유`가 있어야 한다. */
function hasDirectiveDescription(value) {
  const index = value.indexOf(' -- ');
  return index !== -1 && value.slice(index + 4).trim().length > 0;
}

function outermostNodeStartingAt(sourceCode, index) {
  let node = sourceCode.getNodeByRangeIndex(index);
  while (node?.parent && node.parent.type !== 'Program' && node.parent.range[0] === index) node = node.parent;
  return node;
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Disallow plain comments (// and /* */, JSX {/* */}). Allow JSDoc on declarations, ' +
        'triple-slash directives, tool directives with a reason, and `@external` markers with a reason and a link.',
    },
    messages: {
      plainComment:
        '일반 주석은 금지다. 이름, 타입, 함수 분리로 의도를 드러내거나 선언 앞 JSDoc(/** */)을 쓴다. ' +
        '외부 제약은 /** @external <이유> <링크> */로 적는다. ' +
        '이유: 주석은 코드와 따로 낡고 컴파일러가 검증하지 못해, 읽는 사람과 AI가 낡은 설명을 믿게 된다.',
      jsdocNotOnDeclaration:
        'JSDoc은 선언 앞에만 둔다. 함수 본문이나 JSX 안에서는 일반 주석과 같아 금지다. ' +
        '이유: 선언에 붙은 JSDoc만 도구가 읽고 이름 변경을 따라간다.',
      directiveWithoutReason:
        '지시 주석에는 이유가 필요하다. eslint 지시는 ` -- 이유`, @ts 지시는 뒤에 설명을 붙인다. ' +
        '이유: 이유 없는 억제는 왜 필요했는지, 지금도 필요한지 알 수 없어 정리할 수 없다.',
      externalWithoutReasonOrLink:
        '@external에는 이유와 http(s) 링크가 모두 필요하다. 형식은 /** @external <이유> <링크> */. ' +
        '이유: 링크 없는 외부 제약은 검증할 수 없어 일반 주석과 다르지 않다.',
    },
    schema: [],
  },

  create(context) {
    const sourceCode = context.sourceCode;

    function checkJsdoc(comment) {
      const external = hasValidExternalTag(comment.value);
      if (external === false) {
        context.report({ loc: comment.loc, messageId: 'externalWithoutReasonOrLink' });
        return;
      }
      if (external === true) return;
      if (FILE_TAG.test(comment.value) && !sourceCode.getTokenBefore(comment)) return;
      const next = sourceCode.getTokenAfter(comment);
      const node = next && outermostNodeStartingAt(sourceCode, next.range[0]);
      if (!node || !DECLARATION_TYPES.has(node.type)) {
        context.report({ loc: comment.loc, messageId: 'jsdocNotOnDeclaration' });
      }
    }

    function checkTsReasonDirective(comment, reason) {
      if (!HAS_WORD.test(reason)) context.report({ loc: comment.loc, messageId: 'directiveWithoutReason' });
    }

    function checkComment(comment) {
      if (comment.type === 'Shebang') return;
      if (comment.type === 'Block' && comment.value.startsWith('*')) return checkJsdoc(comment);
      if (comment.type === 'Line' && TRIPLE_SLASH.test(comment.value)) return;
      if (ESLINT_DIRECTIVE.test(comment.value)) {
        if (!hasDirectiveDescription(comment.value)) {
          context.report({ loc: comment.loc, messageId: 'directiveWithoutReason' });
        }
        return;
      }
      const tsReason = TS_REASON_DIRECTIVE.exec(comment.value.replace(/^\//, ''));
      if (tsReason) return checkTsReasonDirective(comment, tsReason[1]);
      if (TS_BARE_DIRECTIVE.test(comment.value.replace(/^\//, ''))) return;
      if (TOOL_DIRECTIVE.test(comment.value)) return;
      context.report({ loc: comment.loc, messageId: 'plainComment' });
    }

    return {
      Program() {
        for (const comment of sourceCode.getAllComments()) checkComment(comment);
      },
    };
  },
};
