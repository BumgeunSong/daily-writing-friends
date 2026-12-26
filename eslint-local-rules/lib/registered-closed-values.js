import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const cache = new Map();

function collectClosedValueFiles(dir, found) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectClosedValueFiles(full, found);
    else if (entry.name.endsWith('.closedValues.ts')) found.push(full);
  }
}

export function loadRegisteredClosedValues(cwd) {
  if (cache.has(cwd)) return cache.get(cwd);
  const files = [];
  const sourceDir = join(cwd, 'src');
  if (existsSync(sourceDir)) collectClosedValueFiles(sourceDir, files);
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
