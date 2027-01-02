import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describe, expect, it } from 'vitest';
import { serverInfo } from './server-info';

describe('serverInfo', () => {
  it('initialize 응답에 절대 https URL 아이콘이 담긴다', async () => {
    const server = new McpServer(serverInfo, { capabilities: { tools: {} } });
    const client = new Client({ name: 'test', version: '0.0.0' });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);

    const icons = client.getServerVersion()?.icons;

    expect(icons?.length).toBeGreaterThan(0);
    for (const icon of icons ?? []) {
      expect(icon.src).toMatch(/^https:\/\/.+\/maegeul-poodle-avatar\.(webp|png)$/);
    }
  });
});
