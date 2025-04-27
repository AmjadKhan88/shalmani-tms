import { avatarTone } from "../lib/format.js";
import { initials } from "../lib/format.js";

export function Avatar({ name, size = "", className = "" }) {
  return (
    <span className={`avatar ${avatarTone(name)} ${size} ${className}`.trim()} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
