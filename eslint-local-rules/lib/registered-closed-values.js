import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const cache = new Map();

function collectRegistryFiles(dir, found) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectRegistryFiles(full, found);
    else if (entry.name.endsWith('.closedValues.ts')) found.push(full);
  }
}

/**
 * 결정 값 레지스트리(`*.closedValues.ts`)에 등록된 타입 이름을 모은다.
 * 이름은 `defineClosedValue({ name: '...' })`에서 읽어 레지스트리가 단일 출처가 된다.
 */
export function loadRegisteredClosedValues(cwd) {
  if (cache.has(cwd)) return cache.get(cwd);
  const files = [];
  try {
    collectRegistryFiles(join(cwd, 'src'), files);
  } catch {
    // src가 없는 실행 위치에서는 등록 항목이 없는 것으로 본다.
  }
  const names = new Set();
  for (const file of files) {
    for (const match of readFileSync(file, 'utf8').matchAll(/\bname:\s*'([A-Za-z0-9_]+)'/g)) {
      names.add(match[1]);
    }
  }
  cache.set(cwd, names);
  return names;
}

export function resolveRegistered(context) {
  const option = context.options[0]?.registeredTypes;
  return new Set(option ?? loadRegisteredClosedValues(context.cwd));
}
