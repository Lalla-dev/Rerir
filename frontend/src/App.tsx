import AppRoutes from "./routes/AppRoutes";
import { DrawerProvider } from "./context/DrawerContext";
import ContextDrawer from "./components/ContextDrawer";
import DiagnosticsPanel from "./components/DiagnosticsPanel";
import { ToastContainer } from "./components/shared";

function App() {
  return (
    <DrawerProvider>
      <AppRoutes />
      <ContextDrawer />
      <DiagnosticsPanel />
      <ToastContainer />
    </DrawerProvider>
  );
}

export default App;
