import { businessDate } from "../lib/business-time";
import { formatDateHr, parseDateHr } from "../lib/date-format";
import { useEffect, useRef, useState } from "react";
import { API_URL, api, ApiError, uploadMealJpeg } from "../app/api";
import { showToast } from "../lib/toast";
import CalendarPicker from "../components/CalendarPicker";
import { useAppSelector } from "../app/hooks";
import { usePagedList } from "../lib/use-paged-list";
import PageControls from "../components/PageControls";
import type { Meal, RefItem } from "../types";

const today = () => businessDate(new Date());

export default function ManagerMealsPage() {
  const revision = useAppSelector((state) => state.realtime.orderRevision);

  const {
    items,
    meta,
    params,
    loading: listLoading,
    error: listError,
    reload,
    setField,
  } = usePagedList<Meal>("/manager/meals", {
    revision,
  });

  const [expectedAvailablePortions, setExpectedAvailablePortions] = useState<
    number | null
  >(null);

  const [refs, setRefs] = useState<{
    ingredients: RefItem[];
    allergens: RefItem[];
  }>({
    ingredients: [],
    allergens: [],
  });

  const [form, setForm] = useState({
    name: "",
    description: "",
    menuDate: today(),
    availablePortions: 10,
    active: true,
    ingredientIds: [] as string[],
    allergenIds: [] as string[],
  });

  const [editing, setEditing] = useState<string | null>(null);
  const [selectedMealId, setSelectedMealId] = useState<string | null>(null);
  const mealsListRef = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState("");
  const [dateText, setDateText] = useState(formatDateHr(today()));
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageInputKey, setImageInputKey] = useState(0);
  const editedMeal = items.find((meal) => meal.id === editing);

  async function load() {
    const [ingredients, allergens] = await Promise.all([
      api<RefItem[]>("/manager/ingredients"),
      api<RefItem[]>("/manager/allergens"),
    ]);

    setRefs({
      ingredients,
      allergens,
    });

    reload();
  }

  useEffect(() => {
    void load().catch(() => setErr("Učitavanje nije uspjelo."));
  }, []);

  useEffect(() => {
    function outside(event: PointerEvent) {
      if (
        mealsListRef.current &&
        !mealsListRef.current.contains(event.target as Node)
      ) {
        setSelectedMealId(null);
      }
    }

    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSelectedMealId(null);
      }
    }

    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);

    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");

    const parsedDate = parseDateHr(dateText);

    if (!parsedDate || parsedDate !== form.menuDate) {
      setErr("Unesite ispravan datum u formatu DD.MM.GGGG.");
      return;
    }

    if (form.ingredientIds.length === 0) {
      setErr("Obrok mora imati najmanje jedan sastojak.");
      return;
    }

    try {
      const saved = await api<Meal>(
        editing ? `/manager/meals/${editing}` : "/manager/meals",
        {
          method: editing ? "PUT" : "POST",

          body: JSON.stringify(
            editing ? { ...form, expectedAvailablePortions } : form,
          ),
        },
      );

      if (imageFile) {
        try {
          await uploadMealJpeg(saved.id, imageFile);
        } catch (uploadError) {
          // Obrok je već uspješno spremljen.
          // Ostavljamo ga u načinu uređivanja kako bi
          // se slika mogla ponovno poslati bez dupliciranja obroka.

          setEditing(saved.id);
          setExpectedAvailablePortions(saved.availablePortions);

          await load();

          setErr(
            "Podaci obroka su spremljeni, ali slika nije prenesena: " +
              (uploadError instanceof ApiError
                ? uploadError.message
                : "Nepoznata greška."),
          );

          return;
        }
      }

      showToast(editing ? "Promjene obroka su spremljene." : "Obrok je dodan.");

      setImageFile(null);
      setImageInputKey((key) => key + 1);

      setEditing(null);
      setExpectedAvailablePortions(null);

      setForm({
        ...form,
        name: "",
        description: "",
        ingredientIds: [],
        allergenIds: [],
      });

      setDateText(formatDateHr(form.menuDate));

      await load();
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : "Spremanje nije uspjelo.");
    }
  }

  function toggleSelection(
    field: "ingredientIds" | "allergenIds",
    id: string,
    checked: boolean,
  ) {
    setForm((current) => ({
      ...current,
      [field]: checked
        ? [...current[field], id]
        : current[field].filter((value) => value !== id),
    }));
  }

  async function archiveMeal(meal: Meal) {
    if (
      !window.confirm(
        `Obrisati obrok "${meal.name}" iz ponude? Povijest narudžbi ostat će sačuvana.`,
      )
    )
      return;

    setErr("");

    try {
      await api(`/manager/meals/${meal.id}`, {
        method: "DELETE",
      });

      showToast("Obrok je uklonjen iz ponude.");

      if (editing === meal.id) {
        setEditing(null);
        setExpectedAvailablePortions(null);
        setImageFile(null);
        setImageInputKey((key) => key + 1);
      }

      await load();
    } catch (error) {
      setErr(
        error instanceof ApiError
          ? error.message
          : "Brisanje obroka nije uspjelo.",
      );
    }
  }

  function edit(m: Meal) {
    setEditing(m.id);
    setImageFile(null);
    setImageInputKey((key) => key + 1);
    setDateText(formatDateHr(m.menuDate));
    setExpectedAvailablePortions(m.availablePortions);
    setForm({
      name: m.name,
      description: m.description,
      menuDate: m.menuDate.slice(0, 10),
      availablePortions: m.availablePortions,
      active: m.active,
      ingredientIds: m.ingredients?.map((x) => x.id) ?? [],
      allergenIds: m.allergens?.map((x) => x.id) ?? [],
    });
  }
  return (
    <section className="panel">
      <h1>Upravljanje ponudom</h1>
      {err && <p className="error">{err}</p>}
      <form onSubmit={save}>
        <div className="split">
          <label>
            Naziv
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              minLength={2}
              maxLength={120}
              required
            />
          </label>
          <div className="calendar-field">
            <label>
              Datum
              <input
                type="text"
                inputMode="numeric"
                required
                placeholder="DD.MM.GGGG."
                value={dateText}
                onChange={(event) => {
                  setDateText(event.target.value);

                  setForm((current) => ({
                    ...current,
                    menuDate: parseDateHr(event.target.value) ?? "",
                  }));
                }}
              />
            </label>

            <CalendarPicker
              type="date"
              value={form.menuDate}
              label="Odaberi datum obroka"
              onChange={(selected) => {
                setDateText(formatDateHr(selected));

                setForm((current) => ({
                  ...current,
                  menuDate: selected,
                }));
              }}
            />
          </div>
        </div>
        <label>
          Opis
          <textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            minLength={2}
            maxLength={500}
            required
          />
        </label>
        <label className="field">
          Slika obroka (JPG/JPEG, do 4 MB)
          <input
            key={imageInputKey}
            type="file"
            accept=".jpg,.jpeg,image/jpeg"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;

              if (
                file &&
                (!/\.jpe?g$/i.test(file.name) ||
                  file.type !== "image/jpeg" ||
                  file.size === 0 ||
                  file.size > 4 * 1024 * 1024)
              ) {
                setErr("Odaberite JPG/JPEG sliku do 4 MB.");
                setImageFile(null);
                event.target.value = "";
                return;
              }

              setErr("");
              setImageFile(file);
            }}
          />
        </label>

        {editedMeal?.imageUrl && (
          <div>
            <p>Trenutačna slika:</p>

            <img
              className="meal-photo meal-photo--manager"
              src={`${API_URL}${editedMeal.imageUrl}`}
              alt={`Slika obroka ${editedMeal.name}`}
            />
          </div>
        )}

        {imageFile && (
          <p className="status">Odabrana slika: {imageFile.name}</p>
        )}
        <div className="split">
          <label>
            Porcije
            <input
              type="number"
              min="0"
              max="10000"
              step="1"
              required
              value={form.availablePortions}
              onChange={(e) =>
                setForm({ ...form, availablePortions: Number(e.target.value) })
              }
            />
          </label>
          <label className="check-field">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
            />{" "}
            Aktivno
          </label>
        </div>
        <fieldset className="multi-choice">
          <legend>Sastojci</legend>

          <div className="multi-choice-list">
            {refs.ingredients.map((item) => (
              <label
                key={item.id}
                className={
                  "multi-choice-item" +
                  (form.ingredientIds.includes(item.id) ? " selected" : "")
                }
              >
                <input
                  type="checkbox"
                  checked={form.ingredientIds.includes(item.id)}
                  onChange={(event) =>
                    toggleSelection(
                      "ingredientIds",
                      item.id,
                      event.target.checked,
                    )
                  }
                />

                {item.name}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="multi-choice">
          <legend>Alergeni</legend>

          <div className="multi-choice-list">
            {refs.allergens.map((item) => (
              <label
                key={item.id}
                className={
                  "multi-choice-item" +
                  (form.allergenIds.includes(item.id) ? " selected" : "")
                }
              >
                <input
                  type="checkbox"
                  checked={form.allergenIds.includes(item.id)}
                  onChange={(event) =>
                    toggleSelection(
                      "allergenIds",
                      item.id,
                      event.target.checked,
                    )
                  }
                />

                {item.name}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="actions">
          <button>{editing ? "Spremi promjene" : "Dodaj obrok"}</button>
          {editing && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setEditing(null);
                setExpectedAvailablePortions(null);
                setImageFile(null);
                setImageInputKey((key) => key + 1);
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
          Pretraži obroke
          <input
            type="search"
            value={params.get("search") ?? ""}
            onChange={(event) => setField("search", event.target.value)}
          />
        </label>

        <label>
          Status
          <select
            value={params.get("active") ?? ""}
            onChange={(event) => setField("active", event.target.value)}
          >
            <option value="">Svi</option>
            <option value="true">Aktivni</option>
            <option value="false">Neaktivni</option>
          </select>
        </label>

        <label>
          Sortiranje
          <select
            value={params.get("sort") ?? "newest"}
            onChange={(event) => setField("sort", event.target.value)}
          >
            <option value="newest">Najnoviji datum</option>
            <option value="oldest">Najstariji datum</option>
            <option value="name">Naziv</option>
            <option value="portions">Najviše porcija</option>
          </select>
        </label>
      </div>

      {listLoading && <p>Učitavanje obroka…</p>}

      {listError && (
        <p className="error" role="alert">
          {listError}
        </p>
      )}

      {!listLoading && !listError && items.length === 0 && (
        <p className="empty-state">Nema obroka za odabrane filtre.</p>
      )}

      <div
        ref={mealsListRef}
        className="table-wrap"
        role="region"
        tabIndex={0}
        aria-label="Popis obroka"
      >
        <table>
          <thead>
            <tr>
              <th>Obrok</th>
              <th>Datum</th>
              <th>Porcije</th>
              <th>Aktivan</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((m) => {
              const selected = selectedMealId === m.id;

              const selectMeal = () => {
                setSelectedMealId(selected ? null : m.id);
              };

              return (
                <tr
                  key={m.id}
                  className={
                    "meal-select-row" +
                    (selected ? " meal-select-row--selected" : "")
                  }
                  onClick={selectMeal}
                >
                  <td>
                    <button
                      type="button"
                      className="catalog-name"
                      aria-pressed={selected}
                      onClick={(event) => {
                        event.stopPropagation();
                        selectMeal();
                      }}
                    >
                      {m.name}
                    </button>
                  </td>

                  <td>{formatDateHr(m.menuDate)}</td>

                  <td>{m.availablePortions}</td>

                  <td>{m.active ? "Da" : "Ne"}</td>

                  <td>
                    {selected && (
                      <div className="actions meal-row-actions">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            edit(m);
                          }}
                        >
                          Uredi
                        </button>

                        <button
                          type="button"
                          className="danger"
                          disabled={m.hasActiveOrders === true}
                          title={
                            m.hasActiveOrders
                              ? "Obrok ima aktivne narudžbe."
                              : "Ukloni obrok iz ponude."
                          }
                          onClick={(event) => {
                            event.stopPropagation();
                            void archiveMeal(m);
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
