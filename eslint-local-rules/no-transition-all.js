const TRANSITION_ALL = /(?:^|[\s:])transition-all(?=$|[\s!/])/;

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow the Tailwind `transition-all` class. It animates every CSS property, ' +
        'including ones nobody meant to animate, which causes jank and paint cost.',
    },
    messages: {
      noTransitionAll:
        '`transition-all` 대신 바뀌는 속성만 지정한다. ' +
        'transform은 transition-transform, 색은 transition-colors, 그림자는 transition-shadow, ' +
        '여러 속성은 transition-[transform,background-color]. ' +
        '이유: 의도하지 않은 속성까지 애니메이션되어 끊김과 페인트 비용이 생긴다.',
    },
    schema: [],
  },

  create(context) {
    const check = (node, text) => {
      if (TRANSITION_ALL.test(text)) context.report({ node, messageId: 'noTransitionAll' });
    };
    return {
      Literal(node) {
        if (typeof node.value === 'string') check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.cooked ?? '');
      },
    };
  },
};
