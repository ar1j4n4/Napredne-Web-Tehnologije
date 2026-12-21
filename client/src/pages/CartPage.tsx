import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, API_URL, ApiError } from "../app/api";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { clear, remove, setQuantity } from "../features/cartSlice";
import { cartDate, compatibleSlots } from "../lib/cart-rules";
import { formatDateHr, formatDateTimeHr } from "../lib/date-format";
import type { Order, PickupSlot } from "../types";
import { showToast } from "../lib/toast";

export default function CartPage() {
  const items = useAppSelector((state) => state.cart.items);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [slots, setSlots] = useState<PickupSlot[]>([]);
  const [slotId, setSlotId] = useState("");
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [refreshSlots, setRefreshSlots] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const userId = useAppSelector((state) => state.auth.user?.id);
  const pending = useRef<{ fingerprint: string; key: string } | null>(null);
  const date = cartDate(items);
  const matching = compatibleSlots(slots, items);
  const selectedSlot =
    matching.find((slot) => slot.id === slotId) ?? matching[0];
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const tooLarge = !!selectedSlot && totalQuantity > selectedSlot.maxOrderSize;

  useEffect(() => {
    const controller = new AbortController();
    setLoadingSlots(true);
    setError("");
    void api<PickupSlot[]>("/pickup-slots", { signal: controller.signal })
      .then((result) => setSlots(result))
      .catch((caught) => {
        if (!controller.signal.aborted)
          setError(
            caught instanceof ApiError
              ? caught.message
              : "Termini nisu dostupni.",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingSlots(false);
      });
    return () => controller.abort();
  }, [userId, refreshSlots]);

  useEffect(() => {
    setSlotId((previous) =>
      matching.some((slot) => slot.id === previous)
        ? previous
        : (matching[0]?.id ?? ""),
    );
  }, [date, slots]);

  function orderFingerprint() {
    return JSON.stringify({
      userId,
      pickupSlotId: selectedSlot?.id,
      items: items
        .map((i) => [i.mealId, i.quantity])
        .sort(([a], [b]) => String(a).localeCompare(String(b))),
    });
  }

  async function submit() {
    if (!date || !items.length || !selectedSlot || tooLarge || busy) return;
    setBusy(true);
    setError("");
    const fingerprint = orderFingerprint();
    if (pending.current?.fingerprint !== fingerprint) {
      let saved: { fingerprint: string; key: string } | null = null;
      try {
        const raw = sessionStorage.getItem("mealsync.pending-order");
        saved = raw ? JSON.parse(raw) : null;
      } catch {
        saved = null;
      }
      pending.current =
        saved?.fingerprint === fingerprint
          ? saved
          : { fingerprint, key: crypto.randomUUID() };
      try {
        sessionStorage.setItem(
          "mealsync.pending-order",
          JSON.stringify(pending.current),
        );
      } catch {
        /* private mode */
      }
    }
    try {
      const created = await api<Order>("/orders", {
        method: "POST",
        headers: { "Idempotency-Key": pending.current!.key },
        body: JSON.stringify({
          pickupSlotId: selectedSlot.id,
          items: items.map((i) => ({ mealId: i.mealId, quantity: i.quantity })),
        }),
      });
      showToast(`Narudžba ${created.displayCode} je potvrđena.`);
      pending.current = null;
      try {
        sessionStorage.removeItem("mealsync.pending-order");
      } catch {
        /* storage disabled */
      }
      dispatch(clear());
      navigate("/orders");
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "Narudžba nije uspjela.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page-shell">
      <section className="panel">
        <h1>Košarica</h1>
        {!items.length ? (
          <p className="empty-state">
            Košarica je prazna. <Link to="/menu">Povratak na jelovnik</Link>
          </p>
        ) : (
          <>
            <p>
              Datum narudžbe:{" "}
              <strong>{date ? formatDateHr(date) : "nepoznat"}</strong>
            </p>

            <div className="cart-lines">
              {items.map((item) => (
                <div className="cart-line" key={item.mealId}>
                  {item.imageUrl ? (
                    <img
                      className="cart-thumbnail"
                      src={`${API_URL}${item.imageUrl}`}
                      alt={`Slika obroka ${item.name}`}
                      loading="lazy"
                    />
                  ) : (
                    <span
                      className="cart-thumbnail cart-thumbnail--empty"
                      aria-hidden="true"
                    >
                      🍽️
                    </span>
                  )}

                  <strong className="cart-line-name">
                    {item.name}
                  </strong>

                  <label className="cart-quantity">
                    Količina
                    <input
                      className="quantity-input"
                      type="number"
                      min="1"
                      max={Math.min(20, item.availablePortions)}
                      value={item.quantity}
                      onChange={(e) =>
                        dispatch(
                          setQuantity({
                            mealId: item.mealId,
                            quantity: Number(e.target.value),
                          }),
                        )
                      }
                    />
                  </label>

                  <button
                    type="button"
                    className="danger cart-remove"
                    onClick={() => dispatch(remove(item.mealId))}
                  >
                    Ukloni
                  </button>
                </div>
              ))}
            </div>

            <p className="cart-total">
              Ukupno porcija: <strong>{totalQuantity}</strong>
            </p>

            {!date && (
              <p className="error" role="alert">
                Košarica sadrži nespojive datume. Uklonite stavke i ponovno
                odaberite obroke.
              </p>
            )}

            <hr className="section-divider" />

            <label className="field">
              Termin preuzimanja
              <select
                value={selectedSlot?.id ?? ""}
                disabled={loadingSlots || busy || matching.length === 0}
                onChange={(e) => setSlotId(e.target.value)}
              >
                {matching.map((slot) => (
                  <option key={slot.id} value={slot.id}>
                    {new Date(slot.startAt).toLocaleString("hr-HR", {
                      timeZone: "Europe/Zagreb",
                    })}{" "}
                    · {slot.reservedOrders}/{slot.capacity}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              className="cart-refresh"
              disabled={loadingSlots}
              onClick={() => setRefreshSlots((n) => n + 1)}
            >
              Osvježi termine
            </button>

            {loadingSlots && <p>Učitavanje termina…</p>}
            {!loadingSlots && date && matching.length === 0 && (
              <p>
                Nema slobodnih budućih termina za{" "}
                {date ? formatDateHr(date) : ""}.
              </p>
            )}
            {selectedSlot && (
              <p>
                Najviše {selectedSlot.maxOrderSize} porcija za odabrani termin.
              </p>
            )}
            {tooLarge && (
              <p className="error" role="alert">
                Smanji količinu da odgovara kapacitetu narudžbe za termin.
              </p>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button
              type="button"
              className="cart-confirm"
              disabled={
                busy || loadingSlots || !date || !selectedSlot || tooLarge
              }
              onClick={() => void submit()}
            >
              {busy ? "Slanje…" : "Potvrdi prednarudžbu"}
            </button>
            <p className="muted">
              Moguće je naručiti obroke za samo jedan dan. Stare košarice bez
              datuma uklanjaju se pri učitavanju.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
