import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { History, Home, LogOut, PlusCircle, User as UserIcon } from "lucide-react";
import { Glass } from "../components/Glass";
import { Orb } from "../components/Orb";
import { useAuth } from "../features/auth/AuthContext";
import "./AppShell.css";

const NAV_ITEMS = [
  { to: "/app", label: "Dashboard", icon: Home, end: true },
  { to: "/app/new", label: "New interview", icon: PlusCircle, end: false },
  { to: "/app/history", label: "History", icon: History, end: false },
  { to: "/app/profile", label: "Profile", icon: UserIcon, end: false },
];

export function AppShell() {
  const { user, logout } = useAuth();
  const nav = useNavigate();

  async function handleLogout() {
    await logout();
    nav("/login", { replace: true });
  }

  const displayName = user?.profile.name?.trim() || user?.email || "Candidate";

  return (
    <div className="app-shell">
      <header className="app-mobile-top">
        <NavLink to="/app" className="brand-logo">
          <Orb size="sm" />
          <span>Interview Coach</span>
        </NavLink>
        <button type="button" className="btn btn--sm" onClick={handleLogout} aria-label="Log out">
          <LogOut size={15} strokeWidth={1.75} aria-hidden="true" />
          Log out
        </button>
      </header>

      <Glass as="aside" variant="panel" className="app-sidebar" aria-label="Application navigation">
        <div>
          <NavLink to="/app" className="app-sidebar__brand">
            <Orb size="sm" />
            <span>Interview Coach</span>
          </NavLink>

          <nav className="app-sidebar__nav">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `app-nav-link${isActive ? " app-nav-link--active" : ""}`
                }
              >
                <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="app-sidebar__foot">
          <div className="app-user-meta">
            <div className="app-user-meta__name">{displayName}</div>
            {user?.email && <div className="app-user-meta__email">{user.email}</div>}
          </div>
          <button type="button" className="btn btn--sm" onClick={handleLogout}>
            <LogOut size={15} strokeWidth={1.75} aria-hidden="true" />
            Log out
          </button>
        </div>
      </Glass>

      <main className="app-main">
        <Outlet />
      </main>

      <Glass as="nav" variant="pill" className="app-tabbar" aria-label="Mobile navigation">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `app-tabbar__link${isActive ? " app-tabbar__link--active" : ""}`
            }
          >
            <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>{label === "New interview" ? "New" : label}</span>
          </NavLink>
        ))}
      </Glass>
    </div>
  );
}
