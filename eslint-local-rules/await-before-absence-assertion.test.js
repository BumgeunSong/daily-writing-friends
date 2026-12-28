import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import rule from './await-before-absence-assertion.js';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: { parser: tseslint.parser, ecmaVersion: 2022, sourceType: 'module' },
});

const wrap = (body) => `it('a', async () => {\n${body}\n});`;

ruleTester.run('await-before-absence-assertion', rule, {
  valid: [
    wrap("await screen.findByText('x');\nexpect(screen.queryByText('y')).not.toBeInTheDocument();"),
    wrap("await waitFor(() => expect(spy).toHaveBeenCalled());\nexpect(screen.queryByText('y')).toBeNull();"),
    wrap("await waitFor(() => expect(screen.queryByText('y')).not.toBeInTheDocument());"),
    wrap("await waitFor(() => { expect(screen.queryAllByRole('row')).toHaveLength(0); });"),
    wrap("expect(await screen.findByText('x')).toBeInTheDocument();\nexpect(screen.queryByText('y')).toBeNull();"),
    wrap("await waitForElementToBeRemoved(() => screen.queryByText('x'));\nexpect(screen.queryByText('y')).toBeNull();"),
    wrap("expect(screen.getByText('x')).toBeInTheDocument();"),
    wrap("expect(list).toHaveLength(0);"),
    wrap("expect(value).toBeNull();"),
    "function assertGone() { expect(screen.queryByText('y')).not.toBeInTheDocument(); }",
    wrap("await user.click(button);\nexpect(screen.getByText('x')).not.toBeNull();"),
  ],
  invalid: [
    {
      code: wrap("expect(screen.queryByText('y')).not.toBeInTheDocument();"),
      errors: [{ messageId: 'absenceBeforeWait' }],
    },
    {
      code: wrap("expect(screen.queryByText('y')).toBeNull();"),
      errors: [{ messageId: 'absenceBeforeWait' }],
    },
    {
      code: wrap("expect(screen.queryAllByRole('row')).toHaveLength(0);"),
      errors: [{ messageId: 'absenceBeforeWait' }],
    },
    {
      code: wrap("await user.click(button);\nexpect(screen.queryByText('y')).not.toBeInTheDocument();"),
      errors: [{ messageId: 'absenceBeforeWait' }],
    },
    {
      code: wrap("expect(screen.queryByText('y')).not.toBeInTheDocument();\nawait screen.findByText('x');"),
      errors: [{ messageId: 'absenceBeforeWait' }],
    },
    {
      code: "it('a', async () => { await screen.findByText('x'); });\nit('b', async () => {\nexpect(screen.queryByText('y')).not.toBeInTheDocument();\n});",
      errors: [{ messageId: 'absenceBeforeWait' }],
    },
    {
      code: "test.each([1])('a', async () => {\nexpect(screen.queryByText('y')).not.toBeInTheDocument();\n});",
      errors: [{ messageId: 'absenceBeforeWait' }],
    },
  ],
});
