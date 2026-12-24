import type { Lesson } from '../shared';

export type PositionedLesson = { lesson: Lesson; lane: number; lanes: number };

export function layoutDay(lessons: Lesson[]): PositionedLesson[] {
  const positioned: PositionedLesson[] = [];
  const sorted = [...lessons].sort((a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id));
  let cluster: PositionedLesson[] = [];
  let occupiedUntil: number[] = [];
  function closeCluster() {
    for (const position of cluster) position.lanes = occupiedUntil.length;
    positioned.push(...cluster);
    cluster = [];
    occupiedUntil = [];
  }
  for (const lesson of sorted) {
    if (occupiedUntil.length && occupiedUntil.every(end => end <= lesson.start)) closeCluster();
    let lane = occupiedUntil.findIndex(end => end <= lesson.start);
    if (lane < 0) lane = occupiedUntil.length;
    occupiedUntil[lane] = lesson.end;
    cluster.push({ lesson, lane, lanes: 1 });
  }
  closeCluster();
  return positioned;
}
