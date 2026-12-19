import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../app/api";
import { useAppSelector } from "../app/hooks";
import { statusLabel, statusBadgeClass } from "../lib/order-status";
import { showToast } from "../lib/toast";
import { formatDateTimeHr } from "../lib/date-format";
import type { Order } from "../types";

export default function OrdersPage() {
  const revision = useAppSelector((state) => state.realtime.orderRevision);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void api<Order[]>("/orders")
      .then((result) => {
        if (mounted) setOrders(result);
      })
      .catch((caught: unknown) => {
        if (mounted)
          setError(
            caught instanceof ApiError
              ? caught.message
              : "Narudžbe nije moguće učitati.",
          );
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [revision]);

  async function cancelOrder(id: string) {
    setBusyOrderId(id);
    setError("");
    try {
      await api<Order>(`/orders/${id}/cancel`, { method: "POST" });
      showToast("Narudžba je otkazana.");
      setOrders(await api<Order[]>("/orders"));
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
        {loading && <p>Učitavanje narudžbi…</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!loading && !error && orders.length === 0 && (
          <p>
            Još nema narudžbi. <Link to="/menu">Pogledaj jelovnik</Link>
          </p>
        )}
        {!error &&
          orders.map((order) => (
            <article className="meal-card" key={order.id}>
              <h2>Narudžba {order.displayCode}</h2>
              <p>
                <span className={statusBadgeClass(order.status)}>
                  {statusLabel(order.status)}
                </span>{" "}
                · Preuzimanje: {formatDateTimeHr(order.pickupSlot.startAt)}
              </p>
              <p>Ukupno porcija: {order.totalQuantity}</p>
              {order.status === "CONFIRMED" &&
                new Date(order.pickupSlot.startAt) > new Date() && (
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
      </section>
    </main>
  );
}
