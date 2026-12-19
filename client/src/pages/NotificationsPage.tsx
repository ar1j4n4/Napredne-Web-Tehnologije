import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../app/api";
import { useAppSelector } from "../app/hooks";
import { LatestRequest } from "../lib/latest-request";
import { notificationLabel, localizeStatusText } from "../lib/order-status";
import { formatDateTimeHr } from "../lib/date-format";
import type { Notification } from "../types";

type Response = {
  items: Notification[];
  unread: number;
  meta: { page: number; limit: number; total: number; pages: number };
};

function explain(e: unknown) {
  return e instanceof ApiError ? e.message : "Obavijesti nisu dostupne.";
}

export default function NotificationsPage() {
  const revision = useAppSelector((s) => s.realtime.notificationRevision);
  const userId = useAppSelector((s) => s.auth.user?.id);
  const guard = useRef(new LatestRequest());
  const controller = useRef<AbortController | null>(null);
  const currentUser = useRef(userId);
  currentUser.current = userId;
  const [data, setData] = useState<Response | null>(null);
  const [page, setPage] = useState(1);
  const pageRef = useRef(page);
  pageRef.current = page;
  const [error, setError] = useState("");
  const invalidate = useCallback(() => {
    guard.current.invalidate();
    controller.current?.abort();
  }, []);
  const load = useCallback(async () => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const isLatest = guard.current.begin();
    const requestUser = userId;
    try {
      const result = await api<Response>(
        `/notifications?page=${pageRef.current}&limit=10`,
        { signal: abort.signal },
      );
      if (
        isLatest() &&
        currentUser.current === requestUser &&
        !abort.signal.aborted
      ) {
        setData(result);
        setError("");
      }
    } catch (e) {
      if (
        isLatest() &&
        currentUser.current === requestUser &&
        !abort.signal.aborted
      )
        setError(explain(e));
    }
  }, [page, userId]);
  useEffect(() => {
    setData(null);
    void load();
    return () => invalidate();
  }, [load, revision, userId, invalidate]);

  async function mark(path: string, method: "PATCH" | "POST") {
    const actingUser = userId;
    invalidate(); // Old GET cannot overwrite the result of the mutation.
    try {
      await api(path, { method });
      if (currentUser.current === actingUser) await load();
    } catch (e) {
      if (currentUser.current === actingUser) setError(explain(e));
    }
  }
  return (
    <section className="panel">
      <h1>Obavijesti</h1>
      <p>Nepročitano: {data?.unread ?? "…"}</p>
      <button
        onClick={() => void mark("/notifications/read-all", "POST")}
        disabled={!data?.unread}
      >
        Označi sve pročitanima
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {data?.items.map((n) => (
        <article className="meal-card" key={n.id}>
          <strong>
            {notificationLabel(n.type)}
            {!n.readAt ? " • Novo" : ""}
          </strong>

          <p>{localizeStatusText(n.message)}</p>
          <small>{formatDateTimeHr(n.createdAt)}</small>
          {!n.readAt && (
            <button
              onClick={() => void mark(`/notifications/${n.id}/read`, "PATCH")}
            >
              Pročitano
            </button>
          )}
        </article>
      ))}
      {data?.items.length === 0 && <p>Nema obavijesti.</p>}
      <div className="toolbar">
        <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
          Prethodna
        </button>
        <span>
          {page} / {Math.max(1, data?.meta.pages ?? 1)}
        </span>
        <button
          disabled={page >= (data?.meta.pages ?? 1)}
          onClick={() => setPage((p) => p + 1)}
        >
          Sljedeća
        </button>
      </div>
    </section>
  );
}
