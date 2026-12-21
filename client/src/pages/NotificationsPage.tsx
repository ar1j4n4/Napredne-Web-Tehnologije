import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../app/api";
import { useAppSelector } from "../app/hooks";
import { LatestRequest } from "../lib/latest-request";
import { notificationLabel, localizeStatusText, notificationBadgeClass } from "../lib/order-status";
import { formatDateTimeHr } from "../lib/date-format";
import PageControls from "../components/PageControls";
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

  const [response, setResponse] = useState<{
    userId?: string;
    value: Response;
  } | null>(null);

  const data = response && response.userId === userId ? response.value : null;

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
        setResponse({
          userId: requestUser,
          value: result,
        });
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
    <main className="page-shell">
      <section className="panel notifications-panel">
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

        <hr className="section-divider" />

        {data?.items.map((n) => (
          <article className="meal-card" key={n.id}>
            <div className="notification-heading">
              <span className={notificationBadgeClass(n.type)}>
                {notificationLabel(n.type)}
              </span>

              {!n.readAt && <span className="notification-new">Novo</span>}
            </div>

            <p>{localizeStatusText(n.message)}</p>

            <div className="notification-meta">
              <time dateTime={n.createdAt}>
                {formatDateTimeHr(n.createdAt)}
              </time>

              {!n.readAt && (
                <button
                  type="button"
                  onClick={() =>
                    void mark(`/notifications/${n.id}/read`, "PATCH")
                  }
                >
                  Pročitano
                </button>
              )}
            </div>
          </article>
        ))}
        {data?.items.length === 0 && (
          <p className="empty-state">Nema obavijesti.</p>
        )}
        {data && (
          <PageControls
            meta={{ ...data.meta, page }}
            onPageChange={setPage}
          />
        )}
      </section>
    </main>
  );
}
