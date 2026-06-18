export interface Placeable {
  subtaskId: string;
  blocks: 1 | 2;
  dueDate: number | null;
  createdAt: number;
}
export interface Placement {
  subtaskId: string;
  slotIndices: number[];
}
export interface PlaceResult {
  placements: Placement[];
  backlog: string[];
}

/** Find the earliest run of `n` consecutive free slots in [0,total). Returns the start, or -1. */
function firstFreeRun(taken: Set<number>, n: number, total: number): number {
  for (let i = 0; i + n <= total; i++) {
    let ok = true;
    for (let k = 0; k < n; k++)
      if (taken.has(i + k)) {
        ok = false;
        break;
      }
    if (ok) return i;
  }
  return -1;
}

export function place(items: Placeable[], occupied: number[], totalSlots: number): PlaceResult {
  const taken = new Set<number>(occupied);
  const ordered = [...items].sort(
    (a, b) => (a.dueDate ?? Infinity) - (b.dueDate ?? Infinity) || a.createdAt - b.createdAt,
  );
  const placements: Placement[] = [];
  const backlog: string[] = [];
  for (const it of ordered) {
    const start = firstFreeRun(taken, it.blocks, totalSlots);
    if (start === -1) {
      backlog.push(it.subtaskId);
      continue;
    }
    const slotIndices: number[] = [];
    for (let k = 0; k < it.blocks; k++) {
      taken.add(start + k);
      slotIndices.push(start + k);
    }
    placements.push({ subtaskId: it.subtaskId, slotIndices });
  }
  return { placements, backlog };
}
