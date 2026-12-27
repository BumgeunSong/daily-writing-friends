import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import noSwallowedError from './no-swallowed-error.js';
import consumeSupabaseError from './consume-supabase-error.js';
import noCaptureInOnError from './no-capture-in-on-error.js';
import noGenericErrorThrow from './no-generic-error-throw.js';
import noEnumLiteralClosedValue from './no-enum-literal-closed-value.js';
import closedValueBypass from './closed-value-bypass.js';
import noLiteralNoActionMessage from './no-literal-no-action-message.js';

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
    'swallowSync(() => localStorage.clear(), "스토리지 정리는 최선 노력이다");',
    'swallowSync(() => JSON.parse(raw), "손상된 값은 기본값으로 충분하다", null);',
  ],
  invalid: [
    { code: 'try { run(); } catch {}', errors: [{ messageId: 'emptyCatch' }] },
    { code: 'try { run(); } catch (e) { /* ignore */ }', errors: [{ messageId: 'emptyCatch' }] },
    { code: 'promise.catch(() => undefined);', errors: [{ messageId: 'emptyPromiseCatch' }] },
    { code: 'promise.catch(() => null);', errors: [{ messageId: 'emptyPromiseCatch' }] },
    { code: 'promise.catch(() => void 0);', errors: [{ messageId: 'emptyPromiseCatch' }] },
    { code: 'promise.catch(() => {});', errors: [{ messageId: 'emptyPromiseCatch' }] },
    { code: 'promise.catch(function () { return null; });', errors: [{ messageId: 'emptyPromiseCatch' }] },
    { code: 'swallowError(promise);', errors: [{ messageId: 'missingReason' }] },
    { code: 'swallowError(promise, "");', errors: [{ messageId: 'missingReason' }] },
    { code: 'swallowSync(() => localStorage.clear());', errors: [{ messageId: 'missingReason' }] },
    { code: 'swallowSync(() => localStorage.clear(), "  ");', errors: [{ messageId: 'missingReason' }] },
    { code: 'try { run(); } catch { /* best-effort: 이유를 주석으로 달아도 막는다 */ }', errors: [{ messageId: 'emptyCatch' }] },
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

ruleTester.run('no-generic-error-throw (규칙 8)', noGenericErrorThrow, {
  valid: [
    'throw new DomainFailure("파일이 큽니다");',
    'throw new EnvironmentFailure("offline");',
    'throw new Defect("불변식 위반");',
    'throw error;',
    'throw new SupabaseWriteError(error);',
  ],
  invalid: [
    { code: 'throw new Error("x");', errors: [{ messageId: 'genericThrow' }] },
    { code: 'throw Error("x");', errors: [{ messageId: 'genericThrow' }] },
    { code: 'throw new TypeError("x");', errors: [{ messageId: 'genericThrow' }] },
    { code: 'throw "x";', errors: [{ messageId: 'nonErrorThrow' }] },
    { code: 'throw `x ${y}`;', errors: [{ messageId: 'nonErrorThrow' }] },
  ],
});

const registeredTypes = ['PostVisibility'];
const options = [{ registeredTypes }];

ruleTester.run('closed-value-bypass (규칙 6)', closedValueBypass, {
  valid: [
    { code: 'const v = parsePostVisibility(row.visibility);', options },
    { code: 'const s = z.nativeEnum(PostVisibility).catch(closedCatch("PostVisibility", CLOSED));', options },
    { code: 'const s = z.nativeEnum(Other);', options },
    { code: 'const filter = z.enum(["recent", "best"]);', options },
    { code: 'const n = raw as Account;', options },
    { code: 'const label = title ?? "제목 없음";', options },
    { code: 'const v = other ?? Other.A;', options },
    {
      code: 'switch (v) { case PostVisibility.BOARD: break; default: assertNever(v); }',
      options,
    },
    {
      code: 'switch (v) { case PostVisibility.BOARD: break; default: { const _x: never = v; } }',
      options,
    },
    { code: 'switch (v) { case "a": break; }', options },
  ],
  invalid: [
    {
      code: 'const schema = z.nativeEnum(PostVisibility);',
      options,
      errors: [{ messageId: 'schemaNotClosed' }],
    },
    {
      code: 'const schema = z.nativeEnum(PostVisibility).optional();',
      options,
      errors: [{ messageId: 'schemaNotClosed' }],
    },
    { code: 'const v = raw as PostVisibility;', options, errors: [{ messageId: 'assertion' }] },
    { code: 'const v = <PostVisibility>raw;', options, errors: [{ messageId: 'assertion' }] },
    { code: 'const v = row.visibility ?? PostVisibility.MEMBERS;', options, errors: [{ messageId: 'openDefault' }] },
    { code: 'const v = row.visibility || "public";', options, errors: [{ messageId: 'openDefault' }] },
    { code: 'const v = visibility ?? "public";', options, errors: [{ messageId: 'openDefault' }] },
    {
      code: 'switch (v) { case PostVisibility.BOARD: break; }',
      options,
      errors: [{ messageId: 'switchNotClosed' }],
    },
    {
      code: 'switch (v) { case PostVisibility.BOARD: break; default: break; }',
      options,
      errors: [{ messageId: 'switchNotClosed' }],
    },
  ],
});

ruleTester.run('no-enum-literal-closed-value (규칙 6 보조)', noEnumLiteralClosedValue, {
  valid: [
    'const filter = z.enum(["recent", "best"]);',
    'const postVisibilitySchema = z.nativeEnum(PostVisibility);',
    'const roleSchema = z.enum(values);',
  ],
  invalid: [
    { code: 'const postVisibilitySchema = z.enum(["members", "board"]);', errors: [{ messageId: 'enumLiteral' }] },
    { code: 'const form = { role: z.enum(["admin", "guest"]) };', errors: [{ messageId: 'enumLiteral' }] },
    { code: 'const consent = z.enum(["yes", "no"]).optional();', errors: [{ messageId: 'enumLiteral' }] },
  ],
});

const jsx = { languageOptions: { parser: tseslint.parser, ecmaVersion: 2022, sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } } } };

