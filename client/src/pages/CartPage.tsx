import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, ApiError } from "../app/api";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { clear, remove, setQuantity } from "../features/cartSlice";
import type { Order, PickupSlot } from "../types";

export default function CartPage() {
  const items = useAppSelector((state) => state.cart.items);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [slots, setSlots] = useState<PickupSlot[]>([]);
  const [slotId, setSlotId] = useState("");
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const userId = useAppSelector((state) => state.auth.user?.id);
  const pending = useRef<{ fingerprint: string; key: string } | null>(null);

  useEffect(() => {
    let mounted = true;
    void api<PickupSlot[]>("/pickup-slots")
      .then((result) => {
        if (!mounted) return;
        setSlots(result);
        setSlotId(result[0]?.id ?? "");
      })
      .catch((caught: unknown) => {
        if (mounted) setError(caught instanceof ApiError ? caught.message : "Termini nisu dostupni.");
      })
      .finally(() => { if (mounted) setLoadingSlots(false); });
    return () => { mounted = false; };
  }, []);

  const totalQuantity = items.reduce((total, item) => total + item.quantity, 0);
  const selectedSlot = slots.find((slot) => slot.id === slotId);
  const tooLarge = !!selectedSlot && totalQuantity > selectedSlot.maxOrderSize;

  function orderFingerprint() {
    return JSON.stringify({ userId, pickupSlotId: slotId, items: items.map(i => [i.mealId, i.quantity]).sort(([a],[b]) => String(a).localeCompare(String(b))) });
  }

  async function submit() {
    if (!items.length || !selectedSlot || tooLarge || busy) return;
    setBusy(true);
    setError("");
    const fingerprint = orderFingerprint();
    if (pending.current?.fingerprint !== fingerprint) {
      let saved: { fingerprint: string; key: string } | null = null;
      try {
        const raw = sessionStorage.getItem("mealsync.pending-order");
        saved = raw ? JSON.parse(raw) as { fingerprint: string; key: string } : null;
      } catch { saved = null; }
      pending.current = saved?.fingerprint === fingerprint ? saved : { fingerprint, key: crypto.randomUUID() };
      try { sessionStorage.setItem("mealsync.pending-order", JSON.stringify(pending.current)); } catch { /* private mode: current click retains the key in memory */ }
    }
    try {
      await api<Order>("/orders", {
        method: "POST",
        headers: { "Idempotency-Key": pending.current.key },
        body: JSON.stringify({
          pickupSlotId: selectedSlot.id,
          items: items.map((item) => ({ mealId: item.mealId, quantity: item.quantity })),
        }),
      });
      pending.current = null;
      try { sessionStorage.removeItem("mealsync.pending-order"); } catch { /* storage disabled */ }
      dispatch(clear());
      navigate("/orders");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Narudžba nije uspjela.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page-shell">
      <section className="panel">
        <h1>Košarica</h1>
        {items.length === 0 ? (
          <p>Košarica je prazna. <Link to="/menu">Povratak na jelovnik</Link></p>
        ) : (
          <>
            {items.map((item) => (
              <div className="toolbar" key={item.mealId}>
                <strong>{item.name}</strong>
                <label>
                  Količina
                  <input
                    style={{ maxWidth: 100 }}
                    type="number"
                    min="1"
                    max={Math.min(20, item.availablePortions)}
                    value={item.quantity}
                    onChange={(event) => dispatch(setQuantity({ mealId: item.mealId, quantity: Number(event.target.value) }))}
                  />
                </label>
                <button type="button" onClick={() => dispatch(remove(item.mealId))}>Ukloni</button>
              </div>
            ))}
            <p>Ukupno porcija: {totalQuantity}</p>
            <label className="field">
              Termin preuzimanja
              <select value={slotId} disabled={loadingSlots || busy || slots.length === 0} onChange={(event) => setSlotId(event.target.value)}>
                {slots.map((slot) => (
                  <option key={slot.id} value={slot.id}>
                    {new Date(slot.startAt).toLocaleString()} · {slot.reservedOrders}/{slot.capacity}
                  </option>
                ))}
              </select>
            </label>
            {loadingSlots && <p>Učitavanje termina…</p>}
            {!loadingSlots && slots.length === 0 && !error && <p>Trenutačno nema slobodnih budućih termina.</p>}
            {selectedSlot && <p>Najviše {selectedSlot.maxOrderSize} porcija za odabrani termin.</p>}
            {tooLarge && <p className="error" role="alert">Smanji količinu da odgovara kapacitetu narudžbe za termin.</p>}
            {error && <p className="error" role="alert">{error}</p>}
            <button type="button" disabled={busy || loadingSlots || !selectedSlot || tooLarge} onClick={() => void submit()}>
              {busy ? "Slanje…" : "Potvrdi prednarudžbu"}
            </button>
          </>
        )}
      </section>
    </main>
  );
}
