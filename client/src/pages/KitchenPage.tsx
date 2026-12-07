import { useEffect, useState } from "react";
import { api, ApiError } from "../app/api";
import { useAppSelector } from "../app/hooks";
import type { Order, OrderStatus } from "../types";

type KitchenOrder = Order & { user: { id: string; name: string } };

const nextStatus = (status: OrderStatus): OrderStatus | null => {
  if (status === "CONFIRMED") return "PREPARING";
  if (status === "PREPARING") return "READY";
  if (status === "READY") return "PICKED_UP";
  return null;
};

function describeError(error: unknown): string {
  return error instanceof ApiError ? error.message : "Nije moguće izvršiti zahtjev.";
}

export default function KitchenPage() {
  const revision = useAppSelector((state) => state.realtime.orderRevision);
  const connected = useAppSelector((state) => state.realtime.connected);
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  async function refresh() {
    setError("");
    setLoading(true);
    try {
      setOrders(await api<KitchenOrder[]>("/kitchen/orders"));
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, [revision]);

  async function advance(orderId: string, status: OrderStatus) {
    setBusyOrderId(orderId);
    setError("");
    try {
      await api<KitchenOrder>(`/kitchen/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await refresh();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusyOrderId(null);
    }
  }

  return (
    <section className="panel">
      <h1>Kuhinjski red</h1>
      <p className="muted">{connected ? "Real-time ažuriranje; status je u PostgreSQL." : "Real-time veza nije dostupna; upotrijebite ručno osvježavanje."}</p>
      {error && <p className="error" role="alert">{error}</p>}
      {loading && <p>Učitavanje kuhinjskih narudžbi…</p>}
      {!loading && orders.length === 0 && <p>Trenutačno nema aktivnih narudžbi.</p>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Korisnik</th><th>Stavke</th><th>Termin</th><th>Status</th><th>Akcija</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => {
              const next = nextStatus(order.status);
              return (
                <tr key={order.id}>
                  <td>{order.user.name}</td>
                  <td>{order.items.map((item) => `${item.mealNameSnapshot} × ${item.quantity}`).join(", ")}</td>
                  <td>{new Date(order.pickupSlot.startAt).toLocaleString()}</td>
                  <td>{order.status}</td>
                  <td>
                    {next && (
                      <button
                        type="button"
                        disabled={busyOrderId !== null}
                        onClick={() => void advance(order.id, next)}
                      >
                        {busyOrderId === order.id ? "Spremanje…" : next}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button className="secondary" type="button" disabled={loading || busyOrderId !== null} onClick={() => void refresh()}>
        Osvježi
      </button>
    </section>
  );
}