new RuleTester(jsx).run('no-literal-no-action-message (규칙 11)', noLiteralNoActionMessage, {
  valid: [
    'useMutation({ onError: () => toast.error(NO_ACTION_ERROR_MESSAGE) });',
    'try { run(); } catch { toast.error(NO_ACTION_ERROR_MESSAGE); }',
    'toast.error("제목을 입력해 주세요");',
    'function save() { if (!title) toast.error("제목을 입력해 주세요"); }',
    'try { run(); } catch (e) { toast.error(e instanceof DomainFailure ? "이미 신청했어요" : NO_ACTION_ERROR_MESSAGE); }',
    'try { run(); } catch (e) { if (isDuplicate(e)) toast.error("이미 신청했어요"); else toast.error(NO_ACTION_ERROR_MESSAGE); }',
    'useMutation({ onError: (e) => { if (e instanceof DomainFailure) toast.error("파일이 커요"); } });',
    'const view = isError ? <p>{NO_ACTION_ERROR_MESSAGE}</p> : <p>목록</p>;',
    'const view = isError && <Button>다시 시도</Button>;',
    'const view = !isError && <p>목록</p>;',
    'const view = isError && <button>다시 시도</button>;',
    'const view = isError && <a href="/">홈으로</a>;',
    'const view = isError ? <p>{NO_ACTION_ERROR_MESSAGE}</p> : <p>불러왔어요</p>;',
    'useMutation({ onError: (e) => { switch (e.kind) { case "dup": toast.error("이미 신청했어요"); break; } } });',
    'const view = isLoading && <p>불러오는 중</p>;',
    'const Status = ({ errorMessage = NO_ACTION_ERROR_MESSAGE }) => null;',
    'const view = <StatusMessage error errorMessage={NO_ACTION_ERROR_MESSAGE} />;',
    'const view = <StatusMessage loadingMessage="불러오는 중" />;',
    'const view = <p>안내 문구</p>;',
  ],
  invalid: [
    { code: 'useMutation({ onError: () => toast.error("저장하지 못했어요") });', errors: [{ messageId: 'literalMessage' }] },
    { code: 'useMutation({ onError: (e) => toast.error(`실패`) });', errors: [{ messageId: 'literalMessage' }] },
    { code: 'try { run(); } catch { toast.error("실패했어요"); }', errors: [{ messageId: 'literalMessage' }] },
    {
      code: 'try { run(); } catch (e) { console.error(e); toast.error("실패했어요"); }',
      errors: [{ messageId: 'literalMessage' }],
    },
    { code: 'useMutation({ onError: (e) => { log(e); toast.error("실패했어요"); } });', errors: [{ messageId: 'literalMessage' }] },
    {
      code: 'useMutation({ onError: (e) => { const check = () => e instanceof DomainFailure; toast.error("실패"); } });',
      errors: [{ messageId: 'literalMessage' }],
    },
    { code: 'useMutation({ onError() { toast.error("실패했어요"); } });', errors: [{ messageId: 'literalMessage' }] },
    { code: 'try { run(); } catch ({ message }) { toast.error("실패했어요"); }', errors: [{ messageId: 'literalMessage' }] },
    { code: 'const view = isError && <div>불러오지 못했어요</div>;', errors: [{ messageId: 'literalMessage' }] },
    { code: 'if (isError) { toast.warning("불러오지 못했어요"); }', errors: [{ messageId: 'literalMessage' }] },
    { code: 'const view = isError ? <p>불러오지 못했어요</p> : null;', errors: [{ messageId: 'literalMessage' }] },
    { code: 'const view = error && <p>{"불러오지 못했어요"}</p>;', errors: [{ messageId: 'literalMessage' }] },
    { code: 'const view = query.isError && <p>불러오지 못했어요</p>;', errors: [{ messageId: 'literalMessage' }] },
    { code: 'const Status = ({ errorMessage = "문제가 생겼어요" }) => null;', errors: [{ messageId: 'literalMessage' }] },
    { code: 'const view = <StatusMessage error errorMessage="문제가 생겼어요" />;', errors: [{ messageId: 'literalMessage' }] },
    { code: 'const view = <StatusMessage errorMessage={"문제가 생겼어요"} />;', errors: [{ messageId: 'literalMessage' }] },
    { code: 'const props = { errorMessage: "문제가 생겼어요" };', errors: [{ messageId: 'literalMessage' }] },
  ],
});
