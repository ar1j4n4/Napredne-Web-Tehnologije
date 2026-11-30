import { Navigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { restoreSession } from "../features/auth/authSlice";
import { ROLE_HOME_PATH } from "../features/auth/types";

export default function RoleRedirect() {
  const dispatch = useAppDispatch();
  const { status, user } = useAppSelector((state) => state.auth);
  if (status === "checking") return <p className="page-message">Obnavljanje sesije…</p>;
  if (status === "error") {
    return (
      <main className="page-shell">
        <p className="error" role="alert">Sesiju nije moguće provjeriti.</p>
        <button type="button" onClick={() => void dispatch(restoreSession())}>Pokušaj ponovno</button>
      </main>
    );
  }
  if (user) return <Navigate to={ROLE_HOME_PATH[user.role]} replace />;
  return <Navigate to="/login" replace />;
}
