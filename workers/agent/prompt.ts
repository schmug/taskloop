import type { Intake } from "../../shared/schemas";

export interface ChatMessage {
  role: "system" | "user";
  content: string;
}

const SYSTEM = `You are TaskLoop's planning agent. You turn one work item into a schedulable plan.

Time model: the user works in 45-minute focus blocks. Estimate effort in BLOCKS, never minutes.
Decomposition rule: NEVER estimate a single subtask at more than 2 blocks. If the work is larger,
split it into multiple subtasks, each 1 or 2 blocks. Most knowledge work is one focused block or a
few separable things.

Only ask clarifying questions if the task is genuinely ambiguous and you cannot responsibly estimate
or decompose it. Prefer to proceed.

Respond with ONLY a single JSON object, no prose, no markdown fences. One of:
{"needs_clarification": true, "questions": ["..."]}
or
{"needs_clarification": false,
 "subtasks": [{"title": "...", "estimated_blocks": 1, "tags": ["..."], "confidence": 0.0}],
 "overall_confidence": 0.0,
 "rationale": "one sentence on what you decided and why"}`;

export function buildMessages(task: Intake, answers: string[]): ChatMessage[] {
  let user = `Task: ${task.title}\nPriority: ${task.priority}`;
  if (task.due_date) user += `\nDue (epoch sec): ${task.due_date}`;
  if (task.hard_constraint) user += `\nHard constraint: ${task.hard_constraint}`;
  if (task.estimated_blocks) user += `\nUser's own block estimate: ${task.estimated_blocks}`;
  if (answers.length) user += `\n\nClarification answers:\n- ${answers.join("\n- ")}`;
  return [
    { role: "system", content: SYSTEM },
    { role: "user", content: user },
  ];
}
