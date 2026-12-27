/**
 * 에러 핸들링 규칙 11: 사용자가 할 수 있는 일이 없는 실패는 공용 상수 문구로만 알린다.
 * 문구 내용이 아니라 자리로 판정한다. 실패 분류를 읽지 않는 실패 처리 자리에 문자열 리터럴이 놓이면 막는다.
 * 에러로 분기하는 자리는 DomainFailure처럼 사용자가 고칠 수 있는 실패를 가려낼 수 있으므로 통과시킨다.
 */
const FAILURE_FLAG_NAME = /^(is|has)?\w*error$/i;
const FAILURE_MESSAGE_NAME = /^error(message|note|text)$/i;
const TEXT_TAGS = new Set(['p', 'span', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const TOAST_FAILURE_METHODS = new Set(['error', 'warning']);

function isFunction(node) {
  return (
    node.type === 'ArrowFunctionExpression' ||
    node.type === 'FunctionExpression' ||
    node.type === 'FunctionDeclaration'
  );
}

function propertyKeyName(property) {
  if (property.type !== 'Property' || property.computed) return null;
  return property.key.type === 'Identifier' ? property.key.name : null;
}

function nameOf(node) {
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'MemberExpression' && !node.computed) return node.property.name;
  return null;
}

function mentionsFailureFlag(test) {
  const name = nameOf(test);
  if (name) return FAILURE_FLAG_NAME.test(name);
  if (test.type === 'LogicalExpression') return mentionsFailureFlag(test.left) || mentionsFailureFlag(test.right);
  return false;
}

function isToastFailureCall(node) {
  const { callee } = node;
  return (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.object.type === 'Identifier' &&
    callee.object.name === 'toast' &&
    TOAST_FAILURE_METHODS.has(callee.property.name)
  );
}

/** 버튼 라벨 같은 동작 문구는 오류 문구가 아니므로 본문 요소만 본다. */
function isTextElement(element) {
  if (element.type !== 'JSXElement') return false;
  const name = element.openingElement.name;
  return name.type === 'JSXIdentifier' && TEXT_TAGS.has(name.name);
}

function isPlainText(node) {
  if (node.type === 'Literal') return typeof node.value === 'string' && node.value.trim() !== '';
  return node.type === 'TemplateLiteral' && node.expressions.length === 0 && node.quasis[0].value.cooked.trim() !== '';
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'Require the shared no-action message constant where failure type is not inspected.' },
    messages: {
      literalMessage:
        '사용자가 할 수 있는 일이 없는 실패는 문자열 리터럴 대신 NO_ACTION_ERROR_MESSAGE를 씁니다. 사용자가 고칠 수 있는 실패(DomainFailure)라면 에러를 읽어 분기하세요.',
    },
    schema: [],
  },

  create(context) {
    const { sourceCode } = context;

    function branchesOn(reference) {
      for (let child = reference.identifier, parent = child.parent; parent; child = parent, parent = parent.parent) {
        if (isFunction(parent) || parent.type === 'CatchClause') return false;
        if ((parent.type === 'IfStatement' || parent.type === 'ConditionalExpression') && child === parent.test) return true;
        if (parent.type === 'SwitchStatement' && child === parent.discriminant) return true;
      }
      return false;
    }

    function inspectsBinding(node) {
      return sourceCode
        .getDeclaredVariables(node)
        .some((variable) => variable.references.some((reference) => branchesOn(reference)));
    }

    function isOnErrorCallback(fn) {
      const parent = fn.parent;
      return parent?.type === 'Property' && parent.value === fn && propertyKeyName(parent) === 'onError';
    }

    /** node가 실패 처리 자리 안에 있고 그 자리가 에러로 분기하지 않으면 true. */
    function isInUninspectedFailurePath(node) {
      for (let child = node, parent = node.parent; parent; child = parent, parent = parent.parent) {
        if (parent.type === 'CatchClause' && child === parent.body) return !inspectsBinding(parent);
        if (isFunction(parent)) {
          if (!isOnErrorCallback(parent)) return false;
          return !inspectsBinding(parent);
        }
        const isBranch =
          ((parent.type === 'IfStatement' || parent.type === 'ConditionalExpression') && child === parent.consequent) ||
          (parent.type === 'LogicalExpression' && parent.operator === '&&' && child === parent.right);
        if (isBranch) {
          const test = parent.type === 'LogicalExpression' ? parent.left : parent.test;
          if (mentionsFailureFlag(test)) return true;
        }
      }
      return false;
    }

    function report(node) {
      context.report({ node, messageId: 'literalMessage' });
    }

    function checkInFailurePath(node) {
      if (isInUninspectedFailurePath(node)) report(node);
    }

    return {
      CallExpression(node) {
        if (isToastFailureCall(node) && node.arguments[0] && isPlainText(node.arguments[0])) {
          checkInFailurePath(node.arguments[0]);
        }
      },
      JSXText(node) {
        if (node.value.trim() !== '' && isTextElement(node.parent)) checkInFailurePath(node);
      },
      JSXExpressionContainer(node) {
        if (node.parent.type !== 'JSXAttribute' && isPlainText(node.expression)) checkInFailurePath(node.expression);
      },
      AssignmentPattern(node) {
        if (node.left.type === 'Identifier' && FAILURE_MESSAGE_NAME.test(node.left.name) && isPlainText(node.right)) {
          report(node.right);
        }
      },
      JSXAttribute(node) {
        if (node.name.type !== 'JSXIdentifier' || !FAILURE_MESSAGE_NAME.test(node.name.name)) return;
        const value = node.value?.type === 'JSXExpressionContainer' ? node.value.expression : node.value;
        if (value && isPlainText(value)) report(value);
      },
      Property(node) {
        const name = propertyKeyName(node);
        if (name && FAILURE_MESSAGE_NAME.test(name) && isPlainText(node.value)) report(node.value);
      },
    };
  },
};
