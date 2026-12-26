/**
 * 에러 핸들링 규칙 2: 빈 catch와 값만 돌려주는 `.catch(() => literal)`을 막는다.
 * 의도한 삼킴은 이유 인자가 필수인 `swallowError(promise, reason)`(비동기)나
 * `swallowSync(fn, reason)`(동기)로 쓴다. 주석은 이유로 인정하지 않는다.
 */
const SWALLOW_HELPERS = new Set(['swallowError', 'swallowSync']);

function hasReason(node) {
  const reason = node.arguments[1];
  if (!reason) return false;
  return !(reason.type === 'Literal' && typeof reason.value === 'string' && reason.value.trim() === '');
}

const LITERAL_FALLBACKS = new Set(['undefined', 'null']);

function isLiteralFallback(node) {
  if (!node) return true;
  if (node.type === 'Literal') return node.value === null;
  if (node.type === 'Identifier') return LITERAL_FALLBACKS.has(node.name);
  if (node.type === 'UnaryExpression') return node.operator === 'void';
  return false;
}

function isEmptyHandler(fn) {
  if (fn.body.type !== 'BlockStatement') return isLiteralFallback(fn.body);
  const statements = fn.body.body;
  if (statements.length === 0) return true;
  return (
    statements.length === 1 &&
    statements[0].type === 'ReturnStatement' &&
    isLiteralFallback(statements[0].argument)
  );
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow empty catch blocks and `.catch(() => undefined/null)`.' },
    messages: {
      emptyCatch:
        '빈 catch는 에러를 조용히 삼킵니다. 던지거나 보고하세요. 의도한 삼킴이면 swallowError(promise, 이유)나 swallowSync(fn, 이유)를 쓰세요.',
      emptyPromiseCatch:
        '.catch(() => undefined/null)은 에러를 조용히 삼킵니다. 의도한 삼킴이면 swallowError(promise, 이유)나 swallowSync(fn, 이유)를 쓰세요.',
      missingReason:
        '{{name}}는 삼키는 이유가 필수입니다. 두 번째 인자에 이유를 적으세요.',
    },
    schema: [],
  },

  create(context) {
    return {
      CatchClause(node) {
        if (node.body.body.length === 0) {
          context.report({ node, messageId: 'emptyCatch' });
        }
      },
      CallExpression(node) {
        const { callee } = node;
        if (callee.type === 'Identifier' && SWALLOW_HELPERS.has(callee.name) && !hasReason(node)) {
          context.report({ node, messageId: 'missingReason', data: { name: callee.name } });
          return;
        }
        if (callee.type !== 'MemberExpression' || callee.computed) return;
        if (callee.property.name !== 'catch' || node.arguments.length !== 1) return;
        const handler = node.arguments[0];
        if (handler.type !== 'ArrowFunctionExpression' && handler.type !== 'FunctionExpression') return;
        if (isEmptyHandler(handler)) {
          context.report({ node, messageId: 'emptyPromiseCatch' });
        }
      },
    };
  },
};
