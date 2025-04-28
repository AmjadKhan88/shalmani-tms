import { Icon } from "./Icon.jsx";

export function PageHero({ kicker, title, sub, actions, icon = "gauge" }) {
  return (
    <section className="page-hero">
      <div className="hero-content">
        {kicker ? <div className="hero-kicker">{kicker}</div> : null}
        <h1 className="hero-title">{title}</h1>
        {sub ? <p className="hero-sub">{sub}</p> : null}
      </div>
      {actions ? <div className="hero-actions">{actions}</div> : null}
      <div className="hero-mark" aria-hidden="true">
        <Icon name={icon} />
      </div>
    </section>
  );
}
