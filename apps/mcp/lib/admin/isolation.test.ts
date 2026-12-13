import path from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';
import { requireAdmin, type AdminSession } from './admin';
import { createServiceClient } from './service-client';

const root = path.resolve(__dirname, '../..');
const eslint = new ESLint({ cwd: root });

async function lint(code: string, file: string) {
  const [result] = await eslint.lintText(code, { filePath: path.join(root, file) });
  return result.messages.filter((m) => m.ruleId === 'no-restricted-imports' || m.ruleId === 'no-restricted-syntax');
}

describe('service role 격리 lint', () => {
  const bypasses: [string, string][] = [
    ['정적 import', "import { createServiceClient } from '../admin/service-client';\nexport const x = createServiceClient;"],
    ['별칭 정적 import', "import { createServiceClient } from '@/lib/admin/service-client';\nexport const x = createServiceClient;"],
    ['동적 import', "export const x = () => import('../admin/service-client');"],
    ['동적 import(변수 경로)', "export const x = (p: string) => import(p);"],
    ['require', "export const x = require('../admin/service-client');"],
    ['직접 createClient', "import { createClient } from '@supabase/supabase-js';\nexport const x = createClient('u', 'k');"],
    ['네임스페이스 createClient', "import * as s from '@supabase/supabase-js';\nexport const x = s.createClient('u', 'k');"],
    ['createClient 재수출', "export { createClient } from '@supabase/supabase-js';"],
    ['환경변수 직접 읽기', "export const k = process.env.SUPABASE_SERVICE_ROLE_KEY;"],
    ['환경변수 대괄호 읽기', "export const k = process.env['SUPABASE_SERVICE_ROLE_KEY'];"],
    ['환경변수 구조 분해', "export const { SUPABASE_SERVICE_ROLE_KEY: k } = process.env;"],
    ['환경변수 템플릿', 'export const k = process.env[`SUPABASE_SERVICE_ROLE_${"KEY"}`];'],
  ];

  describe.each(['lib/app/bypass.ts', 'app/api/[transport]/bypass.ts', 'lib/admin/register-notice-tools.ts'])('%s', (file) => {
    it.each(bypasses)('%s는 막힌다', async (_name, code) => {
      expect((await lint(code, file)).length).toBeGreaterThan(0);
    });
  });

  it('읽기 경로에서 lib/admin 전체를 가져오는 것도 막는다', async () => {
    expect((await lint("import { requireAdmin } from '../admin/admin';\nexport const x = requireAdmin;", 'lib/app/bypass.ts')).length).toBeGreaterThan(0);
  });

  it('허용된 위치와 쓰임은 통과한다', async () => {
    expect(await lint("import { createServiceClient } from './service-client';\nexport const x = createServiceClient;", 'lib/admin/run-admin-tool.ts')).toEqual([]);
    expect(await lint("import { createClient } from '@supabase/supabase-js';\nexport const x = createClient;", 'lib/app/supabase.ts')).toEqual([]);
    expect(await lint("import type { SupabaseClient } from '@supabase/supabase-js';\nexport type X = SupabaseClient;", 'lib/app/queries.ts')).toEqual([]);
  });
});

describe('AdminSession 위조', () => {
  it('as 캐스트로 만든 증표로는 service role 클라이언트를 만들 수 없다', () => {
    process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    const forged = { email: 'x@x.com' } as unknown as AdminSession;
    expect(() => createServiceClient(forged)).toThrow(/admin/i);
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  it('발급받은 증표를 복사해도 통과하지 못한다', () => {
    process.env.ADMIN_EMAILS = 'a@x.com';
    process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    const real = requireAdmin({ token: 't', clientId: 'c', scopes: [], extra: { email: 'a@x.com' } });
    expect(() => createServiceClient(real)).not.toThrow();
    expect(() => createServiceClient({ ...real } as AdminSession)).toThrow();
    delete process.env.ADMIN_EMAILS;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  it('타입 수준에서도 평범한 객체는 증표가 아니다', () => {
    // @ts-expect-error 브랜드가 없는 객체는 AdminSession에 넣을 수 없다
    const plain: AdminSession = { email: 'x@x.com' };
    expect(plain.email).toBe('x@x.com');
  });
});
