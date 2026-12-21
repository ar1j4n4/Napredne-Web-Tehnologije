import { useEffect, useState } from "react";
import { api, ApiError } from "../app/api";
import { useAppSelector } from "../app/hooks";
import { statusLabel, statusBadgeClass } from "../lib/order-status";
import { formatDateHr, parseDateHr, formatDateTimeHr } from "../lib/date-format";
import CalendarPicker from "../components/CalendarPicker";
import type { OrderStatus, PickupSlot } from "../types";

type Summary = {
  count: number;
  portions: number;
};

type SlotSummary = Pick<
  PickupSlot,
  "id" | "startAt" | "endAt" | "capacity" | "reservedOrders" | "open"
> & {
  free: number;
};

type ManagerDashboard = {
  role: "MANAGER";
  scope: "ALL";

  capacity: {
    total: number;
    reserved: number;
    free: number;
  };

  slots: SlotSummary[];

  orders: Record<OrderStatus, Summary>;

  waste: {
    pickedUpPortions: number;
    noShowPortions: number;
    noShowPercent: number;
    pickedUpPercent: number;
  };
};

type KitchenDashboard = {
  role: "KITCHEN";
  scope: "OPERATIONS";

  operational: {
    confirmed: Summary;
    preparing: Summary;
    ready: Summary;
    activePortions: number;
    slots: SlotSummary[];
  };
};

type Dashboard = ManagerDashboard | KitchenDashboard;

const labels: {
  status: OrderStatus;
  title: string;
}[] = [
  { status: "CONFIRMED", title: "Potvrđeno" },
  { status: "PREPARING", title: "U pripremi" },
  { status: "READY", title: "Spremno" },
  { status: "PICKED_UP", title: "Preuzeto" },
  { status: "NO_SHOW", title: "Nije preuzeto" },
  { status: "CANCELLED", title: "Otkazano" },
];

