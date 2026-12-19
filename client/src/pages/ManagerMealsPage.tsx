import { businessDate } from "../lib/business-time";
import { formatDateHr, parseDateHr } from "../lib/date-format";
import { useEffect, useState } from "react";
import { API_URL, api, ApiError, uploadMealJpeg } from "../app/api";
import { showToast } from "../lib/toast";
import CalendarPicker from "../components/CalendarPicker";
import type { Meal, RefItem } from "../types";

const today = () => businessDate(new Date());

export default function ManagerMealsPage() {
  const [expectedAvailablePortions, setExpectedAvailablePortions] = useState<
    number | null
  >(null);
  const [items, setItems] = useState<Meal[]>([]),
    [refs, setRefs] = useState<{
      ingredients: RefItem[];
      allergens: RefItem[];
    }>({ ingredients: [], allergens: [] }),
    [form, setForm] = useState({
      name: "",
      description: "",
      menuDate: today(),
      availablePortions: 10,
      active: true,
      ingredientIds: [] as string[],
      allergenIds: [] as string[],
    }),
    [editing, setEditing] = useState<string | null>(null),
    [err, setErr] = useState("");
  const [dateText, setDateText] = useState(formatDateHr(today()));

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageInputKey, setImageInputKey] = useState(0);

  const editedMeal = items.find((meal) => meal.id === editing);

  async function load() {
    const [a, i, g] = await Promise.all([
      api<Meal[]>("/manager/meals"),
      api<RefItem[]>("/manager/ingredients"),
      api<RefItem[]>("/manager/allergens"),
    ]);
    setItems(a);
    setRefs({ ingredients: i, allergens: g });
  }
  useEffect(() => {
    void load().catch(() => setErr("Učitavanje nije uspjelo."));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");

    const parsedDate = parseDateHr(dateText);

    if (!parsedDate || parsedDate !== form.menuDate) {
      setErr("Unesite ispravan datum u formatu DD.MM.GGGG.");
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
        setImageInputKey(key => key + 1);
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
              value={form.availablePortions}
              onChange={(e) =>
                setForm({ ...form, availablePortions: Number(e.target.value) })
              }
            />
          </label>
          <label>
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
                setImageInputKey(key => key + 1);
              }}
            >
              Odustani
            </button>
          )}
        </div>
      </form>
      <div className="table-wrap">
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
            {items.map((m) => (
              <tr key={m.id}>
                <td>{m.name}</td>
                <td>{formatDateHr(m.menuDate)}</td>
                <td>{m.availablePortions}</td>
                <td>{m.active ? "da" : "ne"}</td>
                <td className="actions">
                  <button type="button" onClick={() => edit(m)}>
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
                    onClick={() => void archiveMeal(m)}
                  >
                    Obriši
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
