import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../app/api";
import type { RefItem } from "../types";
import { showToast } from "../lib/toast";

type Kind = "ingredients" | "allergens";

function explain(error: unknown) {
  return error instanceof ApiError
    ? `${error.message} (${error.status})`
    : "Operacija nije uspjela.";
}

export default function ManagerCatalogPage() {
  const [ingredients, setIngredients] = useState<RefItem[]>([]);
  const [allergens, setAllergens] = useState<RefItem[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [name, setName] = useState("");

  const [editing, setEditing] = useState<{
    kind: Kind;
    id: string;
    name: string;
  } | null>(null);

  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const [selected, setSelected] = useState<{ kind: Kind; id: string } | null>(
    null,
  );

  const catalogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function outside(event: PointerEvent) {
      if (
        catalogRef.current &&
        !catalogRef.current.contains(event.target as Node)
      ) {
        setSelected(null);
        setEditing(null);
      }
    }

    document.addEventListener("pointerdown", outside);

    return () => {
      document.removeEventListener("pointerdown", outside);
    };
  }, []);

  async function load() {
    const [i, a] = await Promise.all([
      api<RefItem[]>("/manager/ingredients"),
      api<RefItem[]>("/manager/allergens"),
    ]);
    setIngredients(i);
    setAllergens(a);
    setCatalogLoaded(true);
  }
  useEffect(() => {
    void load().catch((e) => setError(explain(e)));
  }, []);

  async function action(run: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await run();
      await load();
      setStatus("Promjena je spremljena.");
      showToast("Promjena je spremljena.");
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }

  function add(kind: Kind) {
    if (name.trim().length < 2) {
      setError("Naziv mora imati barem dva znaka.");
      return;
    }
    void action(async () => {
      await api(`/manager/${kind}`, {
        method: "POST",
        body: JSON.stringify({ name: name.trim() }),
      });
      setName("");
    });
  }

  function saveEdit() {
    if (!editing || editing.name.trim().length < 2) {
      setError("Naziv mora imati barem dva znaka.");
      return;
    }
    const edit = editing;
    void action(async () => {
      await api(`/manager/${edit.kind}/${edit.id}`, {
        method: "PUT",
        body: JSON.stringify({ name: edit.name.trim() }),
      });
      setEditing(null);
      setSelected(null);
    });
  }

  function remove(kind: Kind, item: RefItem) {
    if (
      !window.confirm(
        `Izbrisati ${item.name}? Povezani sastojci/alergeni mogu biti zaštićeni.`,
      )
    )
      return;
    void action(async () => {
      await api(`/manager/${kind}/${item.id}`, { method: "DELETE" });
      if (editing?.id === item.id) {
        setEditing(null);
      }
      setSelected(null);
    });
  }

  function column(kind: Kind, records: RefItem[], title: string) {
    return (
      <div>
        <h2>{title}</h2>

        {catalogLoaded && records.length === 0 && (
          <p className="empty-state">
            Nema unesenih stavki.
          </p>
        )}

        {records.map((item) => {
          const chosen = selected?.kind === kind && selected.id === item.id;

          const isEditing = editing?.kind === kind && editing.id === item.id;

          return (
            <div className="toolbar catalog-row" key={item.id}>
              {isEditing ? (
                <>
                  <input
                    aria-label={`Uredi ${item.name}`}
                    value={editing.name}
                    maxLength={80}
                    onChange={(event) =>
                      setEditing({
                        ...editing,
                        name: event.target.value,
                      })
                    }
                  />

                  <button disabled={busy} onClick={saveEdit}>
                    Spremi
                  </button>

                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => setEditing(null)}
                  >
                    Odustani
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="catalog-name"
                    aria-pressed={chosen}
                    onClick={() => {
                      setEditing(null);
                      setSelected(
                        chosen
                          ? null
                          : {
                              kind,
                              id: item.id,
                            },
                      );
                    }}
                  >
                    {item.name}
                  </button>

                  {chosen && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setEditing({
                            kind,
                            id: item.id,
                            name: item.name,
                          })
                        }
                      >
                        Uredi
                      </button>

                      <button
                        type="button"
                        className="danger"
                        disabled={busy}
                        onClick={() => remove(kind, item)}
                      >
                        Obriši
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <section className="panel">
      <h1>Sastojci i alergeni</h1>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {status && <p role="status">{status}</p>}
      <div className="toolbar catalog-add-row">
        <label className="field">
          Novi naziv
          <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </label>
        <button disabled={busy} onClick={() => add("ingredients")}>
          Dodaj sastojak
        </button>
        <button disabled={busy} onClick={() => add("allergens")}>
          Dodaj alergen
        </button>
      </div>

      <hr className="section-divider" />

      <div ref={catalogRef} className="split">
        {column("ingredients", ingredients, "Sastojci")}
        {column("allergens", allergens, "Alergeni")}
      </div>
    </section>
  );
}
