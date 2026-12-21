import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../app/api";
import { useAppSelector } from "../app/hooks";
import type { Order, OrderStatus } from "../types";
import { businessDate } from "../lib/business-time";
import { formatDateTimeHr } from "../lib/date-format";
import { statusLabel, statusBadgeClass } from "../lib/order-status";
import { usePagedList } from "../lib/use-paged-list";
import PageControls from "../components/PageControls";

type KitchenOrder = Order & { user: { id: string; name: string } };

const nextStatus = (status: OrderStatus): OrderStatus | null =>
  status === "CONFIRMED"
    ? "PREPARING"
    : status === "PREPARING"
      ? "READY"
      : status === "READY"
        ? "PICKED_UP"
        : null;

function pickupDeadlineMs(endAt: string) {
  return (Math.floor(new Date(endAt).getTime() / 60_000) + 1) * 60_000;
}

const explain = (error: unknown) =>
  error instanceof ApiError ? error.message : "Nije moguće izvršiti zahtjev.";

export default function KitchenPage() {
  const revision = useAppSelector((s) => s.realtime.orderRevision);
  const connected = useAppSelector((s) => s.realtime.connected);
  const userId = useAppSelector((s) => s.auth.user?.id);
  const currentUser = useRef(userId);
  currentUser.current = userId;
  const {
    items: orders,
    meta,
    params,
    loading,
    error,
    reload,
    setField,
  } = usePagedList<KitchenOrder>("/kitchen/orders", {
    revision,
    identity: userId,
  });

  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const [actionError, setActionError] = useState("");

  const [clock, setClock] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 30_000);

    return () => clearInterval(timer);
  }, []);

  async function advance(orderId: string, status: OrderStatus) {
    const actingUser = userId;

    setBusyOrderId(orderId);
    setActionError("");

    try {
      await api<KitchenOrder>(`/kitchen/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });

      if (currentUser.current === actingUser) {
        reload();
      }
    } catch (caught) {
      if (currentUser.current === actingUser) {
        setActionError(explain(caught));
      }
    } finally {
      if (currentUser.current === actingUser) {
        setBusyOrderId(null);
      }
    }
  }

  return (
    <main className="page-shell">
      <section className="panel">
        <h1>Kuhinjski red</h1>
        <p className="muted">
          {connected
            ? "Real-time ažuriranje; status je u PostgreSQL."
            : "Real-time veza nije dostupna; upotrijebite ručno osvježavanje."}
        </p>
        {(error || actionError) && (
          <p className="error" role="alert">
            {error || actionError}
          </p>
        )}
        {loading && <p>Učitavanje kuhinjskih narudžbi…</p>}
        {!loading && orders.length === 0 && (
          <p className="empty-state">
            Trenutačno nema aktivnih narudžbi.
          </p>
        )}

        <div className="toolbar list-filters">
          <label>
            Korisnik ili broj narudžbe
            <input
              type="search"
              value={params.get("search") ?? ""}
              onChange={(event) => setField("search", event.target.value)}
            />
          </label>

          <label>
            Status
            <select
              value={params.get("status") ?? ""}
              onChange={(event) => setField("status", event.target.value)}
            >
              <option value="">Svi aktivni</option>
              <option value="CONFIRMED">Potvrđeno</option>
              <option value="PREPARING">U pripremi</option>
              <option value="READY">Spremno</option>
            </select>
          </label>

          <label>
            Sortiranje
            <select
              value={params.get("sort") ?? "oldest"}
              onChange={(event) => setField("sort", event.target.value)}
            >
              <option value="oldest">Najstarije prvo</option>
              <option value="newest">Najnovije prvo</option>
            </select>
          </label>
        </div>

        <button
          className="kitchen-refresh"
          type="button"
          disabled={loading || busyOrderId !== null}
          onClick={reload}
        >
          Osvježi
        </button>

        <hr className="section-divider" />

        {orders.length > 0 && (
          <div
            className="table-wrap"
            role="region"
            tabIndex={0}
            aria-label="Kuhinjske narudžbe"
          >
            <table>
              <thead>
                <tr>
                  <th>Korisnik</th>
                  <th>Stavke</th>
                  <th>Termin</th>
                  <th>Status</th>
                  <th>Akcija</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const expired =
                    clock >= pickupDeadlineMs(order.pickupSlot.endAt);
                  const next: OrderStatus | null = expired
                    ? "NO_SHOW"
                    : nextStatus(order.status);
                  const now = new Date(clock);
                  const start = new Date(order.pickupSlot.startAt);
                  const end = new Date(order.pickupSlot.endAt);

                  const tooEarly =
                    (next === "PREPARING" &&
                      businessDate(now) !== businessDate(start)) ||
                    (next === "PICKED_UP" && now < start);

                  return (
                    <tr key={order.id}>
                      <td>
                        {order.user.name}

                        <br />

                        <small>Narudžba {order.displayCode}</small>
                      </td>
                      <td>
                        {order.items
                          .map((i) => `${i.mealNameSnapshot} × ${i.quantity}`)
                          .join(", ")}
                      </td>
                      <td>{formatDateTimeHr(order.pickupSlot.startAt)}</td>
                      <td>
                        <span className={statusBadgeClass(order.status)}>
                          {statusLabel(order.status)}
                        </span>
                      </td>
                      <td>
                        {next && (
                          <button
                            type="button"
                            className={
                              next === "NO_SHOW" ? "danger" : undefined
                            }
                            disabled={
                              busyOrderId !== null ||
                              tooEarly ||
                              (next !== "NO_SHOW" &&
                                now.getTime() >=
                                  pickupDeadlineMs(order.pickupSlot.endAt))
                            }
                            onClick={() => void advance(order.id, next)}
                          >
                            {busyOrderId === order.id
                              ? "Spremanje…"
                              : next === "NO_SHOW"
                                ? "ODSTRANI"
                                : statusLabel(next)}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <PageControls
          meta={meta}
          onPageChange={(page) => setField("page", String(page))}
        />
      </section>
    </main>
  );
}
