import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { signOut } from "../features/auth/authSlice";
import { ROLE_HOME_PATH, ROLE_LABEL } from "../features/auth/types";

type Indicator = {
  x: number;
  y: number;
  width: number;
  visible: boolean;
};

export default function AppNavigation() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { status, user } = useAppSelector((state) => state.auth);
  const linksRef = useRef<HTMLDivElement>(null);

  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia("(max-width: 650px)").matches,
  );

  const [menuOpen, setMenuOpen] = useState(false);

  const [indicator, setIndicator] = useState<Indicator>({
    x: 0,
    y: 0,
    width: 0,
    visible: false,
  });

  const [dark, setDark] = useState(
    () => document.documentElement.dataset.theme === "dark",
  );

  const moveIndicator = useCallback((element: HTMLElement | null) => {
    const container = linksRef.current;

    if (!container || !element) {
      setIndicator((current) => ({
        ...current,
        visible: false,
      }));

      return;
    }

    const parent = container.getBoundingClientRect();
    const target = element.getBoundingClientRect();

    setIndicator({
      x: target.left - parent.left + container.scrollLeft,
      y: target.bottom - parent.top + container.scrollTop - 3,
      width: target.width,
      visible: true,
    });
  }, []);

  const restoreActive = useCallback(() => {
    const active =
      linksRef.current?.querySelector<HTMLElement>("a.active");

    moveIndicator(active ?? null);
  }, [moveIndicator]);

  useLayoutEffect(() => {
    restoreActive();

    const element = linksRef.current;

    if (!element) return;

    const observer = new ResizeObserver(restoreActive);

    observer.observe(element);

    window.addEventListener("resize", restoreActive);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", restoreActive);
    };
  }, [
    location.pathname,
    status,
    user?.role,
    restoreActive,
  ]);

  // Pratimo tocno isti breakpoint koji koristi mobilni CSS.
  useEffect(() => {
    const media = window.matchMedia("(max-width: 650px)");

    function syncMobile() {
      setIsMobile(media.matches);

      // Pri promjeni nacina prikaza zatvaramo mobilni izbornik.
      setMenuOpen(false);
    }

    media.addEventListener("change", syncMobile);

    return () => {
      media.removeEventListener("change", syncMobile);
    };
  }, []);

  // Zatvaranje izbornika pri promjeni podstranice.
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  // Ponasanje dok je mobilni izbornik otvoren.
  useEffect(() => {
    if (!isMobile || !menuOpen) return;

    const previousOverflow = document.body.style.overflow;

    // Sadrzaj ispod otvorenog izbornika ne smije se skrolati.
    document.body.style.overflow = "hidden";

    const frame = window.requestAnimationFrame(() => {
      const activeLink =
        linksRef.current?.querySelector<HTMLElement>(
          ".mobile-role-links a.active",
        ) ??
        linksRef.current?.querySelector<HTMLElement>("a.active") ??
        linksRef.current?.querySelector<HTMLElement>("a");

      activeLink?.focus({ preventScroll: true });
    });

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();

        setMenuOpen(false);

        menuButtonRef.current?.focus({
          preventScroll: true,
        });

        return;
      }

      if (event.key !== "Tab") return;

      const menu = linksRef.current;

      if (!menu) return;

      // Fokus ostaje unutar otvorene mobilne navigacije.
      // Ukljuceni su hamburger, naslov, tema i poveznice.
      const focusable = [
        menuButtonRef.current,
        document.querySelector<HTMLElement>(".site-nav .brand"),
        document.querySelector<HTMLElement>(".site-nav .theme-toggle"),

        ...Array.from(
          menu.querySelectorAll<HTMLElement>(
            "a[href], button:not([disabled])",
          ),
        ),
      ].filter(
        (item): item is HTMLElement => item !== null,
      );

      if (!focusable.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      const currentIndex = focusable.indexOf(
        document.activeElement as HTMLElement,
      );

      if (event.shiftKey && currentIndex <= 0) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      } else if (
        !event.shiftKey &&
        (
          currentIndex === -1 ||
          currentIndex === focusable.length - 1
        )
      ) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    }

    document.addEventListener("keydown", onKeyDown);

    return () => {
      window.cancelAnimationFrame(frame);

      document.removeEventListener("keydown", onKeyDown);

      document.body.style.overflow = previousOverflow;
    };
  }, [isMobile, menuOpen]);

  function toggleTheme() {
    const next = !dark;

    setDark(next);

    document.documentElement.dataset.theme =
      next ? "dark" : "light";

    try {
      localStorage.setItem(
        "mealsync.theme",
        next ? "dark" : "light",
      );
    } catch {
      // Tema radi i kada spremanje postavki nije dostupno.
    }
  }

  function logout() {
    setMenuOpen(false);
    dispatch(signOut());

    navigate("/login", {
      replace: true,
    });
  }

    return (
    <nav
      className="site-nav"
      aria-label="Glavna navigacija"
    >
      <button
        ref={menuButtonRef}
        type="button"
        className="hamburger-toggle"
        aria-label={
          menuOpen
            ? "Zatvori izbornik"
            : "Otvori izbornik"
        }
        aria-expanded={menuOpen}
        aria-controls="mealsync-mobile-menu"
        onClick={() => setMenuOpen((open) => !open)}
      >
        <span className="hamburger-icon" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      </button>

      <div className="nav-brand-group">
        <NavLink
          className="brand"
          to="/"
          onClick={() => setMenuOpen(false)}
        >
          MealSync
        </NavLink>

        <button
          type="button"
          className="theme-toggle"
          aria-label={
            dark
              ? "Uključi svijetli način"
              : "Uključi tamni način"
          }
          aria-pressed={dark}
          title={
            dark
              ? "Svijetli način"
              : "Tamni način"
          }
          onClick={toggleTheme}
        >
          {dark ? (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="4" />

              <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20.5 14.3A8.5 8.5 0 0 1 9.7 3.5 8.5 8.5 0 1 0 20.5 14.3Z" />
            </svg>
          )}
        </button>
      </div>

      <div
        ref={linksRef}
        id="mealsync-mobile-menu"

        className={
          "nav-links" +
          (menuOpen ? " nav-links--open" : "")
        }

        aria-hidden={isMobile && !menuOpen}

        onClick={(event) => {
          if (
            isMobile &&
            (event.target as HTMLElement).closest("a")
          ) {
            setMenuOpen(false);
          }
        }}

        onPointerLeave={restoreActive}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            restoreActive();
          }
        }}
      >
        <NavLink
          to="/menu"
          onPointerEnter={(event) =>
            moveIndicator(event.currentTarget)
          }
          onFocus={(event) =>
            moveIndicator(event.currentTarget)
          }
        >
          Jelovnik
        </NavLink>

        {status === "authenticated" && user ? (
          <>
            {user.role !== "CUSTOMER" && (
              <NavLink
                to={ROLE_HOME_PATH[user.role]}
                className={({ isActive }) =>
                  isActive ||
                  (
                    user.role === "MANAGER" &&
                    location.pathname.startsWith("/manager/")
                  )
                    ? "active"
                    : undefined
                }
                onPointerEnter={(event) =>
                  moveIndicator(event.currentTarget)
                }
                onFocus={(event) =>
                  moveIndicator(event.currentTarget)
                }
              >
                {ROLE_LABEL[user.role]}
              </NavLink>
            )}

            {user.role !== "CUSTOMER" && (
              <NavLink
                to="/dashboard"
                onPointerEnter={(event) =>
                  moveIndicator(event.currentTarget)
                }
                onFocus={(event) =>
                  moveIndicator(event.currentTarget)
                }
              >
                Pregled
              </NavLink>
            )}

                        {user.role === "MANAGER" && (
              <div className="mobile-role-links">
                <p className="mobile-nav-heading">
                  Upravljanje
                </p>

                <NavLink to="/manager/meals">
                  Ponuda
                </NavLink>

                <NavLink to="/manager/catalog">
                  Katalog
                </NavLink>

                <NavLink to="/manager/slots">
                  Termini
                </NavLink>

                <NavLink to="/manager/orders">
                  Sve narudžbe
                </NavLink>
              </div>
            )}

            {user.role === "CUSTOMER" && (
              <div className="mobile-role-links">
                <p className="mobile-nav-heading">
                  Moj račun
                </p>

                <NavLink to="/cart">
                  Košarica
                </NavLink>

                <NavLink to="/orders">
                  Moje narudžbe
                </NavLink>

                <NavLink to="/notifications">
                  Obavijesti
                </NavLink>
              </div>
            )}

            <NavLink
              to="/profile"
              onPointerEnter={(event) =>
                moveIndicator(event.currentTarget)
              }
              onFocus={(event) =>
                moveIndicator(event.currentTarget)
              }
            >
              Profil
            </NavLink>

            <button
              type="button"
              className="nav-button"
              onPointerEnter={restoreActive}
              onFocus={restoreActive}
              onClick={logout}
            >
              Odjava
            </button>
          </>
        ) : (
          <>
            <NavLink
              to="/login"
              onPointerEnter={(event) =>
                moveIndicator(event.currentTarget)
              }
              onFocus={(event) =>
                moveIndicator(event.currentTarget)
              }
            >
              Prijava
            </NavLink>

            <NavLink
              to="/register"
              onPointerEnter={(event) =>
                moveIndicator(event.currentTarget)
              }
              onFocus={(event) =>
                moveIndicator(event.currentTarget)
              }
            >
              Registracija
            </NavLink>
          </>
        )}

        <span
          className="nav-indicator"
          aria-hidden="true"
          style={{
            width: indicator.width,
            opacity: indicator.visible ? 1 : 0,
            transform: `translate(${indicator.x}px, ${indicator.y}px)`,
          }}
        />
      </div>
    </nav>
  );
}