# red-green 증적 프로토타입 (이슈 1054)

머지 대상이 아니다. CI에 연결하지 않는다.

- `classify.mjs`: diff 경로와 제목 prefix만으로 PR 유형(behavior/refactor/exempt/undecidable)을 나눈다.
- `run.mjs <worktree> <mergeSha>...`: squash merge 커밋의 `sha^`(base)와 `sha`(head)를 격리 worktree에서 체크아웃한다. ref마다 lockfile이 다르면 `pnpm install`을 다시 한다. PR이 바꾼 vitest 파일만 돌린다. behavior는 head 테스트를 base 소스 위에 얹어 red를 본다.
- 결과 표는 이슈 1054 코멘트에 있다.