export default function DashboardPage() {
  const userId = useAppSelector((state) => state.auth.user?.id);

  const revision = useAppSelector((state) => state.realtime.orderRevision);

    const [response, setResponse] = useState<{
    userId?: string;
    value: Dashboard;
  } | null>(null);

  const data =
    response && response.userId === userId
      ? response.value
      : null;

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);

  const [mode, setMode] = useState<"all" | "day" | "range">("all");

  const [fromText, setFromText] = useState("");
  const [toText, setToText] = useState("");

  const [applied, setApplied] = useState<{
    from: string;
    to: string;
  } | null>(null);

  const [filterError, setFilterError] = useState("");

  function applyFilter(event: React.FormEvent) {
    event.preventDefault();

    if (mode === "all") {
      setApplied(null);
      setFilterError("");
      setRefresh((x) => x + 1);
      return;
    }

    const from = parseDateHr(fromText);
    const to = mode === "day" ? from : parseDateHr(toText);

    if (!from || !to || from > to) {
      setFilterError("Unesite ispravan datum ili raspon datuma.");
      return;
    }

    setFilterError("");
    setApplied({ from, to });
  }

  useEffect(() => {
    const controller = new AbortController();

    setLoading(true);
    setError("");

    void api<Dashboard>(
      applied
        ? `/dashboard?from=${applied.from}&to=${applied.to}`
        : "/dashboard",
      { signal: controller.signal },
    )
      .then((result) => {
        if (!controller.signal.aborted) {
          setResponse({
            userId,
            value: result,
          });
        }
      })
      .catch((caught) => {
        if (!controller.signal.aborted) {
          setError(
            caught instanceof ApiError
              ? caught.message
              : "Nije moguće učitati pregled.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [userId, revision, refresh, applied]);

  return (
    <main className="page-shell">
      <section className="panel">
        <h1>Kapacitet i nepreuzeti obroci</h1>

        {applied && (
          <p>
            Razdoblje: {formatDateHr(applied.from)} – {formatDateHr(applied.to)}
          </p>
        )}

        <form onSubmit={applyFilter} className="toolbar dashboard-filters">
          <label>
            Razdoblje
            <select
              value={mode}
              onChange={(event) =>
                setMode(event.target.value as "all" | "day" | "range")
              }
            >
              <option value="all">Ukupno</option>
              <option value="day">Određeni datum</option>
              <option value="range">Od datuma do datuma</option>
            </select>
          </label>

          {mode !== "all" && (
            <div className="calendar-field">
              <label>
                {mode === "day" ? "Datum" : "Od"}

                <input
                  type="text"
                  placeholder="DD.MM.GGGG."
                  value={fromText}
                  onChange={(event) => setFromText(event.target.value)}
                />
              </label>

              <CalendarPicker
                type="date"
                value={parseDateHr(fromText) ?? ""}
                label="Odaberi početni datum"
                onChange={(selected) => setFromText(formatDateHr(selected))}
              />
            </div>
          )}

          {mode === "range" && (
            <div className="calendar-field">
              <label>
                Do
                <input
                  type="text"
                  placeholder="DD.MM.GGGG."
                  value={toText}
                  onChange={(event) => setToText(event.target.value)}
                />
              </label>

              <CalendarPicker
                type="date"
                value={parseDateHr(toText) ?? ""}
                label="Odaberi završni datum"
                onChange={(selected) => setToText(formatDateHr(selected))}
              />
            </div>
          )}

          <button type="submit">Primijeni</button>

          {filterError && (
            <p className="error" role="alert">
              {filterError}
            </p>
          )}
        </form>

        <p>
          {data?.scope === "OPERATIONS"
            ? "Operativni pregled aktivnih narudžbi i termina za kuhinju."
            : "Managerski pregled kapaciteta, narudžbi i nepreuzetih porcija."}
        </p>

        <button
          className="dashboard-refresh"
          type="button"
          onClick={() => setRefresh((x) => x + 1)}
        >
          Osvježi pregled
        </button>

        <hr className="section-divider" />

        {loading && <p>Učitavanje…</p>}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {data?.scope === "OPERATIONS" && (
          <>
            <div className="card-grid">
              <article className="meal-card">
                <h2>Potvrđene narudžbe</h2>

                <p>
                  <strong>{data.operational.confirmed.count}</strong>
                  {" narudžbi"}
                </p>

                <p>{data.operational.confirmed.portions} porcija</p>
              </article>

              <article className="meal-card">
                <h2>U pripremi</h2>

                <p>
                  <strong>{data.operational.preparing.count}</strong>
                  {" narudžbi"}
                </p>

                <p>{data.operational.preparing.portions} porcija</p>
              </article>

              <article className="meal-card">
                <h2>Spremno za preuzimanje</h2>

                <p>
                  <strong>{data.operational.ready.count}</strong>
                  {" narudžbi"}
                </p>

                <p>{data.operational.ready.portions} porcija</p>
              </article>
            </div>

            <section className="panel">
              <h2>Sljedeći aktivni termini</h2>

              {data.operational.slots.length === 0 ? (
                <p>Nema aktivnih termina u odabranom razdoblju.</p>
              ) : (
                <div
                  className="table-wrap"
                  role="region"
                  tabIndex={0}
                  aria-label="Aktivni termini"
                >
                  <table>
                    <thead>
                      <tr>
                        <th>Termin</th>
                        <th>Rezervacije</th>
                        <th>Kapacitet</th>
                      </tr>
                    </thead>

                    <tbody>
                      {data.operational.slots.map((slot) => (
                        <tr key={slot.id}>
                          <td>{formatDateTimeHr(slot.startAt)}</td>

                          <td>{slot.reservedOrders}</td>

                          <td>{slot.capacity}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

        {data?.scope === "ALL" && (
          <>
            <div className="card-grid">
              <article className="meal-card capacity-card">
                <h2>
                  {applied
                    ? "Kapacitet termina u odabranom razdoblju"
                    : "Kapacitet budućih otvorenih termina"}
                </h2>

                <div className="capacity-stats">
                  <p>
                    Ukupno mjesta:
                    <strong> {data.capacity.total}</strong>
                  </p>

                  <p>
                    Rezervirano:
                    <strong> {data.capacity.reserved}</strong>
                  </p>

                  <p>
                    Slobodno:
                    <strong> {data.capacity.free}</strong>
                  </p>
                </div>
              </article>

              <article className="meal-card">
                <h2>Preuzete porcije</h2>

                <p>
                  <strong>{data.waste.pickedUpPortions}</strong>
                  {" · "}
                  {data.waste.pickedUpPercent}%{" dovršenih preuzimanja"}
                </p>

                <progress value={data.waste.pickedUpPercent} max={100} />
              </article>

              <article className="meal-card">
                <h2>Nepreuzete porcije</h2>

                <p>
                  <strong>{data.waste.noShowPortions}</strong>
                </p>
              </article>
            </div>

            <section className="panel">
              <h2>Pregled narudžbi (ukupno)</h2>

              <div
                className="table-wrap"
                role="region"
                tabIndex={0}
                aria-label="Pregled statusa narudžbi"
              >
                <table>
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th>Narudžbe</th>
                      <th>Porcije</th>
                    </tr>
                  </thead>

                  <tbody>
                    {labels.map(({ status, title }) => (
                      <tr key={status}>
                        <td>
                          <span className={statusBadgeClass(status)}>
                            {statusLabel(status)}
                          </span>
                        </td>

                        <td>{data.orders[status].count}</td>

                        <td>{data.orders[status].portions}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="panel">
              <h2>
                {applied ? "Termini u odabranom razdoblju" : "Budući termini"}
              </h2>

              {data.slots.length === 0 ? (
                <p>Nema budućih termina.</p>
              ) : (
                <div
                  className="table-wrap"
                  role="region"
                  tabIndex={0}
                  aria-label="Pregled termina"
                >
                  <table>
                    <thead>
                      <tr>
                        <th>Termin</th>
                        <th>Otvoren</th>
                        <th>Rezervacije</th>
                        <th>Slobodno</th>
                      </tr>
                    </thead>

                    <tbody>
                      {data.slots.map((slot) => (
                        <tr key={slot.id}>
                          <td>{formatDateTimeHr(slot.startAt)}</td>

                          <td>{slot.open ? "Da" : "Ne"}</td>

                          <td>
                            {slot.reservedOrders}/{slot.capacity}
                            <br />
                            <progress
                              value={slot.reservedOrders}
                              max={slot.capacity}
                            />
                          </td>

                          <td>{slot.free}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </section>
    </main>
  );
}
