import { useAppSelector } from "../app/hooks";
import { usePagedList } from "../lib/use-paged-list";
import PageControls from "../components/PageControls";
import { formatDateTimeHr } from "../lib/date-format";
import { statusBadgeClass, statusLabel } from "../lib/order-status";
import type { Order, PickupSlot } from "../types";

type ManagerOrder = Pick<
  Order,
  | "id"
  | "displayCode"
  | "status"
  | "totalQuantity"
  | "createdAt"
  | "items"
> & {
  user: {
    id: string;
    name: string;
    email: string;
  };

  pickupSlot: Pick<
    PickupSlot,
    "startAt"
  >;
};

export default function ManagerOrdersPage() {
  const revision = useAppSelector(
    (state) => state.realtime.orderRevision
  );

  const userId = useAppSelector(
    (state) => state.auth.user?.id
  );

  const {
    items,
    meta,
    params,
    loading,
    error,
    reload,
    setField,
  } = usePagedList<ManagerOrder>("/manager/orders", {
    revision,
    identity: userId,
  });

  return (
    <section className="panel">
      <h1>Sve narudžbe</h1>

      <p className="muted">
        Pregled svih narudžbi, uključujući preuzete,
        otkazane i nepreuzete.
        Datumi filtriraju trenutak kreiranja narudžbe.
      </p>

      <div className="toolbar list-filters manager-orders-filters">
        <label>
          Korisnik ili broj narudžbe

          <input
            type="search"
            value={params.get("search") ?? ""}
            onChange={(event) =>
              setField("search", event.target.value)
            }
          />
        </label>

        <label>
          Status

          <select
            value={params.get("status") ?? ""}
            onChange={(event) =>
              setField("status", event.target.value)
            }
          >
            <option value="">
              Svi statusi
            </option>

            <option value="CONFIRMED">
              Potvrđeno
            </option>

            <option value="PREPARING">
              U pripremi
            </option>

            <option value="READY">
              Spremno
            </option>

            <option value="PICKED_UP">
              Preuzeto
            </option>

            <option value="CANCELLED">
              Otkazano
            </option>

            <option value="NO_SHOW">
              Nije preuzeto
            </option>
          </select>
        </label>

        <label>
          Od datuma

          <input
            type="date"
            value={params.get("from") ?? ""}
            onChange={(event) =>
              setField("from", event.target.value)
            }
          />
        </label>

        <label>
          Do datuma

          <input
            type="date"
            value={params.get("to") ?? ""}
            onChange={(event) =>
              setField("to", event.target.value)
            }
          />
        </label>

        <label>
          Sortiranje

          <select
            value={params.get("sort") ?? "newest"}
            onChange={(event) =>
              setField("sort", event.target.value)
            }
          >
            <option value="newest">
              Najnovije prvo
            </option>

            <option value="oldest">
              Najstarije prvo
            </option>
          </select>
        </label>
      </div>

      <button
        type="button"
        onClick={reload}
        disabled={loading}
      >
        Osvježi
      </button>

      <hr className="section-divider" />

      {loading && (
        <p>Učitavanje narudžbi…</p>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {!loading && !error && items.length === 0 && (
        <p className="empty-state">
          Nema narudžbi za odabrane filtre.
        </p>
      )}

      {!error && items.length > 0 && (
        <div
          className="table-wrap manager-orders-table"
          role="region"
          tabIndex={0}
          aria-label="Sve narudžbe"
        >
          <table>
            <thead>
              <tr>
                <th>Narudžba</th>

                <th>Korisnik</th>

                <th>Kreirano</th>

                <th>Preuzimanje</th>

                <th>Stavke</th>

                <th>Porcije</th>

                <th>Status</th>
              </tr>
            </thead>

            <tbody>
              {items.map((order) => (
                <tr key={order.id}>
                  <td>
                    {order.displayCode}
                  </td>

                  <td>
                    {order.user.name}

                    <br />

                    <small>
                      {order.user.email}
                    </small>
                  </td>

                  <td>
                    {formatDateTimeHr(
                      order.createdAt
                    )}
                  </td>

                  <td>
                    {formatDateTimeHr(
                      order.pickupSlot.startAt
                    )}
                  </td>

                  <td>
                    {order.items
                      .map(
                        (item) =>
                          `${item.mealNameSnapshot} × ${item.quantity}`
                      )
                      .join(", ")}
                  </td>

                  <td>
                    {order.totalQuantity}
                  </td>

                  <td>
                    <span
                      className={statusBadgeClass(
                        order.status
                      )}
                    >
                      {statusLabel(order.status)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!error && (
        <PageControls
          meta={meta}
          onPageChange={(page) =>
            setField("page", String(page))
          }
        />
      )}
    </section>
  );
}