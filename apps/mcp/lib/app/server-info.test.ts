import { existsSync } from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describe, expect, it } from 'vitest';
import { serverInfo } from './server-info';

const PUBLIC_DIR = path.resolve(__dirname, '../../public');
const MIME_BY_EXTENSION: Record<string, string> = { '.webp': 'image/webp', '.png': 'image/png' };

async function initializedIcons() {
  const server = new McpServer(serverInfo, { capabilities: { tools: {} } });
  const client = new Client({ name: 'test', version: '0.0.0' });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client.getServerVersion()?.icons;
}

describe('serverInfo', () => {
  it('initialize 응답에 배포 도메인 절대 https URL 아이콘이 담긴다', async () => {
    const origin = 'https://daily-writing-friends-mcp.vercel.app';

    expect(await initializedIcons()).toEqual([
      { src: `${origin}/maegeul-poodle-avatar.webp`, mimeType: 'image/webp', sizes: ['192x192'] },
      { src: `${origin}/maegeul-poodle-avatar.png`, mimeType: 'image/png', sizes: ['192x192'] },
    ]);
  });

  it('각 아이콘 src가 public의 실제 파일을 가리키고 mimeType이 확장자와 맞는다', async () => {
    for (const icon of (await initializedIcons()) ?? []) {
      const { pathname } = new URL(icon.src);

      expect(existsSync(path.join(PUBLIC_DIR, pathname))).toBe(true);
      expect(icon.mimeType).toBe(MIME_BY_EXTENSION[path.extname(pathname)]);
    }
  });
});
