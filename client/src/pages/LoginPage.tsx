import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { clearAuthError, signIn } from "../features/auth/authSlice";
import { ROLE_HOME_PATH } from "../features/auth/types";

export default function LoginPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { loading, error } = useAppSelector((state) => state.auth);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    dispatch(clearAuthError());
    try {
      const result = await dispatch(
        signIn({ email: email.trim(), password }),
      ).unwrap();

      navigate(ROLE_HOME_PATH[result.user.role], {replace: true});
    } catch {
      // The rejected thunk stores an API message in Redux for the form to show.
    }
  }

  return (
    <main className="page-shell auth-shell">
      <section className="panel auth-panel">
        <p className="eyebrow">Dobro došli natrag</p>
        <h1>Prijava</h1>
        <form className="form-grid" onSubmit={(event) => void submit(event)}>
          <label className="field">
            Email
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label className="field">
            Lozinka
            <input
              type="password"
              autoComplete="current-password"
              minLength={8}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" disabled={loading}>
            {loading ? "Prijava…" : "Prijavi se"}
          </button>
        </form>
        <p className="form-footer">
          Nemate račun? <Link to="/register">Registrirajte se</Link>
        </p>
      </section>
    </main>
  );
}
