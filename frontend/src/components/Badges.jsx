import { statusMeta } from "../lib/format.js";
import { Icon } from "./Icon.jsx";

export function StatusBadge({ status, label }) {
  const meta = statusMeta(status);
  return <span className={`badge ${meta.className}`}>{label || meta.label}</span>;
}

export function MethodBadge({ method }) {
  const value = method || "Cash";
  const icon = value === "Cash" ? "banknote" : value === "Cheque" ? "file-text" : "landmark";
  return (
    <span className="badge badge-method">
      <Icon name={icon} />
      {value}
    </span>
  );
}

export function TypeBadge({ type }) {
  const received = type === "received";
  return (
    <span className={`badge ${received ? "badge-paid" : "badge-overdue"}`}>
      <Icon name={received ? "arrow-down-left" : "arrow-up-right"} />
      {received ? "Received" : "Sent"}
    </span>
  );
}
