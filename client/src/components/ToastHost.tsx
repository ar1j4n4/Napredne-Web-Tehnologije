import { useEffect, useRef, useState } from "react";
import type { ToastKind } from "../lib/toast";

type Toast = {
  id: number;
  message: string;
  kind: ToastKind;
};

export default function ToastHost() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counter = useRef(0);

  useEffect(() => {
    const seen = new Map<string, number>();
    const timers: number[] = [];

    function receive(event: Event) {
      const detail = (
        event as CustomEvent<{
          message: string;
          kind: ToastKind;
        }>
      ).detail;

      const now = Date.now();

      if (
        now - (seen.get(detail.message) ?? 0) < 4000
      ) return;

      seen.set(detail.message, now);

      const id = ++counter.current;

      setToasts(current => [
        ...current.slice(-3),
        { id, ...detail },
      ]);

      timers.push(
        window.setTimeout(() => {
          setToasts(current =>
            current.filter(item => item.id !== id)
          );
        }, 4500)
      );
    }

    window.addEventListener("mealsync:toast", receive);

    return () => {
      window.removeEventListener("mealsync:toast", receive);
      timers.forEach(clearTimeout);
    };
  }, []);

  return (
    <div className="toast-container" aria-live="polite">
      {toasts.map(toast => (
        <div
          key={toast.id}
          className={`toast toast--${toast.kind}`}
          role={toast.kind === "error" ? "alert" : "status"}
        >
          {toast.message}
        </div>
      ))}
    </div>
  );
}