/**
 * 인증과 라우팅 판정이 끝나기 전에 보이는 중립 셸.
 * 실제 화면에 없는 헤더를 그리지 않는다. index.html의 `#app-shell`과 같은 배경, 같은 로고, 같은 위치라 교체될 때 어긋나지 않는다.
 */
export function AppShellSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="불러오는 중"
      className="flex min-h-screen items-center justify-center bg-background text-foreground"
    >
      <svg aria-hidden="true" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor">
        <path d="M6.28513 13.091L14.2831 3.60745L15.3286 3.32997L18.1738 5.72949L18.0767 6.80681L10.0788 16.2904L5.89683 17.4003L6.28513 13.091Z" />
        <path d="M12.7844 5.15353L16.6778 8.61429" />
        <path d="M5.5 19H19.5" strokeLinecap="round" />
      </svg>
    </div>
  );
}
