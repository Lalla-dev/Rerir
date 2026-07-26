import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { lazy, Suspense } from "react";
import AppLayout from "../layouts/AppLayout";
import AuthPage from "../pages/Auth";

// V3.1 core pages — loaded eagerly
import PriorityBoard from "../pages/PriorityBoard";

// V3.1 pages — lazy loaded
const People = lazy(() => import("../pages/People"));
const RelationshipWorkspace = lazy(() => import("../pages/RelationshipWorkspace"));
const Settings = lazy(() => import("../pages/Settings"));
const Onboarding = lazy(() => import("../pages/Onboarding"));
const BetaDashboard = lazy(() => import("../pages/BetaDashboard"));

// V2 pages — kept for redirects and /capture (used by Cmd+K)
const Capture = lazy(() => import("../pages/Capture"));

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <div>Loading App...</div>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};

// Redirect wrapper for old V2 routes
function RedirectToPeople() {
  return <Navigate to="/people" replace />;
}

function RedirectToSettings() {
  return <Navigate to="/settings" replace />;
}

function RedirectToHome() {
  return <Navigate to="/" replace />;
}

// Redirect /workspace/:contactName → /people/:contactName
function RedirectWorkspace() {
  const path = window.location.pathname;
  const match = path.match(/^\/workspace\/(.+)$/);
  if (match) {
    return <Navigate to={`/people/${match[1]}`} replace />;
  }
  return <Navigate to="/people" replace />;
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage />} />
      <Route path="/onboarding" element={
        <ProtectedRoute>
          <Suspense fallback={<div>Loading...</div>}>
            <Onboarding />
          </Suspense>
        </ProtectedRoute>
      } />
      <Route path="/*" element={
        <ProtectedRoute>
          <AppLayout>
            <Suspense fallback={
              <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100%", minHeight: "50vh", color: "var(--c-ink-3)" }}>
                Loading...
              </div>
            }>
              <Routes>
                {/* V3.1 primary routes */}
                <Route path="/" element={<PriorityBoard />} />
                <Route path="/people" element={<People />} />
                <Route path="/people/:contactName" element={<Suspense fallback={<div>Loading...</div>}><RelationshipWorkspace /></Suspense>} />
                <Route path="/settings" element={<Suspense fallback={<div>Loading...</div>}><Settings /></Suspense>} />
                <Route path="/admin/beta" element={<Suspense fallback={<div>Loading...</div>}><BetaDashboard /></Suspense>} />

                {/* Cmd+K capture still needs a route for note/followup creation */}
                <Route path="/capture" element={<Capture />} />

                {/* V2 redirects — old bookmarks still work */}
                <Route path="/contacts" element={<RedirectToPeople />} />
                <Route path="/followups" element={<RedirectToHome />} />
                <Route path="/insights" element={<RedirectToHome />} />
                <Route path="/calendar" element={<RedirectToHome />} />
                <Route path="/integrations" element={<RedirectToSettings />} />
                <Route path="/workspace/:contactName" element={<RedirectWorkspace />} />
              </Routes>
            </Suspense>
          </AppLayout>
        </ProtectedRoute>
      } />
    </Routes>
  );
}