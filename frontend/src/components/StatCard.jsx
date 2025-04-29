import { Icon } from "./Icon.jsx";

export function StatCard({ icon, tone = "blue", trend, trendTone = "up", value, label, footIcon, foot, valueClassName = "" }) {
  return (
    <article className="stat-card">
      <div className="stat-top">
        <span className={`stat-icon tone-${tone}`}>
          <Icon name={icon} />
        </span>
        {trend ? <span className={`trend ${trendTone}`}>{trend}</span> : null}
      </div>
      <div className={`stat-value ${valueClassName}`.trim()}>{value}</div>
      <div className="stat-label">{label}</div>
      <div className="stat-foot">
        {footIcon ? <Icon name={footIcon} /> : null}
        {typeof foot === "string" ? <span>{foot}</span> : foot}
      </div>
    </article>
  );
}
