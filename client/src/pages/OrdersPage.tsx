import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../app/api";
import { useAppSelector } from "../app/hooks";
import { usePagedList } from "../lib/use-paged-list";
import PageControls from "../components/PageControls";
import { statusLabel, statusBadgeClass } from "../lib/order-status";
import { showToast } from "../lib/toast";
import { formatDateTimeHr } from "../lib/date-format";
import type { Order } from "../types";

export default function OrdersPage() {
  const revision = useAppSelector((state) => state.realtime.orderRevision);

  const userId = useAppSelector((state) => state.auth.user?.id);

  const {
    items: orders,
    meta,
    params,
    loading,
    error: listError,
    reload,
    setField,
  } = usePagedList<Order>("/orders", {
    revision,
    identity: userId,
  });

  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    function updateClock() {
      setNow(Date.now());
    }

    const timer = window.setInterval(updateClock, 1000);

    window.addEventListener("focus", updateClock);
    document.addEventListener("visibilitychange", updateClock);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", updateClock);
      document.removeEventListener("visibilitychange", updateClock);
    };
  }, []);

  const [error, setError] = useState("");
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  async function cancelOrder(id: string) {
    setBusyOrderId(id);
    setError("");

    try {
      await api<Order>(`/orders/${id}/cancel`, {
        method: "POST",
      });

      showToast("Narudžba je otkazana.");

      reload();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Otkazivanje nije uspjelo.",
      );
    } finally {
      setBusyOrderId(null);
    }
  }

  return (
    <main className="page-shell">
      <section className="panel">
        <h1>Moje narudžbe</h1>

        <div className="toolbar list-filters">
          <label>
            Pretraži broj narudžbe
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
              <option value="">Svi statusi</option>
              <option value="CONFIRMED">Potvrđeno</option>
              <option value="PREPARING">U pripremi</option>
              <option value="READY">Spremno</option>
              <option value="PICKED_UP">Preuzeto</option>
              <option value="CANCELLED">Otkazano</option>
              <option value="NO_SHOW">Nije preuzeto</option>
            </select>
          </label>

          <label>
            Sortiranje
            <select
              value={params.get("sort") ?? "newest"}
              onChange={(event) => setField("sort", event.target.value)}
            >
              <option value="newest">Najnovije</option>
              <option value="oldest">Najstarije</option>
            </select>
          </label>
        </div>

        <hr className="section-divider" />

        {loading && <p>Učitavanje narudžbi…</p>}

        {(error || listError) && (
          <p className="error" role="alert">
            {error || listError}
          </p>
        )}

        {!loading && !listError && orders.length === 0 && (
          <p className="empty-state">
            Nema narudžbi za odabrane filtre.{" "}
            <Link to="/menu">Pogledaj jelovnik</Link>
          </p>
        )}

        {orders.map((order) => (
          <article className="meal-card" key={order.id}>
            <h2>Narudžba {order.displayCode}</h2>

            <p>
              <span className={statusBadgeClass(order.status)}>
                {statusLabel(order.status)}
              </span>
              {" · "}
              Preuzimanje: {formatDateTimeHr(order.pickupSlot.startAt)}
            </p>

            <p>Ukupno porcija: {order.totalQuantity}</p>

            {order.status === "CONFIRMED" &&
              new Date(order.pickupSlot.startAt).getTime() > now && (
                <button
                  type="button"
                  disabled={busyOrderId !== null}
                  onClick={() => void cancelOrder(order.id)}
                >
                  {busyOrderId === order.id
                    ? "Otkazivanje…"
                    : "Otkaži narudžbu"}
                </button>
              )}

            <ul>
              {order.items.map((item) => (
                <li key={item.id}>
                  {item.mealNameSnapshot} × {item.quantity}
                </li>
              ))}
            </ul>
          </article>
        ))}

        <PageControls
          meta={meta}
          onPageChange={(page) => setField("page", String(page))}
        />
      </section>
    </main>
  );
}
