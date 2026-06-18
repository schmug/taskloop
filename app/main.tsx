import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Day } from "./routes/Day";
import "./index.css"; // Tailwind entry

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Day />
  </StrictMode>,
);
