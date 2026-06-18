import { useState } from "react";

export function ClarifyPanel({
  questions,
  onSubmit,
}: {
  questions: string[];
  onSubmit: (answers: string[]) => void;
}) {
  const [answers, setAnswers] = useState<string[]>(questions.map(() => ""));
  return (
    <div className="rounded-md border border-amber-300 bg-amber-50 p-3">
      <p className="mb-2 text-sm font-medium text-amber-800">A couple of quick questions:</p>
      {questions.map((q, i) => (
        <div key={i} className="mb-2">
          <label className="block text-sm text-zinc-700">{q}</label>
          <input
            className="mt-1 w-full rounded border px-2 py-1 text-sm"
            value={answers[i]}
            onChange={(e) => setAnswers((a) => a.map((v, j) => (j === i ? e.target.value : v)))}
          />
        </div>
      ))}
      <button
        className="rounded bg-amber-600 px-3 py-1.5 text-sm text-white"
        onClick={() => onSubmit(answers)}
      >
        Submit answers
      </button>
    </div>
  );
}
