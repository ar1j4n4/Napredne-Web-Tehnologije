import { NavLink, Outlet } from "react-router-dom";

// Glavna navigacija, prijava i odjava ostaju u Tinovu AppNavigation.
// Ovaj Layout prikazuje iskljucivo MANAGER poveznice i podstranice.
export default function Layout() {
  return (
    <main className="page-shell">
      <nav className="toolbar panel" aria-label="Manager navigacija">
        <NavLink to="meals">Ponuda</NavLink>
        <NavLink to="catalog">Katalog</NavLink>
        <NavLink to="slots">Termini</NavLink>
      </nav>
      <Outlet />
    </main>
  );
}
