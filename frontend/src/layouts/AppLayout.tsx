import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

const NAV_GROUPS = [
  {
    label: "Workspace",
    items: [
      { to: "/",         label: "Dashboard",  icon: "▣" },
      { to: "/contacts", label: "Contacts",   icon: "◎" },
      { to: "/pipeline", label: "Pipeline",   icon: "⬡" },
      { to: "/data-studio", label: "Data Studio", icon: "▤" },
    ],
  },
  {
    label: "Activity",
    items: [
      { to: "/followups", label: "Follow-ups", icon: "✓" },
      { to: "/insights",  label: "Insights",   icon: "◈" },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { to: "/capture",           label: "Log Activity",icon: "+" },
      { to: "/meeting-processor", label: "Meeting Processor",  icon: "◆" },
    ],
  },
];

// Pages that need full width (no max-width constraint)
const FULL_WIDTH_ROUTES = ["/pipeline"];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const { logout, user } = useAuth();
  const isFullWidth = FULL_WIDTH_ROUTES.includes(pathname);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        {/* Brand */}
        <div className="sidebar-brand">
          <span className="sidebar-name">Rerir</span>
        </div>

        {/* Navigation */}
        <nav className="sidebar-nav">
          {NAV_GROUPS.map(group => (
            <div key={group.label} className="nav-group">
              <div className="nav-group-label">{group.label}</div>
              {group.items.map(({ to, label, icon }) => {
                const isActive = to === "/" ? pathname === "/" : pathname.startsWith(to);
                return (
                  <Link
                    key={to}
                    to={to}
                    className={`nav-item${isActive ? " active" : ""}`}
                  >
                    <span className="nav-icon">{icon}</span>
                    {label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer" style={{ padding: "0 20px" }}>
          <div style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 8 }}>
            Logged in as: <br />
            <span style={{ color: "var(--c-ink)", fontWeight: 500 }}>{user?.email || "Unknown"}</span>
          </div>
          <button 
            className="btn btn-ghost btn-sm" 
            style={{ width: "100%", justifyContent: "center", color: "var(--c-ink-2)" }} 
            onClick={logout}
          >
            Logout
          </button>
        </div>
      </aside>

      <main className="main-content">
        <div
          style={{
            maxWidth: isFullWidth ? "none" : 1140,
            padding: "28px 32px",
            margin: "0 auto",
          }}
        >
          {children}
        </div>
      </main>
    </div>
  );
}
