import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { clearAuthError, signUp } from "../features/auth/authSlice";
import { ROLE_HOME_PATH } from "../features/auth/types";
import PasswordInput from "../components/PasswordInput";

export default function RegisterPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { loading, error } = useAppSelector((state) => state.auth);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [validationError, setValidationError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    dispatch(clearAuthError());
    setValidationError("");
    if (password !== confirmPassword) {
      setValidationError("Lozinke se ne podudaraju.");
      return;
    }
    try {
      const result = await dispatch(
        signUp({ name: name.trim(), email: email.trim(), password }),
      ).unwrap();
      navigate(ROLE_HOME_PATH[result.user.role], { replace: true });
    } catch {
      // The rejected thunk stores an API message in Redux for the form to show.
    }
  }

  return (
    <main className="page-shell auth-shell">
      <section className="panel auth-panel">
        <p className="eyebrow">MealSync račun</p>
        <h1>Registracija</h1>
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
          <PasswordInput
            label="Lozinka"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
          />
          <PasswordInput
            label="Ponovite lozinku"
            value={confirmPassword}
            onChange={setConfirmPassword}
            autoComplete="new-password"
          />
          {(validationError || error) && (
            <p className="error" role="alert">
              {validationError || error}
            </p>
          )}
          <button type="submit" disabled={loading}>
            {loading ? "Izrada računa…" : "Izradi račun"}
          </button>
        </form>
        <p className="form-footer">
          Već imate račun? <Link to="/login">Prijavite se</Link>
        </p>
      </section>
    </main>
  );
}
