import type { SubtaskRow } from "../../workers/do/schema";

export function Backlog({ items }: { items: SubtaskRow[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-zinc-600">Backlog (didn't fit today)</h3>
      <ul className="space-y-1">
        {items.map((s) => (
          <li key={s.id} className="rounded bg-zinc-100 px-3 py-1.5 text-sm">
            {s.title} · {s.estimated_blocks}b
          </li>
        ))}
      </ul>
    </div>
  );
}
