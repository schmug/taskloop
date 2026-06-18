import { slotTime } from "../../shared/time";
import type { BlockRow, DayConfigRow } from "../../workers/do/schema";

export function Calendar({
  config,
  blocks,
  onCancel,
}: {
  config: DayConfigRow;
  blocks: BlockRow[];
  onCancel?: (id: string) => void;
}) {
  const bySlot = new Map(blocks.map((b) => [b.slot_index, b]));
  return (
    <div className="flex flex-col gap-1">
      {Array.from({ length: config.slots }, (_, i) => {
        const { start, end } = slotTime(config.start_time, i, config.focus_min, config.break_min);
        const block = bySlot.get(i);
        return (
          <div key={i} className="flex items-center gap-3 border-b border-zinc-200 py-2">
            <span className="w-12 text-sm tabular-nums text-zinc-500">{start}</span>
            {block ? (
              <div
                className={`flex flex-1 items-center rounded-md px-3 py-2 text-sm ${block.origin === "agent" ? "bg-indigo-50" : "bg-emerald-50"}`}
              >
                <span>{block.title}</span>
                <span className="ml-2 rounded bg-white/70 px-1.5 py-0.5 text-xs uppercase text-zinc-500">
                  {block.origin}
                </span>
                {onCancel && (
                  <button
                    aria-label="cancel block"
                    className="ml-auto text-xs text-zinc-400 hover:text-red-500"
                    onClick={() => onCancel(block.id)}
                  >
                    ×
                  </button>
                )}
              </div>
            ) : (
              <div className="flex-1 text-xs text-zinc-300">
                {start}–{end} · free
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
