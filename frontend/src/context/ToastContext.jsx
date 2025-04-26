import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { Icon } from "../components/Icon.jsx";

const ToastContext = createContext(null);

const ICONS = {
  success: "circle-check-big",
  error: "circle-alert",
  info: "info",
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const counter = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((list) => list.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (message, type = "success", detail = "") => {
      counter.current += 1;
      const id = counter.current;
      setToasts((list) => [...list.slice(-2), { id, message, type, detail }]);
      window.setTimeout(() => dismiss(id), 4600);
    },
    [dismiss]
  );

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" aria-live="polite" aria-atomic="false">
        {toasts.map((item) => (
          <div className={`toast ${item.type}`} key={item.id} role="status">
            <span className="toast-ic">
              <Icon name={ICONS[item.type] || "info"} />
            </span>
            <div className="toast-body">
              <p>{item.message}</p>
              {item.detail ? <span>{item.detail}</span> : null}
            </div>
            <button
              className="toast-close"
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(item.id)}
            >
              <Icon name="x" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within ToastProvider");
  return context;
}
