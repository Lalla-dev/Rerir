import React, { useState, useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { CaptureBar } from "../components/capture/CaptureBar";
import { ProposalReview } from "../components/capture/ProposalReview";
import type { CaptureResponse } from "../services/capture";


const NAV_GROUPS = [
  {
    label: "Workspace",
    items: [
      { to: "/",         label: "Dashboard",  icon: "▣" },
      { to: "/pipeline", label: "Pipeline",   icon: "⬡" },
      { to: "/contacts", label: "Contacts",   icon: "◎" },
      { to: "/followups", label: "Follow-ups", icon: "✓" },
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
  
  const [captureResponse, setCaptureResponse] = useState<CaptureResponse | null>(null);
  const captureBarContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        const textarea = captureBarContainerRef.current?.querySelector('textarea');
        if (textarea) {
          textarea.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    const handleSync = async (e: Event) => {
      const target = (e as CustomEvent).detail;
      try {
        const token = localStorage.getItem("access_token");
        const res = await fetch(`http://127.0.0.1:8000/api/v2/integrations/google/sync-${target}`, {
          method: "POST",
          headers: { "Authorization": `Bearer ${token}` }
        });
        if (!res.ok) {
          const err = await res.json();
          alert(err.detail || "Sync failed");
          return;
        }
        const data = await res.json();
        if (data.processed === 0) {
          alert(data.message || "No new items found.");
        } else if (data.capture_response) {
          setCaptureResponse(data.capture_response);
        }
      } catch (err) {
        console.error(err);
        alert(`Failed to sync ${target}`);
      }
    };
    window.addEventListener('trigger-sync', handleSync);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('trigger-sync', handleSync);
    };
  }, []);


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

      <main className="main-content" style={{ position: "relative" }}>
        <div style={{ padding: "16px 32px 0 32px", maxWidth: isFullWidth ? "none" : 1140, margin: "0 auto" }} ref={captureBarContainerRef}>
          <CaptureBar onCaptureProcessed={setCaptureResponse} />
        </div>
        
        <div
          style={{
            maxWidth: isFullWidth ? "none" : 1140,
            padding: "16px 32px 28px 32px",
            margin: "0 auto",
          }}
        >
          {children}
        </div>

        {/* Global Add FAB */}
        <Link 
          to="/capture"
          style={{
            position: 'fixed',
            bottom: 32,
            right: 32,
            width: 56,
            height: 56,
            borderRadius: 28,
            background: 'var(--c-primary)',
            color: 'white',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.5rem',
            boxShadow: 'var(--s-lg)',
            textDecoration: 'none',
            zIndex: 40
          }}
          title="Capture Note or Meeting"
        >
          +
        </Link>
        
        {captureResponse && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
            <div className="w-full max-w-2xl max-h-screen overflow-hidden">
              <ProposalReview 
                captureResponse={captureResponse} 
                onCommitComplete={() => setCaptureResponse(null)} 
                onCancel={() => setCaptureResponse(null)}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
