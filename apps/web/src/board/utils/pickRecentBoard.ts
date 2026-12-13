import type { Board } from '@/board/model/Board';

const startOf = (board: Board) => board.firstDay?.toDate().getTime() ?? Number.NEGATIVE_INFINITY;
const endOf = (board: Board) => board.lastDay?.toDate().getTime() ?? Number.POSITIVE_INFINITY;

function byId(a: Board, b: Board): number {
  return a.id.localeCompare(b.id);
}

/** 정렬 기준이 같은 게시판끼리는 id로 가려, 입력 순서와 무관하게 결과가 하나로 정해진다. */
function pickFirst(boards: Board[], compare: (a: Board, b: Board) => number): Board | null {
  if (boards.length === 0) return null;
  return [...boards].sort((a, b) => compare(a, b) || byId(a, b))[0];
}

/**
 * 권한 있는 게시판 중 지금 들어갈 곳을 고른다.
 *
 * 우선순위: 진행 중(가장 늦게 시작한 것) → 예정(가장 가까운 것) → 방금 끝난 기수.
 * 기수 사이의 공백(금 밤~월 아침)에는 예정 기수가 있으면 그쪽, 없으면 방금 끝난 기수에 남는다.
 * 기간이 없는 게시판은 시작도 끝도 없는 상시 게시판이므로 늘 진행 중으로 본다.
 * 시각은 모두 절대 시각으로 비교한다. 경계는 양 끝을 포함한다(`first <= now <= last`).
 */
export function pickRecentBoard(boards: Board[], now: Date): Board | null {
  const t = now.getTime();
  const ongoing = boards.filter((b) => startOf(b) <= t && t <= endOf(b));
  const upcoming = boards.filter((b) => startOf(b) > t);
  const ended = boards.filter((b) => endOf(b) < t);

  return (
    pickFirst(ongoing, (a, b) => startOf(b) - startOf(a)) ??
    pickFirst(upcoming, (a, b) => startOf(a) - startOf(b)) ??
    pickFirst(ended, (a, b) => endOf(b) - endOf(a))
  );
}
