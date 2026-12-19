import { NavLink, useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { signOut } from "../features/auth/authSlice";
import { ROLE_HOME_PATH, ROLE_LABEL } from "../features/auth/types";

export default function AppNavigation() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { status, user } = useAppSelector((state) => state.auth);

  function logout() {
    dispatch(signOut());
    navigate("/login", { replace: true });
  }

  return (
    <nav className="site-nav" aria-label="Glavna navigacija">
      <NavLink className="brand" to="/">MealSync</NavLink>
      <div className="nav-links">
        <NavLink to="/menu">Jelovnik</NavLink>
        {status === "authenticated" && user ? (
          <>
            {user.role !== "CUSTOMER" && (
  <NavLink to={ROLE_HOME_PATH[user.role]}>
    {ROLE_LABEL[user.role]}
  </NavLink>
)}

{user.role !== "CUSTOMER" && (
  <NavLink to="/dashboard">Pregled</NavLink>
)}

<NavLink to="/profile">Profil</NavLink>
            <button className="nav-button" type="button" onClick={logout}>Odjava</button>
          </>
        ) : (
          <>
            <NavLink to="/login">Prijava</NavLink>
            <NavLink to="/register">Registracija</NavLink>
          </>
        )}
      </div>
    </nav>
  );
}
