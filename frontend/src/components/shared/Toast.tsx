import { useState, useEffect, useCallback, useRef } from "react";
import { CheckCircle, AlertTriangle, Info } from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ToastData {
  id: string;
  type: "success" | "error" | "info";
  message: string;
  action?: { label: string; onClick: () => void };
  duration?: number; // ms, 0 = no auto-dismiss
}

// ─── Global event bus ─────────────────────────────────────────────────────────

type ToastListener = (toast: ToastData) => void;
const listeners = new Set<ToastListener>();

/** Show a toast from anywhere — no context/provider required. */
export function showToast(
  type: ToastData["type"],
  message: string,
  opts?: { action?: ToastData["action"]; duration?: number },
) {
  const toast: ToastData = {
    id: `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    message,
    action: opts?.action,
    duration: opts?.duration,
  };
  listeners.forEach((fn) => fn(toast));
}

// ─── Individual toast ─────────────────────────────────────────────────────────

function ToastItem({
  toast,
  onDismiss,
}: {
  toast: ToastData;
  onDismiss: (id: string) => void;
}) {
  const [exiting, setExiting] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismiss = useCallback(() => {
    setExiting(true);
    setTimeout(() => onDismiss(toast.id), 200);
  }, [toast.id, onDismiss]);

  useEffect(() => {
    const dur = toast.duration ?? 5000;
    if (dur > 0) {
      timerRef.current = setTimeout(dismiss, dur);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [toast.duration, dismiss]);

  const typeClass =
    toast.type === "success"
      ? "toast-success"
      : toast.type === "error"
        ? "toast-error"
        : "toast-info";

  const icon = toast.type === "success" ? <CheckCircle size={16} /> : toast.type === "error" ? <AlertTriangle size={16} /> : <Info size={16} />;

  return (
    <div
      className={`toast ${typeClass}${exiting ? " toast-exit" : ""}`}
      role="alert"
      aria-live="assertive"
    >
      <span className="toast-icon">{icon}</span>
      <span className="toast-msg">{toast.message}</span>
      {toast.action && (
        <button
          className="toast-action"
          onClick={() => {
            toast.action!.onClick();
            dismiss();
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button
        className="toast-close"
        onClick={dismiss}
        aria-label="Dismiss notification"
      >
        ×
      </button>
    </div>
  );
}

// ─── Toast container ──────────────────────────────────────────────────────────

export default function ToastContainer() {
  const [toasts, setToasts] = useState<ToastData[]>([]);

  useEffect(() => {
    const handler: ToastListener = (toast) => {
      setToasts((prev) => [...prev.slice(-4), toast]); // max 5
    };
    listeners.add(handler);
    return () => { listeners.delete(handler); };
  }, []);

  const handleDismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div className="toast-container" aria-label="Notifications">
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} onDismiss={handleDismiss} />
      ))}
    </div>
  );
}
