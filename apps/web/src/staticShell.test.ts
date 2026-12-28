import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8');
const css = readFileSync(resolve(__dirname, 'index.css'), 'utf8');
const themeScript = /<script id="theme-init">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';

function runThemeScript({ stored, systemDark }: { stored: string | null; systemDark: boolean }) {
  localStorage.clear();
  if (stored) localStorage.setItem('theme-preference-v2', stored);
  vi.stubGlobal('matchMedia', () => ({ matches: systemDark }));
  document.documentElement.className = 'antialiased';
  new Function(themeScript)();
  return document.documentElement.classList;
}

function tokenHsl(block: 'root' | 'dark', token: string): string {
  const selector = block === 'root' ? ':root' : '.dark';
  const body = new RegExp(`${selector}\\s*\\{([\\s\\S]*?)\\n  \\}`).exec(css)?.[1] ?? '';
  const [h, s, l] = new RegExp(`--${token}:\\s*([^;]+);`).exec(body)?.[1].split(/\s+/) ?? [];
  return `hsl(${h} ${s} ${l})`;
}

describe('index.html 정적 셸', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('#root 안에 JS 없이 보이는 셸을 둔다', () => {
    expect(html).toMatch(/<div id="root">\s*<div id="app-shell"/);
  });

  it('실제 화면에 없는 헤더나 앱 이름 문구를 셸에 넣지 않는다', () => {
    const shell = /<div id="app-shell"[\s\S]*?<\/div>\s*<\/div>/.exec(html)?.[0] ?? '';
    expect(shell).not.toContain('<header');
    expect(shell).not.toContain('매일 글쓰기 프렌즈');
  });

  it('저장된 선호가 dark면 첫 페인트 전에 dark 클래스를 단다', () => {
    expect(runThemeScript({ stored: 'dark', systemDark: false }).contains('dark')).toBe(true);
  });

  it('저장된 선호가 light면 시스템이 dark여도 light를 단다', () => {
    const classes = runThemeScript({ stored: 'light', systemDark: true });
    expect(classes.contains('light')).toBe(true);
    expect(classes.contains('dark')).toBe(false);
  });

  it('선호가 없으면 시스템 테마를 따른다', () => {
    expect(runThemeScript({ stored: null, systemDark: true }).contains('dark')).toBe(true);
    expect(runThemeScript({ stored: null, systemDark: false }).contains('light')).toBe(true);
  });

  it('다른 html 클래스는 지우지 않는다', () => {
    expect(runThemeScript({ stored: 'dark', systemDark: false }).contains('antialiased')).toBe(true);
  });

  it('localStorage를 읽지 못해도 시스템 다크 사용자에게 다크를 단다', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    document.documentElement.className = '';
    new Function(themeScript)();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    vi.restoreAllMocks();
  });

  it('셸 배경색이 index.css 테마 토큰과 같다', () => {
    expect(html).toContain(`background: ${tokenHsl('root', 'background')}`);
    expect(html).toContain(`html.dark { background: ${tokenHsl('dark', 'background')}`);
  });
});
