import { PlanResultSchema, type PlanResult } from "../../shared/schemas";
import type { ChatMessage } from "./prompt";

export const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

/** Extract the first JSON object from a model string and validate it. Throws on failure. */
export function parseModelPlan(raw: string): PlanResult {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) throw new Error("no JSON object in model output");
  const slice = raw.slice(start, end + 1);
  const obj = JSON.parse(slice);
  return PlanResultSchema.parse(obj);
}

/** Run the model, retrying parse failures up to 2 extra times (3 total). */
export async function callModel(ai: Ai, messages: ChatMessage[]): Promise<PlanResult> {
  let lastErr: unknown;
  const convo = [...messages];
  for (let attempt = 0; attempt < 3; attempt++) {
    const out = (await ai.run(MODEL, {
      messages: convo,
      max_tokens: 1024,
      temperature: 0.2,
    } as any)) as { response?: string };
    try {
      return parseModelPlan(out.response ?? "");
    } catch (e) {
      lastErr = e;
      convo.push({
        role: "user",
        content:
          "Your previous reply was not valid JSON matching the schema. Reply with ONLY the JSON object.",
      });
    }
  }
  throw new Error(`model did not return valid plan JSON after 3 attempts: ${String(lastErr)}`);
}
