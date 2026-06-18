import { useState } from "react";

export function IntakeForm({ onSubmit }: { onSubmit: (title: string) => void }) {
  const [title, setTitle] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) {
          onSubmit(title.trim());
          setTitle("");
        }
      }}
    >
      <input
        className="flex-1 rounded border px-3 py-2 text-sm"
        placeholder="What do you need to get done?"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <button className="rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white">Add</button>
    </form>
  );
}
