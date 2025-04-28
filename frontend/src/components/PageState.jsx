import { Icon } from "./Icon.jsx";

export function Spinner({ small = false }) {
  return <span className={`spinner ${small ? "sm" : ""}`.trim()} aria-hidden="true" />;
}

export function PageLoading({ label = "Loading your workspace…" }) {
  return (
    <div className="page-loading" role="status">
      <Spinner />
      <span>{label}</span>
    </div>
  );
}

export function PageError({ message, onRetry }) {
  return (
    <div className="empty-state">
      <span className="empty-ic">
        <Icon name="triangle-alert" />
      </span>
      <h3>We couldn’t load this page</h3>
      <p>{message || "Please check your connection and try again."}</p>
      {onRetry ? (
        <button className="btn btn-primary btn-sm" type="button" onClick={onRetry}>
          <Icon name="refresh-cw" /> Try again
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({ icon = "search-x", title, message, action }) {
  return (
    <div className="empty-state">
      <span className="empty-ic">
        <Icon name={icon} />
      </span>
      <h3>{title || "Nothing here yet"}</h3>
      <p>{message || "Records you add will appear here."}</p>
      {action}
    </div>
  );
}
