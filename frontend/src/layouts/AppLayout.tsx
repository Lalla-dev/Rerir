import React, { useState, useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { showToast } from "../components/shared";
import { CaptureBar } from "../components/capture/CaptureBar";
import { ProposalReview } from "../components/capture/ProposalReview";
import type { CaptureResponse } from "../services/capture";
import { Home, Users, Settings } from "lucide-react";


const NAV_ITEMS = [
  { to: "/",         label: "Today's Priorities", icon: <Home size={16} /> },
  { to: "/people",   label: "People",    icon: <Users size={16} /> },
];

// Pages that need full width (no max-width constraint)
const FULL_WIDTH_ROUTES: string[] = [];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const { logout, user } = useAuth();
  const isFullWidth = FULL_WIDTH_ROUTES.includes(pathname);
  
  const [captureResponse, setCaptureResponse] = useState<CaptureResponse | null>(null);
  const [isCmdKOpen, setIsCmdKOpen] = useState(false);
  const captureBarContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setIsCmdKOpen(true);
        setTimeout(() => {
          const textarea = captureBarContainerRef.current?.querySelector('textarea');
          if (textarea) textarea.focus();
        }, 100);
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
          showToast("error", err.detail || "Sync failed");
          return;
        }
        const data = await res.json();
        if (data.processed === 0) {
          showToast("info", data.message || "No new items found.");
        } else if (data.capture_response) {
          setCaptureResponse(data.capture_response);
        }
      } catch (err) {
        console.error(err);
        showToast("error", `Failed to sync ${target}`);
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
          <div className="sidebar-logo">R</div>
          <span className="sidebar-name">Rerir</span>
        </div>

        {/* Navigation — V3.1: 3 items only */}
        <nav className="sidebar-nav">
          <div className="nav-group">
            {NAV_ITEMS.map(({ to, label, icon }) => {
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
        </nav>

        <div className="sidebar-footer" style={{ padding: "0 20px" }}>
          <Link
            to="/settings"
            className={`nav-item${pathname === "/settings" ? " active" : ""}`}
            style={{ marginBottom: 8 }}
          >
            <span className="nav-icon"><Settings size={16} /></span>
            Settings
          </Link>
          <div style={{ fontSize: "0.72rem", color: "var(--c-ink-3)", marginBottom: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {user?.email || ""}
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
        
        {/* Main Content Area */}
        
        <div
          style={{
            maxWidth: isFullWidth ? "none" : 1140,
            padding: "16px 32px 28px 32px",
            margin: "0 auto",
          }}
        >
          {children}
        </div>

        {/* FAB removed in V3.1 — Cmd+K handles capture */}
        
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
        
        {/* Cmd+K Capture Modal */}
        {isCmdKOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={() => setIsCmdKOpen(false)}>
            <div 
              className="w-full max-w-3xl overflow-hidden" 
              onClick={e => e.stopPropagation()}
              ref={captureBarContainerRef}
            >
              <CaptureBar 
                onCaptureProcessed={(res) => {
                  setCaptureResponse(res);
                  setIsCmdKOpen(false);
                }} 
                onCancel={() => setIsCmdKOpen(false)}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
