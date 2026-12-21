import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { API_URL } from "../app/api";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { addMeal } from "../features/cartSlice";
import type { Meal } from "../types";
import { businessDate } from "../lib/business-time";
import { cartDate } from "../lib/cart-rules";
import { formatDateHr, parseDateHr } from "../lib/date-format";
import { showToast } from "../lib/toast";
import CalendarPicker from "../components/CalendarPicker";
import { usePagedList } from "../lib/use-paged-list";
import PageControls from "../components/PageControls";

function today() {
  return businessDate(new Date());
}

export default function MenuPage() {
  const revision = useAppSelector((state) => state.realtime.orderRevision);

  const { items, data, meta, params, loading, error, reload, setField } =
    usePagedList<Meal>("/menu", {
      public: true,
      revision,
    });

  const [date, setDate] = useState(params.get("date") ?? today());

  const dispatch = useAppDispatch();
  const authStatus = useAppSelector((state) => state.auth.status);
  const userRole = useAppSelector((state) => state.auth.user?.role);
  const canOrder = authStatus === "authenticated" && userRole === "CUSTOMER";
  const basketDate = useAppSelector((state) => cartDate(state.cart.items));
  const [dateText, setDateText] = useState(formatDateHr(today()));

  function loadMenu(selectedDate: string) {
    if (!selectedDate) return;

    if (params.get("date") === selectedDate) {
      reload();
    } else {
      setField("date", selectedDate);
    }
  }

  useEffect(() => {
    const selected = params.get("date") ?? today();

    setDate(selected);
    setDateText(formatDateHr(selected));
  }, [params]);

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
        <section className="panel menu-panel" aria-busy={loading}>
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
        <label>
          Pretraži obroke
          <input
            type="search"
            value={params.get("search") ?? ""}
            onChange={(event) => setField("search", event.target.value)}
          />
        </label>

        <label>
          Sortiranje
          <select
            value={params.get("sort") ?? "name"}
            onChange={(event) => setField("sort", event.target.value)}
          >
            <option value="name">Naziv A–Ž</option>
            <option value="name_desc">Naziv Ž–A</option>
            <option value="portions">Najviše porcija</option>
          </select>
        </label>

        <label className="check-field">
          <input
            type="checkbox"
            checked={params.get("availableOnly") === "true"}
            onChange={(event) =>
              setField("availableOnly", event.target.checked ? "true" : "")
            }
          />
          Samo dostupni obroci
        </label>

        <hr className="section-divider" />

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!error && data && (
          <p className="status">
            Jelovnik za {formatDateHr(data?.date ?? date)}: {meta.total} obroka.
          </p>
        )}
        {!loading && !error && data && items.length === 0 && (
          <p className="empty-state">Nema aktivnih obroka za odabrani datum.</p>
        )}
        <div className="card-grid">
          {items.map((meal) => (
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
                <p className="meal-meta">
                  <strong>Sastojci:</strong>{" "}
                  {meal.ingredients.map((item) => item.name).join(", ")}
                </p>
              )}
              {!!meal.allergens?.length && (
                <p className="meal-meta">
                  <strong>Alergeni:</strong> {meal.allergens.map((item) => item.name).join(", ")}
                </p>
              )}
              {canOrder && (
                <button
                  type="button"
                  disabled={
                    loading ||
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
        <PageControls
          meta={meta}
          onPageChange={(page) => setField("page", String(page))}
        />
      </section>
    </main>
  );
}
