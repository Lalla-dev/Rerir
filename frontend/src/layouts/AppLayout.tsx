import { Link, useLocation } from "react-router-dom";

const NAV_GROUPS = [
  {
    label: "Workspace",
    items: [
      { to: "/",         label: "Dashboard",  icon: "▣" },
      { to: "/contacts", label: "Contacts",   icon: "◎" },
      { to: "/pipeline", label: "Pipeline",   icon: "⬡" },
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
      { to: "/meeting-processor", label: "Meeting AI",  icon: "◆" },
    ],
  },
];

// Pages that need full width (no max-width constraint)
const FULL_WIDTH_ROUTES = ["/pipeline"];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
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

        <div className="sidebar-footer">Rerir · AI CRM</div>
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
