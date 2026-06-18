export type TaskStatus = "captured" | "planned" | "scheduled" | "done";
export type Priority = "low" | "normal" | "high";
export type BlockOrigin = "agent" | "human";

export interface TaskRow {
  id: string;
  title: string;
  status: TaskStatus;
  estimated_blocks: number | null;
  priority: Priority;
  due_date: number | null;
  hard_constraint: string | null;
  blocked_by: string | null; // stubbed, unused in v0
  overall_confidence: number | null;
  rationale: string | null;
  created_at: number;
}

export interface SubtaskRow {
  id: string;
  task_id: string;
  title: string;
  estimated_blocks: number; // 1 or 2
  tags: string; // JSON array string
  order_index: number;
  confidence: number;
  created_at: number;
}

export interface BlockRow {
  id: string;
  subtask_id: string | null;
  day: string; // YYYY-MM-DD
  slot_index: number; // 0..7
  kind: "focus";
  origin: BlockOrigin;
  title: string;
  created_at: number;
}

export interface DayConfigRow {
  start_time: string;
  focus_min: number;
  break_min: number;
  slots: number;
}
