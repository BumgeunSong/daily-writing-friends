const DEPLOY_ORIGIN = 'https://daily-writing-friends-mcp.vercel.app';

/** initialize 응답의 serverInfo. 클라이언트가 커넥터 아이콘으로 쓰므로 src는 절대 https URL이어야 한다. */
export const serverInfo = {
  name: 'daily-writing-friends',
  version: '2.0.0',
  icons: [
    { src: `${DEPLOY_ORIGIN}/maegeul-poodle-avatar.webp`, mimeType: 'image/webp', sizes: ['192x192'] },
    { src: `${DEPLOY_ORIGIN}/maegeul-poodle-avatar.png`, mimeType: 'image/png', sizes: ['192x192'] },
  ],
};
