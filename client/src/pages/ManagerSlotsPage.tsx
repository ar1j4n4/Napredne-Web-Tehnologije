import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "../app/api";
import { businessDate, nextBusinessDate, zagrebLocalInput, zagrebLocalToInstant } from "../lib/business-time";
import type { PickupSlot } from "../types";
import { formatLocalHr, parseLocalHr, formatSlotRangeHr } from "../lib/date-format";
import { showToast } from "../lib/toast";
import CalendarPicker from "../components/CalendarPicker";
import { useAppSelector } from "../app/hooks";
import { usePagedList } from "../lib/use-paged-list";
import PageControls from "../components/PageControls";

type SlotForm = {
  startAt: string;
  endAt: string;
  capacity: number;
  maxOrderSize: number;
  open: boolean;
};

const initial = (): SlotForm => {
  const now = new Date();
  // Default tomorrow at Zagreb business hours, independent of browser timezone.
  const day = nextBusinessDate(businessDate(now));
  return {
    startAt: `${day}T11:00`,
    endAt: `${day}T11:30`,
    capacity: 8,
    maxOrderSize: 5,
    open: true,
  };
};

function explain(error: unknown) {
  return error instanceof ApiError
    ? `${error.message} (${error.status})`
    : error instanceof Error
      ? error.message
      : "Greška";
}

function fromSlot(slot: PickupSlot): SlotForm {
  return {
    startAt: zagrebLocalInput(new Date(slot.startAt)),
    endAt: zagrebLocalInput(new Date(slot.endAt)),
    capacity: slot.capacity,
    maxOrderSize: slot.maxOrderSize,
    open: slot.open,
  };
}

