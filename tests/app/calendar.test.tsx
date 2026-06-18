import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Calendar } from "../../app/components/Calendar";

const config = { start_time: "09:00", focus_min: 45, break_min: 15, slots: 8 };

describe("Calendar", () => {
  it("renders 8 slot rows with their start times", () => {
    render(<Calendar config={config} blocks={[]} />);
    expect(screen.getByText("09:00")).toBeInTheDocument();
    expect(screen.getByText("16:00")).toBeInTheDocument();
  });

  it("renders a block in its slot with an origin badge", () => {
    render(
      <Calendar
        config={config}
        blocks={[{ id: "b1", subtask_id: "s1", day: "2026-06-17", slot_index: 1, kind: "focus", origin: "agent", title: "Draft copy", created_at: 0 }]}
      />,
    );
    expect(screen.getByText("Draft copy")).toBeInTheDocument();
    expect(screen.getByText(/agent/i)).toBeInTheDocument();
  });
});
