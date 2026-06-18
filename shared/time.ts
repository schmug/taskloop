export const nowSec = (): number => Math.floor(Date.now() / 1000);

const pad = (n: number) => String(n).padStart(2, "0");
const fmt = (mins: number) => `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;

export function slotTime(startTime: string, slotIndex: number, focusMin: number, breakMin: number) {
  const [h, m] = startTime.split(":").map(Number);
  const base = h * 60 + m + slotIndex * (focusMin + breakMin);
  return { start: fmt(base), end: fmt(base + focusMin) };
}

export const todayUTC = (): string => new Date().toISOString().slice(0, 10);
