import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

// Placeholder root — replaced by the Day view in Task D5.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <div className="p-6 text-sm text-zinc-500">TaskLoop — scaffolding</div>
  </StrictMode>,
);
