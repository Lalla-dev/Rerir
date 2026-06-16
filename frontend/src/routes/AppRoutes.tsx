import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { lazy, Suspense } from "react";
import AppLayout from "../layouts/AppLayout";
import AuthPage from "../pages/Auth";

// Core dashboard loaded eagerly
import Dashboard from "../pages/Dashboard";

// Lazy loaded heavy routes
const Contacts = lazy(() => import("../pages/Contacts"));
const Pipeline = lazy(() => import("../pages/Pipeline"));
const Followups = lazy(() => import("../pages/Followups"));
const Insights = lazy(() => import("../pages/Insights"));
const Capture = lazy(() => import("../pages/Capture"));
const MeetingProcessor = lazy(() => import("../pages/MeetingProcessor"));
const Calendar = lazy(() => import("../pages/Calendar"));
const Workspace = lazy(() => import("../pages/Workspace"));
const DataStudio = lazy(() => import("../pages/DataStudio"));

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <div>Loading App...</div>;
  }

  // Real Supabase session checks only
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage />} />
      <Route path="/*" element={
        <ProtectedRoute>
          <AppLayout>
            <Suspense fallback={
              <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100%", minHeight: "50vh", color: "var(--c-ink-3)" }}>
                Loading...
              </div>
            }>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/contacts" element={<Contacts />} />
                <Route path="/pipeline" element={<Pipeline />} />
                <Route path="/followups" element={<Followups />} />
                <Route path="/insights" element={<Insights />} />
                <Route path="/capture" element={<Capture />} />
                <Route path="/meeting-processor" element={<MeetingProcessor />} />
                <Route path="/calendar" element={<Calendar />} />
                <Route path="/workspace/:contactName" element={<Workspace />} />
                <Route path="/data-studio" element={<DataStudio />} />
              </Routes>
            </Suspense>
          </AppLayout>
        </ProtectedRoute>
      } />
    </Routes>
  );
}