import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon.jsx";

let openModals = 0;

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = "",
  drawer = false,
  bodyClass = "",
  hideClose = false,
}) {
  useEffect(() => {
    if (!open) return undefined;
    openModals += 1;
    document.body.classList.add("modal-open");
    return () => {
      openModals = Math.max(0, openModals - 1);
      if (openModals === 0) document.body.classList.remove("modal-open");
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose?.();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className={`modal open ${drawer ? "drawer-mode" : ""}`}>
      <div className="modal-backdrop" onClick={() => onClose?.()} />
      <div
        className={`modal-panel ${size} ${drawer ? "is-drawer" : ""}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : "Dialog"}
      >
        <div className="modal-head">
          <div>
            {title ? <div className="modal-title">{title}</div> : null}
            {subtitle ? <div className="modal-sub">{subtitle}</div> : null}
          </div>
          {hideClose ? null : (
            <button className="modal-close" type="button" onClick={() => onClose?.()} aria-label="Close">
              <Icon name="x" />
            </button>
          )}
        </div>
        <div className={`modal-body ${bodyClass}`.trim()}>{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>,
    document.body
  );
}
