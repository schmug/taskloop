// One statement per array entry — exec() is called per-statement (no reliance on
// multi-statement batching), each idempotent via IF NOT EXISTS.
export const DDL_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'captured',
    estimated_blocks INTEGER,
    priority TEXT NOT NULL DEFAULT 'normal',
    due_date INTEGER,
    hard_constraint TEXT,
    blocked_by TEXT,
    overall_confidence REAL,
    rationale TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS subtasks (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    title TEXT NOT NULL,
    estimated_blocks INTEGER NOT NULL,
    tags TEXT NOT NULL DEFAULT '[]',
    order_index INTEGER NOT NULL,
    confidence REAL NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS blocks (
    id TEXT PRIMARY KEY,
    subtask_id TEXT,
    day TEXT NOT NULL,
    slot_index INTEGER NOT NULL,
    kind TEXT NOT NULL DEFAULT 'focus',
    origin TEXT NOT NULL,
    title TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS day_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    start_time TEXT NOT NULL,
    focus_min INTEGER NOT NULL,
    break_min INTEGER NOT NULL,
    slots INTEGER NOT NULL
  )`,
];