export default function ManagerSlotsPage() {
  const revision = useAppSelector((state) => state.realtime.orderRevision);

  const {
    items,
    meta,
    params,
    loading: listLoading,
    error: listError,
    reload,
    setField,
  } = usePagedList<PickupSlot>("/manager/slots", {
    revision,
  });

  const [form, setForm] = useState<SlotForm>(initial);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState(Date.now());
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const slotsListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    function handleOutsideClick(event: PointerEvent) {
      if (
        slotsListRef.current &&
        !slotsListRef.current.contains(event.target as Node)
      ) {
        setSelectedSlotId(null);
      }
    }

    document.addEventListener("pointerdown", handleOutsideClick);

    return () => {
      document.removeEventListener("pointerdown", handleOutsideClick);
    };
  }, []);

  const editing = items.find((item) => item.id === editingId);
  const hasOrders = !!editing && editing.reservedOrders > 0;

  function change<K extends keyof SlotForm>(key: K, value: SlotForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function load() {
    reload();
  }

  useEffect(() => {
    void load().catch((e) => setError(explain(e)));
  }, []);

  async function run(operation: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setStatus("");

    try {
      await operation();
      await load();

      setSelectedSlotId(null);

      setStatus("Promjena termina je spremljena.");
      showToast("Promjena termina je spremljena.");
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }

  function payload(value: SlotForm) {
    return {
      ...value,
      startAt: zagrebLocalToInstant(value.startAt).toISOString(),
      endAt: zagrebLocalToInstant(value.endAt).toISOString(),
    };
  }

  function save(event: FormEvent) {
    event.preventDefault();
    // Conversion deliberately rejects skipped/repeated DST wall times.
    let body: ReturnType<typeof payload>;
    try {
      body = payload(form);
      if (Date.parse(body.endAt) <= Date.parse(body.startAt))
        throw new Error("Kraj mora biti nakon početka.");
    } catch {
      setError(
        "Neispravno ili dvosmisleno zagrebačko vrijeme (DST). Provjerite početak i kraj.",
      );
      return;
    }

    void run(async () => {
      await api(editingId ? `/manager/slots/${editingId}` : "/manager/slots", {
        method: editingId ? "PUT" : "POST",
        body: JSON.stringify(body),
      });
      setEditingId(null);
      setForm(initial());
    });
  }

  function toggle(slot: PickupSlot) {
    void run(() =>
      api(`/manager/slots/${slot.id}`, {
        method: "PUT",
        body: JSON.stringify({
          startAt: slot.startAt,
          endAt: slot.endAt,
          capacity: slot.capacity,
          maxOrderSize: slot.maxOrderSize,
          open: !slot.open,
        }),
      }),
    );
  }

  function remove(slot: PickupSlot) {
    if (
      !window.confirm(
        "Ukloniti termin iz ponude? Povijest narudžbi ostat će sačuvana.",
      )
    )
      return;
    void run(async () => {
      await api(`/manager/slots/${slot.id}`, { method: "DELETE" });
      if (editingId === slot.id) {
        setEditingId(null);
        setForm(initial());
      }
    });
  }
  return (
    <section className="panel">
      <h1>Pickup termini</h1>
      <p>
        Termin s poviješću narudžbi ne smije promijeniti vrijeme ili maksimalnu
        veličinu; backend provjerava i otkazane narudžbe.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {status && <p role="status">{status}</p>}
      <form onSubmit={save}>
        <h2>{editingId ? "Uredi termin" : "Dodaj termin"}</h2>
        <div className="split">
          <div className="calendar-field">
            <label>
              Početak
              <input
                type="text"
                required
                placeholder="DD.MM.GGGG. HH:MM"
                value={formatLocalHr(form.startAt)}
                disabled={busy || hasOrders}
                onChange={(event) =>
                  change(
                    "startAt",
                    parseLocalHr(event.target.value) ?? event.target.value,
                  )
                }
              />
            </label>

            <CalendarPicker
              type="datetime-local"
              value={form.startAt}
              label="Odaberi početak termina"
              disabled={busy || hasOrders}
              onChange={(selected) => change("startAt", selected)}
            />
          </div>

          <div className="calendar-field">
            <label>
              Kraj
              <input
                type="text"
                required
                placeholder="DD.MM.GGGG. HH:MM"
                value={formatLocalHr(form.endAt)}
                disabled={busy || hasOrders}
                onChange={(event) =>
                  change(
                    "endAt",
                    parseLocalHr(event.target.value) ?? event.target.value,
                  )
                }
              />
            </label>

            <CalendarPicker
              type="datetime-local"
              value={form.endAt}
              label="Odaberi kraj termina"
              disabled={busy || hasOrders}
              onChange={(selected) => change("endAt", selected)}
            />
          </div>
        </div>
        <div className="split">
          <label>
            Kapacitet
            <input
              type="number"
              min="1"
              max="500"
              step="1"
              required
              value={form.capacity}
              disabled={busy}
              onChange={(e) => change("capacity", Number(e.target.value))}
            />
          </label>
          <label>
            Max porcija po narudžbi
            <input
              type="number"
              min="1"
              max="50"
              step="1"
              required
              value={form.maxOrderSize}
              disabled={busy || hasOrders}
              onChange={(e) => change("maxOrderSize", Number(e.target.value))}
            />
          </label>
        </div>
        <div className="actions slot-form-actions">
          <label className="check-field">
            Otvoren{" "}
            <input
              type="checkbox"
              checked={form.open}
              disabled={busy}
              onChange={(e) => change("open", e.target.checked)}
            />
          </label>

          <button type="submit" disabled={busy}>
            {editingId ? "Spremi termin" : "Dodaj termin"}
          </button>
          {editingId && (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => {
                setEditingId(null);
                setForm(initial());
              }}
            >
              Odustani
            </button>
          )}
        </div>
      </form>

      <hr className="section-divider" />

      <div className="toolbar list-filters">
        <label>
          Pretraži datum (YYYY-MM-DD)
          <input
            type="search"
            placeholder="YYYY-MM-DD"
            value={params.get("search") ?? ""}
            onChange={(event) => setField("search", event.target.value)}
          />
        </label>

        <label>
          Status termina
          <select
            value={params.get("open") ?? ""}
            onChange={(event) => setField("open", event.target.value)}
          >
            <option value="">Svi</option>
            <option value="true">Otvoreni</option>
            <option value="false">Zatvoreni</option>
          </select>
        </label>

        <label>
          Sortiranje
          <select
            value={params.get("sort") ?? "newest"}
            onChange={(event) => setField("sort", event.target.value)}
          >
            <option value="newest">Najnoviji prvo</option>
            <option value="oldest">Najstariji prvo</option>
          </select>
        </label>
      </div>

      {listLoading && <p>Učitavanje termina…</p>}

      {listError && (
        <p className="error" role="alert">
          {listError}
        </p>
      )}

      {!listLoading && !listError && items.length === 0 && (
        <p className="empty-state">Nema termina za odabrane filtre.</p>
      )}

      <div
        ref={slotsListRef}
        className="table-wrap"
        role="region"
        tabIndex={0}
        aria-label="Popis termina"
      >
        <table>
          <thead>
            <tr>
              <th>Termin</th>
              <th>Rezervacije</th>
              <th>Status</th>
              <th>Akcije</th>
            </tr>
          </thead>
          <tbody>
            {items.map((slot) => {
              const finished =
                (Math.floor(new Date(slot.endAt).getTime() / 60_000) + 1) *
                  60_000 <=
                clock;

              const selected = selectedSlotId === slot.id;

              function selectSlot() {
                setSelectedSlotId(selected ? null : slot.id);
              }

              return (
                <tr
                  key={slot.id}
                  className={
                    "slot-select-row" +
                    (selected ? " slot-select-row--selected" : "")
                  }
                  onClick={selectSlot}
                >
                  <td>
                    <button
                      type="button"
                      className="catalog-name slot-name"
                      aria-pressed={selected}
                      onClick={(event) => {
                        event.stopPropagation();
                        selectSlot();
                      }}
                    >
                      {formatSlotRangeHr(slot.startAt, slot.endAt)}
                    </button>
                  </td>

                  <td>
                    {slot.reservedOrders}/{slot.capacity}
                  </td>

                  <td>{slot.open ? "otvoren" : "zatvoren"}</td>

                  <td>
                    {selected && (
                      <div className="toolbar slot-actions">
                        <button
                          type="button"
                          disabled={busy || finished}
                          onClick={(event) => {
                            event.stopPropagation();

                            setEditingId(slot.id);
                            setForm(fromSlot(slot));
                          }}
                        >
                          Uredi
                        </button>

                        <button
                          type="button"
                          className={
                            slot.open ? "slot-action-close" : "slot-action-open"
                          }
                          disabled={busy || finished}
                          onClick={(event) => {
                            event.stopPropagation();
                            toggle(slot);
                          }}
                        >
                          {slot.open ? "Zatvori" : "Otvori"}
                        </button>

                        <button
                          type="button"
                          className="danger"
                          disabled={busy || slot.hasActiveOrders === true}
                          onClick={(event) => {
                            event.stopPropagation();
                            remove(slot);
                          }}
                        >
                          Obriši
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <PageControls
        meta={meta}
        onPageChange={(page) => setField("page", String(page))}
      />
    </section>
  );
}
