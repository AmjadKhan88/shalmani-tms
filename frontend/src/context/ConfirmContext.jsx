import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { Icon } from "../components/Icon.jsx";
import { Modal } from "../components/Modal.jsx";

const ConfirmContext = createContext(null);

export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null);

  const confirm = useCallback((options) => {
    return new Promise((resolve) => {
      setDialog({
        title: "Are you sure?",
        message: "This action cannot be undone.",
        confirmLabel: "Confirm",
        cancelLabel: "Cancel",
        tone: "danger",
        icon: "triangle-alert",
        ...options,
        resolve,
      });
    });
  }, []);

  const close = useCallback(
    (result) => {
      setDialog((current) => {
        current?.resolve(result);
        return null;
      });
    },
    []
  );

  const value = useMemo(() => ({ confirm }), [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <Modal
        open={Boolean(dialog)}
        onClose={() => close(false)}
        title={dialog?.title}
        subtitle={dialog?.subtitle}
        size="sm"
        icon={dialog?.icon}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => close(false)}>
              {dialog?.cancelLabel || "Cancel"}
            </button>
            <button
              className={`btn ${dialog?.tone === "danger" ? "btn-danger" : "btn-primary"}`}
              type="button"
              onClick={() => close(true)}
            >
              <Icon name={dialog?.tone === "danger" ? "trash-2" : "check"} />
              {dialog?.confirmLabel || "Confirm"}
            </button>
          </>
        }
      >
        <div className="confirm-message">
          {dialog?.icon ? (
            <div className={`confirm-icon ${dialog?.tone === "danger" ? "danger" : ""}`}>
              <Icon name={dialog.icon} />
            </div>
          ) : null}
          <div>{dialog?.message}</div>
        </div>
      </Modal>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const context = useContext(ConfirmContext);
  if (!context) throw new Error("useConfirm must be used within ConfirmProvider");
  return context;
}
