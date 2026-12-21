import { useEffect, useState, type FormEvent } from "react";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { updateProfile } from "../features/auth/authSlice";
import { ROLE_LABEL } from "../features/auth/types";
import { showToast } from "../lib/toast";
import { formatDateTimeHr } from "../lib/date-format";

export default function ProfilePage() {
  const dispatch = useAppDispatch();
  const { user, error, savingProfile } = useAppSelector((state) => state.auth);
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [savedMessage, setSavedMessage] = useState("");

  useEffect(() => {
    setName(user?.name ?? "");
    setEmail(user?.email ?? "");
  }, [user?.name, user?.email]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavedMessage("");
    try {
      await dispatch(
        updateProfile({ name: name.trim(), email: email.trim() }),
      ).unwrap();
      setSavedMessage("Promjene profila su spremljene.");
      showToast("Promjene profila su spremljene.");
    } catch {
      // The rejected thunk stores an API message in Redux for the form to show.
    }
  }

  if (!user) return null;

  return (
    <main className="page-shell auth-shell">
      <section className="panel auth-panel">
        <p className="eyebrow">{ROLE_LABEL[user.role]}</p>
        <h1>Moj profil</h1>
        <p className="status">
          Uloga računa: <strong>{user.role}</strong>
        </p>
        {user.createdAt && (
          <p className="status">
            Član od: {formatDateTimeHr(user.createdAt).split(" ")[0]}
          </p>
        )}

        <hr className="section-divider" />

        <form className="form-grid" onSubmit={(event) => void submit(event)}>
          <label className="field">
            Ime i prezime
            <input
              autoComplete="name"
              minLength={2}
              maxLength={80}
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="field">
            Email
            <input
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {savedMessage && (
            <p className="success" role="status">
              {savedMessage}
            </p>
          )}
          <button type="submit" disabled={savingProfile}>
            {savingProfile ? "Spremanje…" : "Spremi profil"}
          </button>
        </form>
      </section>
    </main>
  );
}
