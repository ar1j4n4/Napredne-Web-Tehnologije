import type { PropsWithChildren } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { restoreSession } from "../features/auth/authSlice";
import { ROLE_HOME_PATH, type UserRole } from "../features/auth/types";

type ProtectedRouteProps = PropsWithChildren<{ allowedRoles?: UserRole[]; roles?: UserRole[] }>;

export default function ProtectedRoute({ children, allowedRoles, roles }: ProtectedRouteProps) {
  const dispatch = useAppDispatch();
  const location = useLocation();
  const { status, user, error } = useAppSelector((state) => state.auth);

  if (status === "checking") return <p className="page-message">Provjera sesije…</p>;
  if (status === "error") {
    return (
      <main className="page-shell">
        <section className="panel" aria-live="polite">
          <p className="error" role="alert">{error}</p>
          <button type="button" onClick={() => void dispatch(restoreSession())}>Pokušaj ponovno</button>
        </section>
      </main>
    );
  }
  if (status !== "authenticated" || !user) return <Navigate to="/login" replace state={{ from: location }} />;
  const permittedRoles = allowedRoles ?? roles;
  if (permittedRoles && !permittedRoles.includes(user.role)) return <Navigate to={ROLE_HOME_PATH[user.role]} replace />;
  return children;
}
