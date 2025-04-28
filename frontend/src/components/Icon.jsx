import * as Lucide from "lucide-react";

const cache = new Map();

function pascalCase(name) {
  return String(name || "")
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

export function Icon({ name, size, strokeWidth = 1.8, className = "", ...rest }) {
  const key = pascalCase(name);
  let Component = cache.get(key);
  if (Component === undefined) {
    Component = Lucide[key] || Lucide.CircleHelp;
    cache.set(key, Component);
  }
  return (
    <Component
      aria-hidden="true"
      className={`lucide ${className}`.trim()}
      strokeWidth={strokeWidth}
      size={size}
      {...rest}
    />
  );
}
