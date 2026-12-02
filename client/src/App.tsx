import { useEffect, type PropsWithChildren } from "react";
import { Link, Navigate, Route, Routes } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "./app/hooks";
import AppNavigation from "./components/AppNavigation";
import Layout from "./components/Layout";
import ProtectedRoute from "./components/ProtectedRoute";
import RoleRedirect from "./components/RoleRedirect";
import { restoreSession } from "./features/auth/authSlice";
import { ROLE_HOME_PATH, type UserRole } from "./features/auth/types";
import LoginPage from "./pages/LoginPage";
import ManagerCatalogPage from "./pages/ManagerCatalogPage";
import ManagerMealsPage from "./pages/ManagerMealsPage";
import ManagerSlotsPage from "./pages/ManagerSlotsPage";
import MenuPage from "./pages/MenuPage";
import ProfilePage from "./pages/ProfilePage";
import RegisterPage from "./pages/RegisterPage";

function GuestOnly({ children }: PropsWithChildren) {
  const { status, user } = useAppSelector((state) => state.auth);
  if (status === "checking") return <p className="page-message">Obnavljanje sesije…</p>;
  if (user) return <Navigate to={ROLE_HOME_PATH[user.role]} replace />;
  return children;
}

function RoleLanding({ role, title, description }: { role: UserRole; title: string; description: string }) {
  const user = useAppSelector((state) => state.auth.user);
  return (
    <main className="page-shell">
      <section className="hero">
        <p className="eyebrow">{role}</p>
        <h1>{title}{user ? `, ${user.name}` : ""}</h1>
        <p>{description}</p>
        <p><Link to="/profile">Otvori profil</Link></p>
      </section>
    </main>
  );
}

export default function App() {
  const dispatch = useAppDispatch();
  const { token, status } = useAppSelector((state) => state.auth);

  useEffect(() => {
    if (token && status === "checking") void dispatch(restoreSession());
  }, [dispatch, status, token]);

  return (
    <>
      <AppNavigation />
      <Routes>
        <Route path="/" element={<RoleRedirect />} />
        <Route path="/dashboard" element={<RoleRedirect />} />
        <Route path="/menu" element={<MenuPage />} />
        <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
        <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
        <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
        <Route path="/manager" element={<ProtectedRoute allowedRoles={["MANAGER"]}><Layout /></ProtectedRoute>}>
          <Route index element={<Navigate to="meals" replace />} />
          <Route path="meals" element={<ManagerMealsPage />} />
          <Route path="catalog" element={<ManagerCatalogPage />} />
          <Route path="slots" element={<ManagerSlotsPage />} />
        </Route>
        <Route path="/kitchen" element={<ProtectedRoute allowedRoles={["KITCHEN"]}><RoleLanding role="KITCHEN" title="Kuhinjski pregled" description="Prijavljeni ste u kuhinjski prikaz. Red narudžbi dolazi u sljedećem koraku." /></ProtectedRoute>} />
        <Route path="*" element={<RoleRedirect />} />
      </Routes>
    </>
  );
}
