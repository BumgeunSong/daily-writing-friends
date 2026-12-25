/**
 * 에러 핸들링 규칙 8: 분류 없는 에러를 던지지 않는다.
 * `throw new Error(...)`처럼 내장 에러를 바로 던지면 보고 필터가 종류를 알 수 없다.
 * DomainFailure, EnvironmentFailure, Defect 중 하나를 던진다.
 * 한계: 던지는 클래스가 세 베이스 중 하나를 상속하는지는 타입 검사(tsc)의 몫이다.
 */
const BUILTIN_ERRORS = new Set([
  'Error',
  'TypeError',
  'RangeError',
  'SyntaxError',
  'ReferenceError',
  'EvalError',
  'URIError',
]);

function isBuiltinErrorConstruction(node) {
  const isConstruction = node.type === 'NewExpression' || node.type === 'CallExpression';
  return isConstruction && node.callee.type === 'Identifier' && BUILTIN_ERRORS.has(node.callee.name);
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow throwing built-in errors; require a classified failure.' },
    messages: {
      genericThrow:
        '`throw new {{name}}(...)`은 종류를 알 수 없어 보고 필터가 분류하지 못합니다. DomainFailure, EnvironmentFailure, Defect 중 하나를 던지세요. 기준: 실행 환경이 완벽해도 재현되면 Defect, 아니고 제품 규칙의 거절이면 DomainFailure, 아니면 EnvironmentFailure.',
      nonErrorThrow:
        '문자열이나 템플릿을 던지면 스택과 분류가 없습니다. DomainFailure, EnvironmentFailure, Defect 중 하나를 던지세요.',
    },
    schema: [],
  },

  create(context) {
    return {
      ThrowStatement(node) {
        const arg = node.argument;
        if (isBuiltinErrorConstruction(arg)) {
          context.report({ node, messageId: 'genericThrow', data: { name: arg.callee.name } });
        } else if (arg.type === 'TemplateLiteral' || (arg.type === 'Literal' && typeof arg.value === 'string')) {
          context.report({ node, messageId: 'nonErrorThrow' });
        }
      },
    };
  },
};
