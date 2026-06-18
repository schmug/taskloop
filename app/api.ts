import type { ApiResult } from "../shared/result";

const devHeaders: Record<string, string> = import.meta.env.DEV ? { "X-Dev-Email": "dev@local" } : {};

async function unwrap<T>(res: Response): Promise<T> {
  const body = (await res.json()) as ApiResult<T>;
  if (!body.ok) throw new Error(body.error.message);
  return body.data;
}

export const api = {
  getDay: (date: string) => fetch(`/api/day?date=${date}`, { headers: devHeaders }).then(unwrap),
  createTask: (title: string, date: string, extra: Record<string, unknown> = {}) =>
    fetch(`/api/tasks?date=${date}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...devHeaders },
      body: JSON.stringify({ title, ...extra }),
    }).then(unwrap),
  answer: (taskId: string, answers: string[], date: string) =>
    fetch(`/api/tasks/${taskId}/answers?date=${date}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...devHeaders },
      body: JSON.stringify({ answers }),
    }).then(unwrap),
  moveBlock: (id: string, day: string, slot_index: number) =>
    fetch(`/api/blocks/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...devHeaders },
      body: JSON.stringify({ day, slot_index }),
    }).then(unwrap),
  deleteBlock: (id: string) =>
    fetch(`/api/blocks/${id}`, { method: "DELETE", headers: devHeaders }).then(unwrap),
  addBlock: (day: string, slot_index: number, title: string) =>
    fetch(`/api/blocks`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...devHeaders },
      body: JSON.stringify({ day, slot_index, title }),
    }).then(unwrap),
};
