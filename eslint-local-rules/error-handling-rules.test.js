import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import noSwallowedError from './no-swallowed-error.js';
import consumeSupabaseError from './consume-supabase-error.js';
import noCaptureInOnError from './no-capture-in-on-error.js';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: { parser: tseslint.parser, ecmaVersion: 2022, sourceType: 'module' },
});

ruleTester.run('no-swallowed-error (규칙 2)', noSwallowedError, {
  valid: [
    'try { run(); } catch (e) { report(e); }',
    'try { run(); } catch (e) { throw e; }',
    'promise.catch((e) => report(e));',
    'promise.catch(() => { notify(); });',
    'swallowError(promise, "초안 삭제 실패는 저장 흐름과 무관하다");',
  ],
  invalid: [
    { code: 'try { run(); } catch {}', errors: [{ messageId: 'emptyCatch' }] },
    { code: 'try { run(); } catch (e) { /* ignore */ }', errors: [{ messageId: 'emptyCatch' }] },
    { code: 'promise.catch(() => undefined);', errors: [{ messageId: 'emptyPromiseCatch' }] },
    { code: 'promise.catch(() => null);', errors: [{ messageId: 'emptyPromiseCatch' }] },
    { code: 'promise.catch(() => void 0);', errors: [{ messageId: 'emptyPromiseCatch' }] },
    { code: 'promise.catch(() => {});', errors: [{ messageId: 'emptyPromiseCatch' }] },
    { code: 'promise.catch(function () { return null; });', errors: [{ messageId: 'emptyPromiseCatch' }] },
  ],
});

ruleTester.run('consume-supabase-error (규칙 4)', consumeSupabaseError, {
  valid: [
    'const { data, error } = await supabase.from("a").select(); if (error) throw error;',
    'const { error } = await supabase.from("a").insert(row); throwOnError({ error });',
    'const { data } = await supabase.from("a").select().throwOnError();',
    'await supabase.from("a").insert(row).throwOnError();',
    'const { data } = await supabase.auth.getUser();',
    'const { data, ...rest } = await supabase.from("a").select();',
    'const { data, error: err } = await supabase.rpc("f"); if (err) throw err;',
    'const { error } = await somethingElse(); log();',
  ],
  invalid: [
    {
      code: 'const { data, error } = await supabase.from("a").select(); return data;',
      errors: [{ messageId: 'errorUnused' }],
    },
    {
      code: 'const { data } = await supabase.from("a").select(); return data;',
      errors: [{ messageId: 'errorDropped' }],
    },
    {
      code: 'const { data, error: e } = await client.rpc("f"); return data;',
      errors: [{ messageId: 'errorUnused' }],
    },
    { code: 'await supabase.from("a").insert(row);', errors: [{ messageId: 'resultIgnored' }] },
  ],
});

ruleTester.run('no-capture-in-on-error (규칙 9)', noCaptureInOnError, {
  valid: [
    'useQuery({ queryKey, queryFn, onError: (e) => toast.error(e.message) });',
    'useQuery({ queryKey, queryFn, onSuccess: () => Sentry.captureException(x) });',
    'new QueryCache({ onError: (e) => Sentry.captureException(e) });',
    'new MutationCache({ onError: (e) => captureException(e) });',
    'function report(e) { Sentry.captureException(e); }',
  ],
  invalid: [
    {
      code: 'useQuery({ onError: (e) => { Sentry.captureException(e); } });',
      errors: [{ messageId: 'doubleReport' }],
    },
    {
      code: 'useMutation({ onError(e) { captureException(e); } });',
      errors: [{ messageId: 'doubleReport' }],
    },
    {
      code: 'useMutation({ onError: function (e) { if (x) { Sentry.captureException(e); } } });',
      errors: [{ messageId: 'doubleReport' }],
    },
  ],
});
