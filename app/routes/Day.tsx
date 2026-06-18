import { useEffect, useState } from "react";
import { api } from "../api";
import { todayUTC } from "../../shared/time";
import { Calendar } from "../components/Calendar";
import { Backlog } from "../components/Backlog";
import { IntakeForm } from "../components/IntakeForm";
import { ClarifyPanel } from "../components/ClarifyPanel";

export function Day() {
  const date = todayUTC();
  const [day, setDay] = useState<any>(null);
  const [pending, setPending] = useState<{ taskId: string; questions: string[] } | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const refresh = () => api.getDay(date).then(setDay);
  useEffect(() => {
    refresh();
  }, []);

  async function addTask(title: string) {
    setBanner(null);
    const res: any = await api.createTask(title, date);
    handlePlan(res);
  }
  async function submitAnswers(answers: string[]) {
    if (!pending) return;
    const res: any = await api.answer(pending.taskId, answers, date);
    setPending(null);
    handlePlan(res);
  }
  function handlePlan(res: any) {
    if (res.plan?.needs_clarification) {
      setPending({ taskId: res.task?.id ?? res.taskId, questions: res.plan.questions });
    } else if (res.plan) {
      setBanner(
        `Scheduled · confidence ${Math.round((res.plan.overall_confidence ?? 0) * 100)}% · ${res.plan.rationale}`,
      );
    }
    if (res.day) setDay(res.day);
  }

  if (!day) return <div className="p-6 text-sm text-zinc-400">Loading…</div>;
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-6">
      <h1 className="text-lg font-semibold">Today · {date}</h1>
      <IntakeForm onSubmit={addTask} />
      {pending && <ClarifyPanel questions={pending.questions} onSubmit={submitAnswers} />}
      {banner && <div className="rounded-md bg-indigo-50 px-3 py-2 text-sm text-indigo-800">{banner}</div>}
      <Calendar
        config={day.config}
        blocks={day.blocks}
        onCancel={async (id) => {
          await api.deleteBlock(id);
          refresh();
        }}
      />
      <Backlog items={day.backlog} />
    </div>
  );
}
