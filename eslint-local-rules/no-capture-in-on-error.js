/**
 * 에러 핸들링 규칙 9: 한 에러는 한 곳에서만 보고한다.
 * `onError` 안에서 captureException을 부르면 전역 QueryCache/MutationCache와 이중 보고된다.
 * 전역 캐시 자체(`new QueryCache({ onError })`)는 보고 주체이므로 제외한다.
 */
const GLOBAL_REPORTERS = new Set(['QueryCache', 'MutationCache']);

function isCaptureCall(node) {
  const { callee } = node;
  if (callee.type === 'Identifier') return callee.name === 'captureException';
  return (
    callee.type === 'MemberExpression' && !callee.computed && callee.property.name === 'captureException'
  );
}

function onErrorKeyName(property) {
  if (property.type !== 'Property' || property.computed) return null;
  if (property.key.type === 'Identifier') return property.key.name;
  return property.key.type === 'Literal' ? String(property.key.value) : null;
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow captureException inside onError callbacks.' },
    messages: {
      doubleReport:
        'onError 안에서 captureException을 호출하면 전역 QueryCache/MutationCache와 이중 보고됩니다. 보고는 전역에 맡기세요.',
    },
    schema: [],
  },

  create(context) {
    let onErrorDepth = 0;

    function isOnErrorFunction(node) {
      const parent = node.parent;
      if (parent?.type !== 'Property' || parent.value !== node) return false;
      if (onErrorKeyName(parent) !== 'onError') return false;
      const owner = parent.parent?.parent;
      const isGlobalCache =
        owner?.type === 'NewExpression' &&
        owner.callee.type === 'Identifier' &&
        GLOBAL_REPORTERS.has(owner.callee.name);
      return !isGlobalCache;
    }

    function enter(node) {
      if (isOnErrorFunction(node)) onErrorDepth += 1;
    }
    function exit(node) {
      if (isOnErrorFunction(node)) onErrorDepth -= 1;
    }

    return {
      ArrowFunctionExpression: enter,
      'ArrowFunctionExpression:exit': exit,
      FunctionExpression: enter,
      'FunctionExpression:exit': exit,
      CallExpression(node) {
        if (onErrorDepth > 0 && isCaptureCall(node)) {
          context.report({ node, messageId: 'doubleReport' });
        }
      },
    };
  },
};
