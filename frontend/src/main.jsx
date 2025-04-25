import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import Chart from "chart.js/auto";
import App from "./App.jsx";
import "./index.css";

Chart.defaults.font.family =
  '"Plus Jakarta Sans", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
Chart.defaults.font.size = 11;
Chart.defaults.color = "#64748b";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);
