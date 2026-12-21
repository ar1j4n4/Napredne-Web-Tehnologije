import { useEffect, type PropsWithChildren } from "react";
import { Navigate, NavLink, Route, Routes } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "./app/hooks";
import AppNavigation from "./components/AppNavigation";
import Layout from "./components/Layout";
import RealtimeBridge from "./components/RealtimeBridge";
import ProtectedRoute from "./components/ProtectedRoute";
import RoleRedirect from "./components/RoleRedirect";
import { restoreSession } from "./features/auth/authSlice";
import { ROLE_HOME_PATH } from "./features/auth/types";
import CartPage from "./pages/CartPage";
import KitchenPage from "./pages/KitchenPage";
import LoginPage from "./pages/LoginPage";
import ManagerCatalogPage from "./pages/ManagerCatalogPage";
import ManagerMealsPage from "./pages/ManagerMealsPage";
import ManagerSlotsPage from "./pages/ManagerSlotsPage";
import ManagerOrdersPage from "./pages/ManagerOrdersPage";
import MenuPage from "./pages/MenuPage";
import OrdersPage from "./pages/OrdersPage";
import NotificationsPage from "./pages/NotificationsPage";
import ProfilePage from "./pages/ProfilePage";
import RegisterPage from "./pages/RegisterPage";
import DashboardPage from "./pages/DashboardPage";
import ToastHost from "./components/ToastHost";

function GuestOnly({ children }: PropsWithChildren) {
  const { status, user } = useAppSelector((state) => state.auth);
  if (status === "checking")
    return <p className="page-message">Obnavljanje sesije…</p>;
  if (user) return <Navigate to={ROLE_HOME_PATH[user.role]} replace />;
  return children;
}

export default function App() {
  const dispatch = useAppDispatch();
  const { token, status, user } = useAppSelector((state) => state.auth);

  useEffect(() => {
    if (token && status === "checking") void dispatch(restoreSession());
  }, [dispatch, status, token]);

  return (
    <>
      <RealtimeBridge />
      <AppNavigation />
      <ToastHost />
      {status === "authenticated" && user?.role === "CUSTOMER" && (
        <div className="customer-subnav-shell">
          <nav className="panel section-nav" aria-label="Customer navigacija">
            <NavLink to="/cart">Košarica</NavLink>
            <NavLink to="/orders">Moje narudžbe</NavLink>
            <NavLink to="/notifications">Obavijesti</NavLink>
          </nav>
        </div>
      )}
      <Routes>
        <Route path="/" element={<RoleRedirect />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute allowedRoles={["MANAGER", "KITCHEN"]}>
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route path="/menu" element={<MenuPage />} />
        <Route
          path="/login"
          element={
            <GuestOnly>
              <LoginPage />
            </GuestOnly>
          }
        />
        <Route
          path="/register"
          element={
            <GuestOnly>
              <RegisterPage />
            </GuestOnly>
          }
        />
        <Route
          path="/notifications"
          element={
            <ProtectedRoute>
              <NotificationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/cart"
          element={
            <ProtectedRoute allowedRoles={["CUSTOMER"]}>
              <CartPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders"
          element={
            <ProtectedRoute allowedRoles={["CUSTOMER"]}>
              <OrdersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/manager"
          element={
            <ProtectedRoute allowedRoles={["MANAGER"]}>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="meals" replace />} />
          <Route path="meals" element={<ManagerMealsPage />} />
          <Route path="catalog" element={<ManagerCatalogPage />} />
          <Route path="slots" element={<ManagerSlotsPage />} />
          <Route path="orders" element={<ManagerOrdersPage />} />
        </Route>
        <Route
          path="/kitchen"
          element={
            <ProtectedRoute allowedRoles={["KITCHEN"]}>
              <KitchenPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<RoleRedirect />} />
      </Routes>
    </>
  );
}
