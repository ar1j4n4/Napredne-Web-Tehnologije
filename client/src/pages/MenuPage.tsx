import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { API_URL, apiGet, ApiError } from "../app/api";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { addMeal } from "../features/cartSlice";
import type { MenuResponse } from "../types";
import { businessDate } from "../lib/business-time";
import { cartDate } from "../lib/cart-rules";
import { formatDateHr, parseDateHr } from "../lib/date-format";
import { showToast } from "../lib/toast";
import CalendarPicker from "../components/CalendarPicker";

function today() {
  return businessDate(new Date());
}

export default function MenuPage() {
  const [date, setDate] = useState(today());
  const [menu, setMenu] = useState<MenuResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const dispatch = useAppDispatch();
  const authStatus = useAppSelector((state) => state.auth.status);
  const userRole = useAppSelector((state) => state.auth.user?.role);
  const canOrder = authStatus === "authenticated" && userRole === "CUSTOMER";
  const basketDate = useAppSelector((state) => cartDate(state.cart.items));
  const [dateText, setDateText] = useState(formatDateHr(today()));

  async function loadMenu(selectedDate: string) {
    setLoading(true);
    setError("");
    try {
      const result = await apiGet<MenuResponse>(
        `/api/menu?date=${encodeURIComponent(selectedDate)}`,
      );
      setMenu(result);
    } catch (caught) {
      setMenu(null);
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Jelovnik nije moguće učitati.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadMenu(date);
  }, []);

  return (
    <main className="page-shell">
      <header className="hero">
        <p className="eyebrow">MealSync</p>
        <h1>Dnevni jelovnik</h1>
        <p>
          Pregled ponude ostaje javan. Prijavljeni korisnik može dodati obrok u
          košaricu.
        </p>
        {authStatus === "anonymous" && (
          <p>
            <Link to="/login">Prijava za prednarudžbu</Link>
          </p>
        )}
      </header>
      <section className="panel" aria-busy={loading}>
        <div className="toolbar">
          <label className="field">
            Datum jelovnika
            <input
              type="text"
              inputMode="numeric"
              placeholder="DD.MM.GGGG."
              value={dateText}
              onChange={(event) => {
                const value = event.target.value;

                setDateText(value);
                setDate(parseDateHr(value) ?? "");
              }}
            />
          </label>
          <CalendarPicker
            type="date"
            value={date}
            label="Odaberi datum jelovnika"
            onChange={(selected) => {
              setDate(selected);
              setDateText(formatDateHr(selected));
            }}
          />
          <button
            type="button"
            disabled={loading || !date}
            onClick={() => void loadMenu(date)}
          >
            {loading ? "Učitavanje…" : "Učitaj jelovnik"}
          </button>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!error && menu && (
          <p className="status">
            Jelovnik za {formatDateHr(menu.date)}: {menu.items.length} obroka.
          </p>
        )}
        {!loading && !error && menu?.items.length === 0 && (
          <p>Nema aktivnih obroka za odabrani datum.</p>
        )}
        <div className="card-grid">
          {menu?.items.map((meal) => (
            <article className="meal-card" key={meal.id}>
              <h2>{meal.name}</h2>
              <p>{meal.description}</p>
              <p className="meal-meta">
                <strong>Dostupno:</strong> {meal.availablePortions} porcija
              </p>
              {meal.imageUrl && (
                <img
                  className="meal-photo"
                  src={`${API_URL}${meal.imageUrl}`}
                  alt={`Slika obroka ${meal.name}`}
                  loading="lazy"
                />
              )}
              {!!meal.ingredients?.length && (
                <p>
                  Sastojci:{" "}
                  {meal.ingredients.map((item) => item.name).join(", ")}
                </p>
              )}
              {!!meal.allergens?.length && (
                <p>
                  Alergeni: {meal.allergens.map((item) => item.name).join(", ")}
                </p>
              )}
              {canOrder && (
                <button
                  type="button"
                  disabled={
                    meal.availablePortions < 1 ||
                    (!!basketDate &&
                      basketDate !== String(meal.menuDate).slice(0, 10))
                  }
                  onClick={() => {
                    dispatch(addMeal(meal));
                    showToast(`${meal.name} dodan u košaricu.`);
                  }}
                >
                  {basketDate &&
                  basketDate !== String(meal.menuDate).slice(0, 10)
                    ? "Drugi dan — prvo ispraznite košaricu"
                    : "Dodaj u košaricu"}
                </button>
              )}
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
