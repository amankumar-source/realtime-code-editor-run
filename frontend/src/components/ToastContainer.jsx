import { CloseIcon } from "./Icons";

const ToastContainer = ({ toasts, onDismiss }) => {
  if (!toasts.length) return null;

  return (
    <div className="toast-container" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`toast-item toast-${toast.type || "info"}`}
          role="status"
        >
          <span className="toast-dot" aria-hidden="true" />
          <span className="toast-message">{toast.message}</span>
          <button
            type="button"
            className="toast-close"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
          >
            <CloseIcon size={12} />
          </button>
        </div>
      ))}
    </div>
  );
};

export default ToastContainer;
