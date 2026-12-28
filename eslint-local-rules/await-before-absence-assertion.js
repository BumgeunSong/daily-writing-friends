const TEST_FUNCTION_NAMES = new Set(['it', 'test']);
const WAIT_CALL = /^(findBy|findAllBy|waitFor)/;
const QUERY_CALL = /^queryAllBy|^queryBy/;

function calleeName(callee) {
  if (callee.type === 'Identifier') return callee.name;
  if (callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier') {
    return callee.property.name;
  }
  return null;
}

function calleeRootName(callee) {
  let current = callee;
  while (current.type === 'MemberExpression' || current.type === 'CallExpression') {
    current = current.type === 'MemberExpression' ? current.object : current.callee;
  }
  return current.type === 'Identifier' ? current.name : null;
}

function isTestCallback(fn) {
  const call = fn.parent;
  return (
    call?.type === 'CallExpression' &&
    call.arguments.includes(fn) &&
    TEST_FUNCTION_NAMES.has(calleeRootName(call.callee))
  );
}

function isWaitForCallback(fn) {
  const call = fn.parent;
  const name = call?.type === 'CallExpression' ? calleeName(call.callee) : null;
  return Boolean(name && call.arguments.includes(fn) && name.startsWith('waitFor'));
}

function isCallNamed(node, pattern) {
  return node?.type === 'CallExpression' && pattern.test(calleeName(node.callee) ?? '');
}

function readExpectChain(matcherCall) {
  if (matcherCall.callee.type !== 'MemberExpression') return null;
  const matcher = calleeName(matcherCall.callee);
  let negated = false;
  let current = matcherCall.callee.object;
  while (current.type === 'MemberExpression') {
    if (calleeName(current) === 'not') negated = true;
    current = current.object;
  }
  const isExpect = current.type === 'CallExpression' && current.callee.type === 'Identifier' && current.callee.name === 'expect';
  return isExpect ? { matcher, negated, subject: current.arguments[0] } : null;
}

function isAbsenceAssertion(matcherCall) {
  const chain = readExpectChain(matcherCall);
  if (!chain) return false;
  const { matcher, negated, subject } = chain;
  if (matcher === 'toBeInTheDocument') return negated;
  if (matcher === 'toHaveLength') {
    const [expected] = matcherCall.arguments;
    return !negated && expected?.type === 'Literal' && expected.value === 0 && isCallNamed(subject, QUERY_CALL);
  }
  if (matcher === 'toBeNull') return !negated && isCallNamed(subject, QUERY_CALL);
  return false;
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Require a findBy/waitFor wait earlier in the same test before asserting that something is absent.',
    },
    messages: {
      absenceBeforeWait:
        '부재 단언은 같은 테스트 안에서 findBy 또는 waitFor를 기다린 뒤에 한다. ' +
        '이유: 화면이 안정되기 전의 부재는 언제나 참이라, 동작이 틀어져도 테스트가 초록으로 남는다.',
    },
    schema: [],
  },

  create(context) {
    const frames = [];
    const enterFunction = (fn) => {
      if (isTestCallback(fn)) frames.push({ waited: false });
    };
    const exitFunction = (fn) => {
      if (isTestCallback(fn)) frames.pop();
    };

    return {
      ArrowFunctionExpression: enterFunction,
      FunctionExpression: enterFunction,
      'ArrowFunctionExpression:exit': exitFunction,
      'FunctionExpression:exit': exitFunction,

      'AwaitExpression:exit'(node) {
        const frame = frames.at(-1);
        if (frame && isCallNamed(node.argument, WAIT_CALL)) frame.waited = true;
      },

      CallExpression(node) {
        const frame = frames.at(-1);
        if (!frame || frame.waited || !isAbsenceAssertion(node)) return;
        const insideWaitFor = context.sourceCode.getAncestors(node).some(
          (ancestor) => /Function/.test(ancestor.type) && isWaitForCallback(ancestor),
        );
        if (!insideWaitFor) context.report({ node, messageId: 'absenceBeforeWait' });
      },
    };
  },
};
